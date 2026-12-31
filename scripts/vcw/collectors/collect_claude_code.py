#!/usr/bin/env python3
"""collect_claude_code.py - Vibe Coding Wrapped collector for Claude Code.

Covers Claude Code CLI, the Claude Desktop "Code" tab and Cowork (local agent
mode) sessions, which all write Claude Code JSONL transcripts.

Principle: script in, aggregates out. Message text, prompts, tool inputs and
tool outputs are parsed in memory only to derive lengths, line counts and
classifications; no content is ever written. File paths are hashed in edit
events (sha1[:12]).

Usage:
  python3 collect_claude_code.py --out DIR [--root PATH ...] [--no-defaults]
      [--workers N] [--no-history] [--no-desktop]

A --root may be: a Claude config dir (~/.claude), a `projects` dir, any backup
directory containing those, the Claude Desktop app-support dir, or a .tar /
.tar.gz / .tgz archive (nested archives are streamed, nothing is extracted).

Outputs (in --out):
  claude-code.events.jsonl.gz      normalized events (usage/act/edit/session)
  claude-code.meta.json            counts, versions, dedup stats, coverage, anomalies
  claude-code.official_stats.json  normalized copy of stats-cache.json (if found)
  claude-code.session_costs.jsonl.gz  per-session cumulative cost-state snapshots (if any)
  claude-code.config_stats.json    whitelisted counters from .claude.json (only with --claude-json)
  claude-code.desktop_sessions.json   Claude Desktop Code-tab session metadata (if found)

Stdlib only. Python >= 3.8.
"""
import argparse
import collections
import datetime as _dt
import difflib
import gzip
import hashlib
import io
import json
import os
import re
import sys
import tarfile
from multiprocessing import Pool

from vcw.roots import ext_of

SRC = "claude-code"
SRC_HIST = "claude-code-history"
EDIT_TOOLS = {"Edit", "Write", "MultiEdit", "NotebookEdit"}
ARCHIVE_EXT = (".tar", ".tar.gz", ".tgz", ".tar.bz2", ".tar.xz")
PRUNE_DIRS = {".git", "node_modules", "__pycache__", "Cache", "Cache.noindex", "Code Cache",
              "GPUCache", "DawnGraphiteCache", "DawnWebGPUCache", "GraphiteDawnCache",
              "Partitions", "IndexedDB", "Local Storage", "Session Storage", "Shared Dictionary",
              "blob_storage", "Crashpad", "file-history", "shell-snapshots", "paste-cache",
              "plugins", "vm_bundles", "claude-code-vm", "git-shadow", "uv-runtime"}
UUID_RE = re.compile(r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$")
TAG_RE = re.compile(r"^\s*<([a-zA-Z][a-zA-Z0-9_-]{0,40})[\s>/]")
# user-role content that starts with one of these tags was produced by the client, not typed
AUTO_TAGS = {"local-command-stdout", "local-command-stderr", "local-command-caveat", "bash-stdout",
             "bash-stderr", "task-notification", "system-reminder", "user-prompt-submit-hook",
             "teammate-message", "command-message", "command-args", "tool-result", "channel-message",
             "agent-message", "scheduled-task", "background-task",
             "cross-session-message", "side-sessions-event", "ci-monitor-event"}
HUMAN_TAGS = {"command-name": "slash", "bash-input": "bash", "pasted_content": "typed"}


# ----------------------------------------------------------------------------- helpers
def nlines(s):
    if not isinstance(s, str) or not s:
        return 0
    return s.count("\n") + (0 if s.endswith("\n") else 1)


def diff_counts(old, new):
    """(added, removed) changed-line counts between two strings (lines only)."""
    if not isinstance(old, str):
        old = ""
    if not isinstance(new, str):
        new = ""
    a = old.splitlines()
    b = new.splitlines()
    if not a:
        return len(b), 0
    if not b:
        return 0, len(a)
    if len(a) * len(b) > 4_000_000:
        return len(b), len(a)
    add = rem = 0
    for tag, i1, i2, j1, j2 in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
        if tag == "equal":
            continue
        rem += i2 - i1
        add += j2 - j1
    return add, rem


def patch_counts(sp):
    add = rem = 0
    for h in sp or []:
        if not isinstance(h, dict):
            continue
        for ln in h.get("lines") or []:
            if isinstance(ln, str):
                if ln.startswith("+"):
                    add += 1
                elif ln.startswith("-"):
                    rem += 1
    return add, rem


def phash(p):
    return hashlib.sha1(p.encode("utf-8", "replace")).hexdigest()[:12] if isinstance(p, str) else None


COMMAND_RE = re.compile(r"<command-name>\s*/?([^<\s]+)")


def skill_key(name):
    """A fingerprint of the name a skill or command was called by, to be matched with the user's own ones in Git (collect_git.skills_in);
    the name itself is not kept. One that lives in a folder of a repository is called apps/web:deploy, one of a plugin kit:deploy."""
    name = name.strip().lstrip("/").lower() if isinstance(name, str) else ""
    return phash("skill:" + (name.rsplit(":", 1)[-1] if "/" in name else name)) if name else None


def command_in(content):
    """The fingerprint of the slash command in a message, or None."""
    if isinstance(content, list):
        content = next((b.get("text") for b in content if isinstance(b, dict) and b.get("type") == "text"), None)
    m = COMMAND_RE.search(content[:600]) if isinstance(content, str) else None
    return skill_key(m.group(1)) if m else None


def iso_from_ms(ms):
    try:
        return _dt.datetime.fromtimestamp(ms / 1000.0, _dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"
    except Exception:
        return None


def norm_ts(t):
    if isinstance(t, (int, float)):
        return iso_from_ms(t if t > 1e11 else t * 1000)
    if isinstance(t, str) and t:
        if t.endswith("Z"):
            return t
        try:
            d = _dt.datetime.fromisoformat(t)
            if d.tzinfo is None:
                d = d.replace(tzinfo=_dt.timezone.utc)
            return d.astimezone(_dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"
        except Exception:
            return t
    return None


def entry_norm(e, cowork=False):
    if cowork:
        return "cowork"
    if not e:
        return None
    if e == "claude-desktop":
        return "desktop"
    if e.startswith("sdk"):
        return "sdk"
    if "vscode" in e or "jetbrains" in e or e == "ide":
        return "ide"
    return e


def short_enum(v, n=40):
    if v is None:
        return None
    s = str(v)
    return s if len(s) <= n and not re.search(r"\s", s) else "<long>"


def text_len(content):
    """(chars of text, n images) of a message content (string or block list)."""
    if isinstance(content, str):
        return len(content), 0
    ch = im = 0
    if isinstance(content, list):
        for b in content:
            if isinstance(b, dict):
                if b.get("type") == "text":
                    ch += len(b.get("text") or "")
                elif b.get("type") == "image":
                    im += 1
    return ch, im


def content_class(content):
    if isinstance(content, list):
        types = [b.get("type") for b in content if isinstance(b, dict)]
        if "tool_result" in types:
            return "tool_result"
        first_text = next((b.get("text") for b in content if isinstance(b, dict) and b.get("type") == "text"), None)
        if first_text is None:
            return "image" if "image" in types else "empty"
        content = first_text
    if not isinstance(content, str):
        return "empty"
    m = TAG_RE.match(content)
    if m:
        return "<" + m.group(1) + ">"
    if content.startswith("[Request interrupted"):
        return "interrupt"
    if content.startswith("This session is being continued"):
        return "resume_summary"
    if content.startswith("Caveat:"):
        return "caveat"
    return "text"


# ----------------------------------------------------------------------------- discovery
def classify_path(path):
    """Return (kind, project_dir_name, session_id, rel) for a transcript-ish path, else None.
    kind in main|sub|submeta|history|stats|desktopmeta"""
    parts = path.replace("\\", "/").split("/")
    base = parts[-1]
    if base == "history.jsonl" and len(parts) >= 2 and parts[-2] in (".claude", "claude"):
        return ("history", None, None, None)
    if base == "stats-cache.json" and len(parts) >= 2 and parts[-2] in (".claude", "claude"):
        return ("stats", None, None, None)
    if base.startswith("local_") and base.endswith(".json") and "claude-code-sessions" in parts:
        return ("desktopmeta", None, None, None)
    try:
        i = len(parts) - 1 - parts[::-1].index("projects")
    except ValueError:
        return None
    rem = parts[i + 1:]
    if len(rem) == 2 and base.endswith(".jsonl"):
        return ("main", rem[0], base[:-6], None)
    if len(rem) >= 4 and rem[2] == "subagents":
        if base.startswith("agent-") and base.endswith(".jsonl"):
            return ("sub", rem[0], rem[1], "/".join(rem[3:]))
        if base.startswith("agent-") and base.endswith(".meta.json"):
            return ("submeta", rem[0], rem[1], "/".join(rem[3:]))
    return None


OTHER_TOOLS = {".codex", ".pi", ".gemini", ".hermes", ".zcode", ".qoder", ".qoder-cli", ".cursor", ".factory", "opencode"}


def looks_like_claude_projects(d):
    parent = os.path.dirname(d.rstrip("/"))
    if os.path.basename(parent) in (".claude", "claude"):
        return True
    if os.path.exists(os.path.join(parent, "history.jsonl")) or os.path.exists(os.path.join(parent, "settings.json")):
        return True
    try:
        for n in os.listdir(d):
            if (n.startswith("-") or re.match(r"^[A-Za-z]--", n)) and os.path.isdir(os.path.join(d, n)):
                return True
    except OSError:
        pass
    return False


def walk_dir_root(root, found):
    """Populate found: dict kind -> list of (path, info). Directory roots only."""
    root = os.path.abspath(os.path.expanduser(root))
    if os.path.isfile(root):
        c = classify_path(root)
        if c:
            found[c[0]].append((root, c))
        return
    for dp, dns, fns in os.walk(root, followlinks=False):
        dns[:] = [d for d in dns if d not in PRUNE_DIRS and d not in OTHER_TOOLS]
        if os.path.basename(dp) == "projects" and looks_like_claude_projects(dp):
            for pdp, pdns, pfns in os.walk(dp, followlinks=False):
                pdns[:] = [d for d in pdns if d not in PRUNE_DIRS and d != "tool-results"]
                for fn in pfns:
                    if fn.endswith(".jsonl") or fn.endswith(".meta.json"):
                        p = os.path.join(pdp, fn)
                        c = classify_path(p)
                        if c:
                            found[c[0]].append((p, c))
            dns[:] = []
            continue
        for fn in fns:
            if fn in ("history.jsonl", "stats-cache.json") or (fn.startswith("local_") and fn.endswith(".json")):
                p = os.path.join(dp, fn)
                c = classify_path(p)
                if c:
                    found[c[0]].append((p, c))
            elif fn.endswith(ARCHIVE_EXT) and dp == root:
                found["archive"].append((os.path.join(dp, fn), None))


def default_roots(no_desktop=False):
    home = os.path.expanduser("~")
    roots = []
    cfg = os.environ.get("CLAUDE_CONFIG_DIR")
    for r in ([cfg] if cfg else []) + [os.path.join(home, ".claude"), os.path.join(home, ".config", "claude")]:
        if r and os.path.isdir(r) and r not in roots:
            roots.append(r)
    if not no_desktop:
        for r in (os.path.join(home, "Library", "Application Support", "Claude"),  # macOS
                  os.path.join(home, ".config", "Claude"),                           # Linux
                  os.path.join(os.environ.get("APPDATA", ""), "Claude") if os.environ.get("APPDATA") else None):
            if r and os.path.isdir(r):
                roots.append(r)
    return roots


# ----------------------------------------------------------------------------- per-file processing
class FileResult:
    __slots__ = ("usage", "acts", "edits", "session", "costs", "stats", "path")

    def __init__(self, path):
        self.path = path
        self.usage = []      # candidate usage events (with _score)
        self.acts = []       # (key, event)
        self.edits = []      # (key, event)
        self.session = None
        self.costs = {}      # sid -> snapshot
        self.stats = collections.Counter()


def classify_user(o, sub_file, entry):
    """Return (who, what, via, auto) for a type=user record."""
    msg = o.get("message") if isinstance(o.get("message"), dict) else {}
    content = msg.get("content")
    if o.get("toolUseResult") is not None:
        return ("tool", "tool_result", "tool_result", True)
    cc = content_class(content)
    if cc == "tool_result":
        return ("tool", "tool_result", "tool_result", True)
    if o.get("isCompactSummary") or cc == "resume_summary":
        return ("agent", "compact", "compact_summary", True)
    if sub_file or o.get("isSidechain"):
        return ("agent", "prompt", "subagent", True)
    origin = o.get("origin") if isinstance(o.get("origin"), dict) else {}
    ok = origin.get("kind")
    to = o.get("turnOrigin")
    if ok == "human":
        if cc in ("<command-name>", "<command-message>"):
            return ("human", "prompt", "slash", False)
        if cc == "<bash-input>":
            return ("human", "prompt", "bash", False)
        ps = o.get("promptSource")
        if ps in ("suggestion_accepted", "queued"):
            return ("human", "prompt", "suggestion" if ps == "suggestion_accepted" else "queued", False)
        return ("human", "prompt", "typed", False)
    if ok:
        return ("agent", "prompt", short_enum(ok), True)
    if to and to != "human":
        return ("agent", "prompt", short_enum(to), True)
    if o.get("isMeta"):
        return ("agent", "prompt", "meta", True)
    if o.get("isVisibleInTranscriptOnly"):
        return ("agent", "prompt", "transcript_only", True)
    # ---- fallback for clients that do not record origin/turnOrigin
    if cc.startswith("<"):
        tag = cc[1:-1]
        if tag in HUMAN_TAGS:
            return ("human", "prompt", HUMAN_TAGS[tag], False)
        if tag in AUTO_TAGS:
            return ("agent", "prompt", "tag:" + tag, True)
        return ("human", "prompt", "typed_unknown_tag", False)
    if cc == "interrupt":
        return ("agent", "prompt", "interrupt", True)
    if cc == "caveat":
        return ("agent", "prompt", "caveat", True)
    if cc == "empty":
        return ("agent", "prompt", "empty", True)
    if entry == "sdk" or (o.get("promptSource") == "sdk" and entry not in ("desktop", "cowork")):
        return ("agent", "prompt", "sdk", True)
    if to == "human":
        return ("human", "prompt", "typed", False)
    return ("human", "prompt", "typed", False)


def edit_from_input(name, inp):
    """(file_path, added, removed, new, method_flag) from tool input; None if not computable."""
    if not isinstance(inp, dict):
        return None
    if name == "Edit":
        a, r = diff_counts(inp.get("old_string"), inp.get("new_string"))
        return inp.get("file_path"), a, r, None, ("ra" if inp.get("replace_all") else "")
    if name == "MultiEdit":
        a = r = 0
        flag = ""
        for e in inp.get("edits") or []:
            if isinstance(e, dict):
                aa, rr = diff_counts(e.get("old_string"), e.get("new_string"))
                a += aa
                r += rr
                if e.get("replace_all"):
                    flag = "ra"
        return inp.get("file_path"), a, r, None, flag
    if name == "Write":
        return inp.get("file_path"), nlines(inp.get("content")), 0, None, "write_noresult"
    if name == "NotebookEdit":
        mode = inp.get("edit_mode") or "replace"
        src = inp.get("new_source")
        if mode == "delete":
            return inp.get("notebook_path"), 0, 0, False, "nb_delete"
        return inp.get("notebook_path"), nlines(src), 0, False, "nb_" + str(mode)[:10]
    return None


F4 = ("input_tokens", "output_tokens", "cache_read_input_tokens", "cache_creation_input_tokens")


def match_iterations(u, its, model):
    """Find which usage.iterations entries the top-level usage sums. Returns (matched, extras)
    where extras = [(index, iteration)] for separate model calls not included in top-level usage
    (advisor sub-inference, refused-then-fallback primary attempt, ...)."""
    if not its or len(its) < 2:
        return (its if its else None), []
    its_ok = [(i, it) for i, it in enumerate(its) if isinstance(it, dict)]

    def sums(sub):
        return tuple(sum(int(it.get(k) or 0) for _, it in sub) for k in F4)
    top = tuple(int(u.get(k) or 0) for k in F4)
    cands = [
        [(i, it) for i, it in its_ok if (it.get("type") or "message") == "message"],
        [its_ok[-1]] if its_ok else [],
        [(i, it) for i, it in its_ok if (it.get("type") or "message") in ("message", "fallback_message")
         and (not it.get("model") or it.get("model") == model)],
        its_ok,
    ]
    for c in cands:
        if c and sums(c) == top:
            ids = set(i for i, _ in c)
            return [it for _, it in c], [(i, it) for i, it in its_ok if i not in ids]
    return None, []


def process_stream(lines, info):
    """Parse one transcript file. info: dict(path, kind, proj_dir, sid, rel, cowork)."""
    R = FileResult(info["path"])
    st = R.stats
    kind = info["kind"]
    sub_file = kind == "sub"
    file_sid = info["sid"]
    agent_id = None
    wf = None
    if sub_file:
        base = os.path.basename(info["rel"])
        agent_id = base[len("agent-"):-len(".jsonl")]
        m = re.search(r"workflows/([^/]+)/", info["rel"])
        wf = m.group(1) if m else None
    sid = ("agent-" + agent_id) if sub_file else file_sid
    psid = file_sid if sub_file else None
    saw_origin = False   # client records origin/turnOrigin on human prompts
    fallback_prompts = []
    best = {}            # rid -> candidate usage event
    stopped = set()      # message ids for which some line carried a stop_reason
    msg_chars = {}       # message id -> [first ts, chars, model]
    tool_names = {}      # tool_use_id -> name
    pending_edits = {}   # tool_use_id -> (event, method)
    s_start = s_end = None
    proj = None
    vers = collections.Counter()
    entries = collections.Counter()
    n = 0
    for raw in lines:
        n += 1
        try:
            o = json.loads(raw)
        except Exception:
            st["bad_json_lines"] += 1
            continue
        if not isinstance(o, dict):
            st["non_object_lines"] += 1
            continue
        t = o.get("type")
        st["rec:" + str(t)[:30]] += 1
        ts = norm_ts(o.get("timestamp"))
        if ts:
            if s_start is None or ts < s_start:
                s_start = ts
            if s_end is None or ts > s_end:
                s_end = ts
        if proj is None and isinstance(o.get("cwd"), str) and o.get("cwd"):
            proj = o["cwd"]
        if o.get("version"):
            vers[short_enum(o["version"])] += 1
        if o.get("entrypoint"):
            entries[short_enum(o["entrypoint"])] += 1
        rec_side = bool(o.get("isSidechain")) or sub_file
        rec_sid = sid if sub_file else (o.get("sessionId") or sid)
        # legacy inline sidechains (older clients wrote Task sidechains into the main file)
        rec_psid = psid
        if not sub_file and o.get("isSidechain"):
            st["inline_sidechain_records"] += 1
        entry = entry_norm(o.get("entrypoint"), info.get("cowork"))
        cwd = o.get("cwd") or proj

        if t == "assistant":
            msg = o.get("message") if isinstance(o.get("message"), dict) else {}
            mid = msg.get("id")
            model = msg.get("model")
            u = msg.get("usage") if isinstance(msg.get("usage"), dict) else None
            content = msg.get("content")
            key_mid = mid or o.get("requestId") or o.get("uuid")
            # act: message + tool calls
            if key_mid:
                ch = 0
                if isinstance(content, list):
                    for b in content:
                        if not isinstance(b, dict):
                            continue
                        bt = b.get("type")
                        if bt == "text":
                            ch += len(b.get("text") or "")
                        elif bt in ("tool_use", "server_tool_use"):
                            tid = b.get("id")
                            name = b.get("name")
                            if tid:
                                tool_names[tid] = name
                            R.acts.append(("tc:" + str(tid or (key_mid, name)), {
                                "k": "act", "src": SRC, "sid": rec_sid, "ts": ts, "who": "agent",
                                "what": "tool_call", "tool": short_enum(name, 80), "sub": rec_side, "proj": cwd,
                                **({"psid": rec_psid} if rec_psid else {}),
                                **({"skill": skill_key((b.get("input") or {}).get("skill"))} if name == "Skill" and isinstance(b.get("input"), dict) else {}),
                                **({"server": True} if bt == "server_tool_use" else {})}))
                            if name in EDIT_TOOLS and bt == "tool_use":
                                e = edit_from_input(name, b.get("input"))
                                if e:
                                    fp, a, r, new, flag = e
                                    ev = {"k": "edit", "src": SRC, "sid": rec_sid, "ts": ts, "tool": name,
                                          "ext": ext_of(fp), "added": a, "removed": r, "ph": phash(fp),
                                          "sub": rec_side, "proj": cwd, "m": "input"}
                                    if new is not None:
                                        ev["new"] = new
                                    if flag:
                                        ev["flag"] = flag
                                    if rec_psid:
                                        ev["psid"] = rec_psid
                                    pending_edits[tid] = ev
                                else:
                                    st["edit_input_uncomputable"] += 1
                elif isinstance(content, str):
                    ch += len(content)
                mc = msg_chars.get(key_mid)
                if mc is None:
                    msg_chars[key_mid] = [ts, ch, model, rec_sid, rec_side, cwd, rec_psid]
                else:
                    mc[1] += ch
            # usage
            if u is None:
                st["assistant_without_usage"] += 1
                continue
            if model == "<synthetic>":
                st["synthetic_skipped"] += 1
                continue
            its = u.get("iterations") if isinstance(u.get("iterations"), list) else None
            cc = u.get("cache_creation") if isinstance(u.get("cache_creation"), dict) else None
            cw = int(u.get("cache_creation_input_tokens") or 0)
            ttl_src = "top"
            matched, extras = match_iterations(u, its, model)
            if its and len(its) > 1 and matched is None:
                st["iterations_unmatched"] += 1
            if matched is not None and len(its) > 1:
                s5 = sum(int((i.get("cache_creation") or {}).get("ephemeral_5m_input_tokens") or 0) for i in matched)
                s1 = sum(int((i.get("cache_creation") or {}).get("ephemeral_1h_input_tokens") or 0) for i in matched)
                if s5 + s1 == cw:
                    cw5, cw1 = s5, s1
                    ttl_src = "iterations"
                else:
                    cw5, cw1 = cw, 0
                    ttl_src = "unknown"
            elif cc is not None:
                cw5 = int(cc.get("ephemeral_5m_input_tokens") or 0)
                cw1 = int(cc.get("ephemeral_1h_input_tokens") or 0)
                if cw5 + cw1 != cw:
                    cw5, cw1 = (cw - cw1, cw1) if cw >= cw1 else (cw, 0)
                    ttl_src = "adjusted"
            else:
                cw5, cw1 = cw, 0
                ttl_src = "unknown" if cw else "none"
            inp = int(u.get("input_tokens") or 0)
            out = int(u.get("output_tokens") or 0)
            cr = int(u.get("cache_read_input_tokens") or 0)
            stu = u.get("server_tool_use") if isinstance(u.get("server_tool_use"), dict) else {}
            otd = u.get("output_tokens_details") if isinstance(u.get("output_tokens_details"), dict) else {}
            ev = {"k": "usage", "src": SRC, "sid": rec_sid, "ts": ts, "model": model, "in": inp, "out": out,
                  "cr": cr, "cw5m": cw5, "cw1h": cw1, "sub": rec_side, "proj": cwd, "rid": key_mid,
                  "ctx": inp + cr + cw}
            if rec_psid:
                ev["psid"] = rec_psid
            if otd.get("thinking_tokens") is not None:
                ev["reason"] = int(otd.get("thinking_tokens") or 0)
            tier = u.get("service_tier")
            speed = u.get("speed")
            if tier:
                ev["tier"] = short_enum(tier)
            if speed and speed != "standard":
                ev["speed"] = short_enum(speed)
            if stu.get("web_search_requests"):
                ev["ws"] = int(stu["web_search_requests"])
            if stu.get("web_fetch_requests"):
                ev["wf"] = int(stu["web_fetch_requests"])
            eff = o.get("perTurnEffort") or o.get("effort")
            if eff:
                ev["eff"] = short_enum(eff)
            if ttl_src in ("unknown", "adjusted"):
                ev["ttl"] = ttl_src
                st["ttl_" + ttl_src] += 1
            if entry:
                ev["entry"] = entry
            if agent_id:
                ev["agent"] = agent_id
            st["usage_lines"] += 1
            if msg.get("stop_reason") is not None:
                stopped.add(key_mid)
            prev = best.get(key_mid)
            score = (out, inp + cr + cw)
            if prev is None:
                ev["_score"] = score
                best[key_mid] = ev
            else:
                st["usage_dup_lines_same_file"] += 1
                if score != prev["_score"]:
                    st["usage_partial_variants"] += 1
                if score > prev["_score"]:
                    ev["_score"] = score
                    ev["ts"] = prev["ts"] if prev["ts"] and ts and prev["ts"] < ts else ts
                    best[key_mid] = ev
            # advisor (server-side sub-inference) iterations are NOT in top-level usage
            for idx, it in extras:
                icc = it.get("cache_creation") if isinstance(it.get("cache_creation"), dict) else {}
                icw = int(it.get("cache_creation_input_tokens") or 0)
                i5 = int(icc.get("ephemeral_5m_input_tokens") or 0)
                i1 = int(icc.get("ephemeral_1h_input_tokens") or 0)
                if i5 + i1 != icw:
                    i5, i1 = icw, 0
                iin = int(it.get("input_tokens") or 0)
                icr = int(it.get("cache_read_input_tokens") or 0)
                aev = {"k": "usage", "src": SRC, "sid": rec_sid, "ts": ts,
                       "model": it.get("model") or model, "in": iin,
                       "out": int(it.get("output_tokens") or 0), "cr": icr, "cw5m": i5, "cw1h": i1,
                       "sub": rec_side, "proj": cwd, "rid": "%s:it%d" % (key_mid, idx),
                       "ctx": iin + icr + icw, "iter": short_enum(it.get("type") or "message")}
                if rec_psid:
                    aev["psid"] = rec_psid
                if entry:
                    aev["entry"] = entry
                if agent_id:
                    aev["agent"] = agent_id
                aev["_score"] = (aev["out"], aev["ctx"])
                k2 = aev["rid"]
                if k2 not in best or aev["_score"] > best[k2]["_score"]:
                    best[k2] = aev
                st["extra_iteration_lines:" + str(aev["iter"])] += 1

        elif t == "user":
            msg = o.get("message") if isinstance(o.get("message"), dict) else {}
            content = msg.get("content")
            bed = o.get("bashEditDiff")
            if isinstance(bed, dict) and isinstance(bed.get("changedLines"), list):
                files_ = bed.get("changedFiles") if isinstance(bed.get("changedFiles"), list) else []
                created = set(x for x in (bed.get("createdFiles") or []) if isinstance(x, str))
                for i, cl in enumerate(bed["changedLines"]):
                    if not isinstance(cl, dict):
                        continue
                    fp = files_[i] if i < len(files_) and isinstance(files_[i], str) else None
                    ev = {"k": "edit", "src": SRC, "sid": rec_sid, "ts": ts, "tool": "Bash", "ext": ext_of(fp),
                          "added": int(cl.get("added") or 0), "removed": int(cl.get("removed") or 0),
                          "ph": phash(fp), "sub": rec_side, "proj": cwd, "m": "bashEditDiff"}
                    if fp in created:
                        ev["new"] = True
                    if rec_psid:
                        ev["psid"] = rec_psid
                    R.edits.append(("bed:%s:%s:%d" % (rec_sid, o.get("uuid") or ts, i), ev))
                    st["edit_m:bashEditDiff"] += 1
            who, what, via, auto = classify_user(o, sub_file, entry)
            st["user:%s:%s" % (who, via)] += 1
            if what == "tool_result":
                if isinstance(content, list):
                    for b in content:
                        if isinstance(b, dict) and b.get("type") == "tool_result":
                            tid = b.get("tool_use_id")
                            err = bool(b.get("is_error"))
                            ev = {"k": "act", "src": SRC, "sid": rec_sid, "ts": ts, "who": "tool",
                                  "what": "tool_result", "tool": short_enum(tool_names.get(tid), 80),
                                  "sub": rec_side, "proj": cwd, "auto": True}
                            if err or (isinstance(o.get("toolUseResult"), dict) and o["toolUseResult"].get("success") is False):
                                ev["err"] = True     # a message to another agent that did not arrive only says so in the second place
                            if rec_psid:
                                ev["psid"] = rec_psid
                            R.acts.append(("tr:" + str(tid), ev))
                            pe = pending_edits.pop(tid, None)
                            if pe is not None:
                                if err:
                                    st["edit_failed_skipped"] += 1
                                else:
                                    tur = o.get("toolUseResult")
                                    if isinstance(tur, dict):
                                        sp = tur.get("structuredPatch")
                                        if tur.get("type") == "create":
                                            pe["new"] = True
                                            if isinstance(tur.get("content"), str):
                                                pe["added"], pe["removed"] = nlines(tur["content"]), 0
                                            pe.pop("flag", None) if pe.get("flag") == "write_noresult" else None
                                            pe["m"] = "result_create"
                                        elif isinstance(sp, list) and (sp or pe["tool"] != "Write"):
                                            a, r = patch_counts(sp)
                                            st["edit_calib_n_%s" % pe["tool"]] += 1
                                            st["edit_calib_%s_input_added" % pe["tool"]] += pe["added"]
                                            st["edit_calib_%s_input_removed" % pe["tool"]] += pe["removed"]
                                            st["edit_calib_%s_patch_added" % pe["tool"]] += a
                                            st["edit_calib_%s_patch_removed" % pe["tool"]] += r
                                            pe["added"], pe["removed"] = a, r
                                            pe["m"] = "patch"
                                            if pe["tool"] == "Write":
                                                pe["new"] = False
                                                pe.pop("flag", None)
                                    st["edit_m:" + pe["m"]] += 1
                                    R.edits.append(("ed:" + str(tid), pe))
                elif o.get("toolUseResult") is not None:
                    st["tool_result_without_blocks"] += 1
                continue
            if isinstance(o.get("origin"), dict) or o.get("turnOrigin"):
                saw_origin = True
            ch, im = text_len(content)
            ev = {"k": "act", "src": SRC, "sid": rec_sid, "ts": ts, "who": who, "what": what,
                  "sub": rec_side, "proj": cwd, "chars": ch, "auto": auto, "via": via}
            if via == "slash" and command_in(content):
                ev["skill"] = command_in(content)
            if im:
                ev["img"] = im
            if rec_psid:
                ev["psid"] = rec_psid
            if entry:
                ev["entry"] = entry
            if (who == "human" and via == "typed" and not isinstance(o.get("origin"), dict)
                    and not o.get("turnOrigin") and not o.get("promptSource")):
                fallback_prompts.append(ev)
            R.acts.append(("u:%s:%s:%s" % (rec_sid, ts, o.get("promptId") or o.get("uuid")), ev))

        elif t == "attachment":
            a = o.get("attachment") if isinstance(o.get("attachment"), dict) else {}
            if a.get("type") == "queued_command":
                org = a.get("origin") if isinstance(a.get("origin"), dict) else {}
                ok = org.get("kind")
                human = ok == "human" or (ok is None and a.get("commandMode") == "prompt" and not a.get("isMeta"))
                st["queued:" + str(short_enum(ok))] += 1
                if human and not sub_file:
                    pr = a.get("prompt")
                    ch, im = text_len(pr if pr is not None else a.get("content"))
                    ev = {"k": "act", "src": SRC, "sid": rec_sid, "ts": norm_ts(a.get("timestamp")) or ts,
                          "who": "human", "what": "prompt", "sub": rec_side, "proj": cwd, "chars": ch,
                          "auto": False, "via": "queued"}
                    if entry:
                        ev["entry"] = entry
                    R.acts.append(("q:%s:%s" % (rec_sid, a.get("source_uuid") or a.get("delivery_id") or ts), ev))

        elif t == "system":
            stp = o.get("subtype")
            st["system:" + str(short_enum(stp))] += 1
            if stp == "compact_boundary":
                cm = o.get("compactMetadata") if isinstance(o.get("compactMetadata"), dict) else {}
                ev = {"k": "act", "src": SRC, "sid": rec_sid, "ts": ts, "who": "agent", "what": "compact",
                      "sub": rec_side, "proj": cwd}
                trig = cm.get("trigger")
                if trig:
                    ev["via"] = short_enum(trig)
                if cm.get("preTokens") is not None:
                    ev["pre"] = cm.get("preTokens")
                if rec_psid:
                    ev["psid"] = rec_psid
                R.acts.append(("c:%s:%s" % (rec_sid, o.get("uuid") or ts), ev))
            elif stp == "api_error":
                st["api_error_records"] += 1

        elif t == "cost-state":
            s2 = o.get("sessionId") or sid
            prev = R.costs.get(s2)
            key = (o.get("totalAPIDuration") or 0, o.get("totalCostUSD") or 0)
            if prev is None or key >= prev["_k"]:
                mu = {}
                for mname, v in (o.get("modelUsage") or {}).items():
                    if isinstance(v, dict):
                        mu[mname] = {"in": v.get("inputTokens"), "out": v.get("outputTokens"),
                                     "cr": v.get("cacheReadInputTokens"), "cw": v.get("cacheCreationInputTokens"),
                                     "cw5m": v.get("cacheCreationEphemeral5mInputTokens"),
                                     "cw1h": v.get("cacheCreationEphemeral1hInputTokens"),
                                     "think": v.get("thinkingTokens"), "ws": v.get("webSearchRequests"),
                                     "cost": v.get("costUSD")}
                R.costs[s2] = {"_k": key, "sid": s2, "start": norm_ts(o.get("startTime")),
                               "cost_usd": o.get("totalCostUSD"), "api_ms": o.get("totalAPIDuration"),
                               "dur_ms": o.get("totalDuration"), "tool_ms": o.get("totalToolDuration"),
                               "lines_added": o.get("totalLinesAdded"), "lines_removed": o.get("totalLinesRemoved"),
                               "unknown_model_cost": o.get("hasUnknownModelCost"), "models": mu,
                               "file_sid": sid}
    # clients that tag human prompts with origin/turnOrigin: untagged "text" prompts are hook/automation
    # continuations (e.g. Stop-hook feedback), not typed input
    if saw_origin:
        for ev in fallback_prompts:
            ev["who"] = "agent"
            ev["auto"] = True
            ev["via"] = "untagged_in_tagged_client"
            st["user:reclassified_untagged_to_auto"] += 1
    else:
        st["user:fallback_human_prompts"] += len(fallback_prompts)
    # flush per-message act events
    for mid, (ts, ch, model, rsid, rside, cwd, rpsid) in msg_chars.items():
        ev = {"k": "act", "src": SRC, "sid": rsid, "ts": ts, "who": "agent", "what": "msg", "sub": rside,
              "proj": cwd, "chars": ch}
        if model:
            ev["model"] = model
        if rpsid:
            ev["psid"] = rpsid
        R.acts.append(("m:" + str(mid), ev))
    if pending_edits:
        st["edit_unpaired_skipped"] += len(pending_edits)
    for k_, ev_ in best.items():
        if not ev_.get("iter") and k_ not in stopped:
            ev_["part"] = True   # no line of this response carried a stop_reason: possibly truncated stream
            st["usage_no_stop_reason"] += 1
    R.usage = list(best.values())
    st["lines"] = n
    ent = entries.most_common(1)[0][0] if entries else None
    R.session = {"k": "session", "src": SRC, "sid": sid, "start": s_start, "end": s_end, "proj": proj,
                 "ver": max(vers, key=_verkey) if vers else None,
                 "entry": entry_norm(ent, info.get("cowork")), "file": info["path"], "sub": sub_file}
    if psid:
        R.session["psid"] = psid
    if wf:
        R.session["wf"] = wf
    R.stats["versions"] = 0
    R.session["_versions"] = dict(vers)
    R.session["_entries"] = dict(entries)
    return R


def _verkey(v):
    try:
        return tuple(int(x) for x in re.findall(r"\d+", v or ""))
    except Exception:
        return ()


def _worker(info):
    try:
        with open(info["path"], "rb") as fh:
            return process_stream(fh, info)
    except Exception as e:  # tolerate unreadable files
        R = FileResult(info["path"])
        R.stats["file_error:" + type(e).__name__] += 1
        return R


# ----------------------------------------------------------------------------- archives
def iter_archive(path_or_obj, label, depth=0):
    """Yield (member_name, fileobj) for regular members; recurses into nested archives (streaming)."""
    if depth > 3:
        return
    try:
        if isinstance(path_or_obj, str):
            tf = tarfile.open(path_or_obj, mode="r|*")
        else:
            tf = tarfile.open(fileobj=path_or_obj, mode="r|*")
    except Exception:
        return
    with tf:
        for m in tf:
            if not m.isfile():
                continue
            name = m.name
            if name.endswith(ARCHIVE_EXT):
                f = tf.extractfile(m)
                if f is not None:
                    for x in iter_archive(f, label + "!" + name, depth + 1):
                        yield x
                continue
            c = classify_path(name)
            if c is None:
                continue
            f = tf.extractfile(m)
            if f is not None:
                yield (label + "!" + name, c, f)


# ----------------------------------------------------------------------------- side sources
def read_history(path, seen, out_events, stats):
    """path: filesystem path or a binary file object (archive member stream)."""
    if hasattr(path, "read"):
        fh = path
    else:
        try:
            fh = open(path, "rb")
        except OSError:
            return
    with fh:
        for raw in fh:
            try:
                o = json.loads(raw)
            except Exception:
                stats["history_bad_lines"] += 1
                continue
            if not isinstance(o, dict):
                continue
            ts = norm_ts(o.get("timestamp"))
            sidv = o.get("sessionId")
            proj = o.get("project")
            key = (ts, sidv, proj)
            if key in seen:
                stats["history_dup"] += 1
                continue
            seen.add(key)
            ev = {"k": "act", "src": SRC_HIST, "ts": ts, "who": "human", "what": "prompt", "auto": False}
            if sidv:
                ev["sid"] = sidv
            if proj:
                ev["proj"] = proj
            said = o.get("display")
            if isinstance(said, str) and said.startswith("/") and skill_key(said.split(None, 1)[0]):
                ev["skill"] = skill_key(said.split(None, 1)[0])
            out_events.append(ev)


def normalize_stats_cache(path):
    with open(path, "r", encoding="utf-8") as fh:
        d = json.load(fh)
    daily = {}
    for r in d.get("dailyActivity") or []:
        if isinstance(r, dict) and r.get("date"):
            daily.setdefault(r["date"], {})["messages"] = r.get("messageCount")
            daily[r["date"]]["sessions"] = r.get("sessionCount")
            daily[r["date"]]["tool_calls"] = r.get("toolCallCount")
    for r in d.get("dailyModelTokens") or []:
        if isinstance(r, dict) and r.get("date"):
            daily.setdefault(r["date"], {})["tokens_in_plus_out_by_model"] = r.get("tokensByModel") or {}
    mu = {}
    for m, v in (d.get("modelUsage") or {}).items():
        if isinstance(v, dict):
            mu[m] = {"in": v.get("inputTokens"), "out": v.get("outputTokens"), "cr": v.get("cacheReadInputTokens"),
                     "cw": v.get("cacheCreationInputTokens"), "web_search": v.get("webSearchRequests"),
                     "cost_usd_field": v.get("costUSD")}
    ls = d.get("longestSession") or {}
    return {
        "source": "stats-cache.json", "format_version": d.get("version"),
        "last_computed_date": d.get("lastComputedDate"), "first_session_ts": norm_ts(d.get("firstSessionDate")),
        "total_sessions": d.get("totalSessions"), "total_messages": d.get("totalMessages"),
        "longest_session": {"duration_ms": ls.get("duration"), "messages": ls.get("messageCount"),
                            "start_ts": norm_ts(ls.get("timestamp"))},
        "hour_counts_local": d.get("hourCounts"),
        "speculation_time_saved_ms": d.get("totalSpeculationTimeSavedMs"),
        "model_usage_total": mu,
        "daily": [dict(date=k, **v) for k, v in sorted(daily.items())],
        "semantics": {
            "daily.tokens_in_plus_out_by_model": "uncached input + output tokens only (no cache read/write); "
                                                 "verified equal to modelUsage in+out sums",
            "model_usage_total": "lifetime totals over the transcripts that existed whenever the cache was recomputed",
            "dates": "calendar dates as computed by Claude Code (local vs UTC basis unverified); messages/tokens "
                     "appear to be bucketed by session start date (a 41-day session sits on its first day)",
            "hour_counts_local": "session starts per local hour (as computed by Claude Code)",
            "cost_usd_field": "always 0 for subscription accounts; not a price",
        },
    }


CONFIG_WHITELIST = ("numStartups", "firstStartTime", "claudeCodeFirstTokenDate", "installMethod",
                    "promptQueueUseCount", "memoryUsageCount", "btwUseCount", "autoUpdates")
PROJ_WHITELIST = ("lastCost", "lastAPIDuration", "lastDuration", "lastLinesAdded", "lastLinesRemoved",
                  "lastTotalInputTokens", "lastTotalOutputTokens", "lastTotalCacheCreationInputTokens",
                  "lastTotalCacheReadInputTokens", "lastTotalWebSearchRequests", "lastSessionId",
                  "lastToolDuration", "lastModelUsage")


def read_claude_json(path):
    with open(path, "r", encoding="utf-8") as fh:
        d = json.load(fh)
    out = {"source": "~/.claude.json (whitelisted counters only; no identity/account fields)"}
    for k in CONFIG_WHITELIST:
        if k in d:
            out[k] = d[k]
    for k in ("toolUsage", "skillUsage", "pluginUsage"):
        v = d.get(k)
        if isinstance(v, dict):
            cleaned = {}
            for name, val in v.items():
                if isinstance(val, dict):
                    cleaned[name] = {kk: vv for kk, vv in val.items() if isinstance(vv, (int, float, str)) and kk.lower().find("path") < 0}
                elif isinstance(val, (int, float)):
                    cleaned[name] = val
            out[k] = cleaned
    projs = {}
    for p, v in (d.get("projects") or {}).items():
        if isinstance(v, dict) and any(k in v for k in PROJ_WHITELIST):
            projs[p] = {k: v[k] for k in PROJ_WHITELIST if k in v}
    out["projects_last_session"] = projs
    out["semantics"] = {"projects_last_session": "Claude Code keeps only the LAST session's totals per project dir",
                        "toolUsage/skillUsage": "lifetime usage counters kept by the client"}
    return out


def read_desktop_meta(paths):
    rows = []
    for p in paths:
        try:
            with open(p, "r", encoding="utf-8") as fh:
                d = json.load(fh)
        except Exception:
            continue
        if not isinstance(d, dict):
            continue
        rows.append({"desktop_sid": d.get("sessionId"), "cli_sid": d.get("cliSessionId"),
                     "created": norm_ts(d.get("createdAt")), "last_activity": norm_ts(d.get("lastActivityAt")),
                     "model": d.get("model"), "effort": d.get("effort"), "archived": d.get("isArchived"),
                     "permission_mode": d.get("permissionMode"), "record_kind": d.get("recordKind"),
                     "cwd": d.get("cwd")})
    return rows


# ----------------------------------------------------------------------------- main
def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--out", required=True)
    ap.add_argument("--root", action="append", default=[])
    ap.add_argument("--no-defaults", action="store_true", help="only scan --root paths")
    ap.add_argument("--no-desktop", action="store_true")
    ap.add_argument("--no-history", action="store_true")
    ap.add_argument("--workers", type=int, default=4)
    ap.add_argument("--claude-json", default=None, help="also read counters from this .claude.json (never read otherwise: no number needs it)")
    a = ap.parse_args(argv)
    os.makedirs(a.out, exist_ok=True)
    roots = ([] if a.no_defaults else default_roots(a.no_desktop)) + [os.path.abspath(os.path.expanduser(r)) for r in a.root]
    found = collections.defaultdict(list)
    archives = []
    for r in roots:
        if os.path.isfile(r) and r.endswith(ARCHIVE_EXT):
            archives.append(r)
        else:
            walk_dir_root(r, found)
    archives += [p for p, _ in found.pop("archive", [])]

    meta = {"collector": "collect_claude_code.py", "schema": "vcw-events-v1", "generated_at": iso_from_ms(_dt.datetime.now().timestamp() * 1000),
            "roots": roots, "archives": archives, "files": {k: len(v) for k, v in found.items()}}
    stats = collections.Counter()
    best = {}
    seen_act = set()
    seen_edit = set()
    sessions = {}
    costs = {}
    versions = collections.Counter()
    entries = collections.Counter()
    submeta = {}
    rid_files = collections.Counter()   # how many files contributed the same rid
    events_path = os.path.join(a.out, SRC + ".events.jsonl.gz")
    tmp_path = events_path + ".tmp"
    gz = gzip.open(tmp_path, "wt", encoding="utf-8", compresslevel=6)
    counts = collections.Counter()

    def write(ev):
        gz.write(json.dumps(ev, ensure_ascii=False, separators=(",", ":")) + "\n")
        counts[ev["k"]] += 1

    def absorb(R):
        stats.update(R.stats)
        for ev in R.usage:
            rid = ev["rid"]
            rid_files[rid] += 1
            prev = best.get(rid)
            if prev is None:
                best[rid] = ev
            else:
                stats["usage_dup_across_files"] += 1
                # prefer more complete record; tie -> keep main-session attribution
                if ev["_score"] > prev["_score"] or (ev["_score"] == prev["_score"] and prev.get("sub") and not ev.get("sub")):
                    best[rid] = ev
        for key, ev in R.acts:
            if key in seen_act:
                stats["act_dup_dropped"] += 1
                continue
            seen_act.add(key)
            write(ev)
        for key, ev in R.edits:
            if key in seen_edit:
                stats["edit_dup_dropped"] += 1
                continue
            seen_edit.add(key)
            write(ev)
        s = R.session
        if s and s.get("sid"):
            versions.update(s.pop("_versions", {}))
            entries.update(s.pop("_entries", {}))
            prev = sessions.get(s["sid"])
            if prev is None:
                s["files"] = 1
                sessions[s["sid"]] = s
            else:
                stats["session_copies_merged"] += 1
                prev["files"] += 1
                for k in ("start",):
                    if s.get(k) and (not prev.get(k) or s[k] < prev[k]):
                        prev[k] = s[k]
                if s.get("end") and (not prev.get("end") or s["end"] > prev["end"]):
                    prev["end"] = s["end"]
                    prev["file"] = s["file"]
                    if s.get("proj"):
                        prev["proj"] = s["proj"]
                if s.get("ver") and _verkey(s["ver"]) > _verkey(prev.get("ver")):
                    prev["ver"] = s["ver"]
        for k, v in R.costs.items():
            p = costs.get(k)
            if p is None or v["_k"] > p["_k"]:
                costs[k] = v

    # directory transcripts: main first (attribution preference), then subagents
    infos = []
    for kind in ("main", "sub"):
        for p, c in sorted(found.get(kind, []), key=lambda x: x[0]):
            infos.append({"path": p, "kind": c[0], "proj_dir": c[1], "sid": c[2], "rel": c[3],
                          "cowork": "local-agent-mode-sessions" in p})
    for p, c in found.get("submeta", []):
        try:
            with open(p, "r", encoding="utf-8") as fh:
                d = json.load(fh)
            submeta[(c[2], os.path.basename(p)[len("agent-"):-len(".meta.json")])] = d
        except Exception:
            stats["submeta_unreadable"] += 1
    workers = max(1, min(4, a.workers))
    # biggest first for better load balance
    infos.sort(key=lambda i: (0 if i["kind"] == "main" else 1, -os.path.getsize(i["path"]) if os.path.exists(i["path"]) else 0))
    with Pool(workers) as pool:
        for R in pool.imap_unordered(_worker, infos, chunksize=2):
            absorb(R)
    # archives (streamed serially)
    hist_files = [p for p, _ in found.get("history", [])]
    stats_files = [p for p, _ in found.get("stats", [])]
    arch_hist = []
    hseen = set()
    hevents = []
    for ap_ in archives:
        for label, c, f in iter_archive(ap_, ap_):
            kind = c[0]
            stats["archive_member:" + kind] += 1
            if kind in ("main", "sub"):
                info = {"path": label, "kind": kind, "proj_dir": c[1], "sid": c[2], "rel": c[3],
                        "cowork": "local-agent-mode-sessions" in label}
                absorb(process_stream(f, info))
            elif kind == "submeta":
                try:
                    submeta[(c[2], os.path.basename(label)[len("agent-"):-len(".meta.json")])] = json.loads(f.read())
                except Exception:
                    stats["submeta_unreadable"] += 1
            elif kind == "history" and not a.no_history:
                # parsed immediately from the member stream (prompt text is never written to disk)
                read_history(f, hseen, hevents, stats)
                arch_hist.append(label)

    # usage: write deduplicated
    tot_by_model = collections.defaultdict(lambda: collections.Counter())
    by_month = collections.defaultdict(lambda: collections.Counter())
    first_ts = last_ts = None
    for rid, ev in best.items():
        ev.pop("_score", None)
        sm = submeta.get((ev.get("psid"), ev.get("agent"))) if ev.get("agent") else None
        if sm:
            if sm.get("agentType"):
                ev["agent_type"] = short_enum(sm.get("agentType"), 60)
        write(ev)
        m = ev.get("model")
        for k in ("in", "out", "cr", "cw5m", "cw1h"):
            tot_by_model[m][k] += ev.get(k, 0)
            by_month[(ev.get("ts") or "?")[:7]][k] += ev.get(k, 0)
        tot_by_model[m]["requests"] += 1
        by_month[(ev.get("ts") or "?")[:7]]["requests"] += 1
        if ev.get("ts"):
            first_ts = ev["ts"] if first_ts is None or ev["ts"] < first_ts else first_ts
            last_ts = ev["ts"] if last_ts is None or ev["ts"] > last_ts else last_ts
    # sessions
    sess_by_month = collections.Counter()
    for sid, s in sessions.items():
        if s.get("psid") and submeta:
            sm = submeta.get((s["psid"], sid[len("agent-"):]))
            if sm:
                s["agent_type"] = short_enum(sm.get("agentType"), 60)
                if sm.get("model"):
                    s["agent_model"] = short_enum(sm.get("model"), 60)
        if not s.get("start"):
            stats["session_without_ts"] += 1
        sess_by_month[((s.get("start") or "?")[:7], "sub" if s.get("sub") else "main")] += 1
        write(s)
    # history
    hist_info = {}
    if not a.no_history:
        for p in hist_files:
            read_history(p, hseen, hevents, stats)
        tx_sids = set(sessions.keys())
        hm = collections.Counter()
        with_tx = 0
        for ev in hevents:
            if ev.get("sid") in tx_sids:
                ev["tx"] = True
                with_tx += 1
            hm[(ev.get("ts") or "?")[:7]] += 1
            write(ev)
        hist_info = {"files": hist_files + arch_hist, "prompts": len(hevents),
                     "prompts_whose_session_has_transcript": with_tx, "by_month": dict(sorted(hm.items())),
                     "note": "history.jsonl rows are prompts entered in the interactive CLI prompt box (incl. slash "
                             "commands); Desktop/SDK prompts are not recorded there. Rows with tx=true duplicate "
                             "transcript prompts: count them once."}
    gz.close()
    os.replace(tmp_path, events_path)

    # cost-state snapshots
    if costs:
        with gzip.open(os.path.join(a.out, SRC + ".session_costs.jsonl.gz"), "wt", encoding="utf-8") as fh:
            for v in costs.values():
                v.pop("_k", None)
                fh.write(json.dumps(v, ensure_ascii=False) + "\n")
    # official stats
    official = None
    best_stats = None
    for p in stats_files:
        try:
            ns = normalize_stats_cache(p)
            ns["path"] = p
            if best_stats is None or (ns.get("last_computed_date") or "") > (best_stats.get("last_computed_date") or ""):
                best_stats = ns
        except Exception as e:
            stats["stats_cache_error:" + type(e).__name__] += 1
    if best_stats:
        with open(os.path.join(a.out, SRC + ".official_stats.json"), "w", encoding="utf-8") as fh:
            json.dump(best_stats, fh, ensure_ascii=False, indent=1)
        official = {"path": best_stats["path"], "last_computed_date": best_stats["last_computed_date"]}
    # ~/.claude.json
    if a.claude_json:
        cj = a.claude_json
        if os.path.isfile(cj):
            try:
                with open(os.path.join(a.out, SRC + ".config_stats.json"), "w", encoding="utf-8") as fh:
                    json.dump(read_claude_json(cj), fh, ensure_ascii=False, indent=1)
            except Exception as e:
                stats["claude_json_error:" + type(e).__name__] += 1
    # desktop metadata
    dm = read_desktop_meta([p for p, _ in found.get("desktopmeta", [])])
    if dm:
        have = sum(1 for r in dm if r.get("cli_sid") in sessions)
        with open(os.path.join(a.out, SRC + ".desktop_sessions.json"), "w", encoding="utf-8") as fh:
            json.dump({"sessions": dm, "with_transcript": have}, fh, ensure_ascii=False, indent=1)
        meta["desktop_sessions"] = {"count": len(dm), "with_transcript": have}

    dup_rids = sum(1 for v in rid_files.values() if v > 1)
    meta.update({
        "event_counts": dict(counts),
        "coverage": {"usage_first_ts": first_ts, "usage_last_ts": last_ts},
        "usage_totals_by_model": {m: dict(v) for m, v in sorted(tot_by_model.items(), key=lambda kv: str(kv[0]))},
        "usage_totals_by_month": {m: dict(v) for m, v in sorted(by_month.items())},
        "sessions_by_month": {"%s/%s" % k: v for k, v in sorted(sess_by_month.items())},
        "client_versions": dict(sorted(versions.items(), key=lambda kv: _verkey(kv[0]))),
        "entrypoints": dict(entries),
        "dedup": {
            "usage_lines_seen": stats.get("usage_lines", 0),
            "usage_dup_lines_same_file": stats.get("usage_dup_lines_same_file", 0),
            "usage_partial_variants_upgraded": stats.get("usage_partial_variants", 0),
            "usage_rids_in_multiple_files": dup_rids,
            "usage_dup_across_files": stats.get("usage_dup_across_files", 0),
            "usage_unique_requests": len(best),
            "act_dup_dropped": stats.get("act_dup_dropped", 0),
            "edit_dup_dropped": stats.get("edit_dup_dropped", 0),
            "session_copies_merged": stats.get("session_copies_merged", 0),
            "rule": "usage key = message.id (fallback requestId, uuid); per key keep the line with max "
                    "(output_tokens, prompt tokens) = final streaming state; same key across files/roots kept once.",
        },
        "token_semantics": {
            "per_request_deltas": True,
            "in": "message.usage.input_tokens = uncached input only; cache reads/writes are separate fields",
            "out": "output_tokens incl. thinking; reason = output_tokens_details.thinking_tokens",
            "cw5m/cw1h": "from usage.cache_creation.ephemeral_*; for multi-iteration (advisor) responses the split "
                         "is summed over executor iterations because the top-level split is not consistent",
            "iterations": "usage.iterations: the subset that sums to top-level usage is the logged call; the other "
                          "entries (advisor_message sub-inference, or the refused primary attempt before a "
                          "fallback_message) are separate model calls NOT in top-level usage; emitted as extra usage "
                          "events with iter=<type>, rid=<msgid>:itN, model=<iteration model>",
            "synthetic": "model '<synthetic>' records are client-generated (errors), zero tokens, skipped",
        },
        "history": hist_info,
        "official_stats": official,
        "cost_state_sessions": len(costs),
        "stats": dict(sorted(stats.items())),
    })
    with open(os.path.join(a.out, SRC + ".meta.json"), "w", encoding="utf-8") as fh:
        json.dump(meta, fh, ensure_ascii=False, indent=1)
    print(json.dumps({"out": a.out, "events": dict(counts), "unique_requests": len(best),
                      "sessions": len(sessions)}, ensure_ascii=False))


if __name__ == "__main__":
    main()
