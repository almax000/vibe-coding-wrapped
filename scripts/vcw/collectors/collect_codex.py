#!/usr/bin/env python3
"""collect_codex.py — normalize local OpenAI Codex (CLI / IDE / Desktop app) logs
into the Vibe-Coding-Wrapped event schema.  stdlib only.

Usage:
  python3 collect_codex.py --out DIR [--root PATH ...] [--codex-home PATH]
                           [--workers 4] [--no-db] [--no-history-db]

Sources (default CODEX_HOME = $CODEX_HOME or ~/.codex):
  <home>/sessions/**/rollout-*.jsonl[.zst|.gz]           live rollouts
  <home>/archived_sessions/rollout-*.jsonl[.zst|.gz]     archived rollouts
  <home>/state_5.sqlite   (table threads)   per-thread aggregate tokens_used,
                          model, effort, cwd, source  -> "agg" usage for threads
                          whose rollout file no longer exists
  <home>/thread_history_*.sqlite (thread_turns / thread_items) -> activity
                          backfill (turns, tool calls, edits) for those threads
  <home>/history.jsonl    prompt timestamps (src "codex-history"; text ignored)
  --root PATH             extra dirs (e.g. backups) scanned recursively for
                          rollout files; a dir containing sessions/ or
                          archived_sessions/ is treated as a codex home.

Privacy: no message text, prompt, tool input/output or title is ever written.
Only lengths, counts, ids, model names, tool names, cwd paths and sha1(path).

Token semantics (verified on real data):
  * event_msg/token_count.info.last_token_usage = per-request usage;
    total_token_usage = cumulative per thread (can be RESET/rebased when a thread
    is continued from an earlier point, so cumulative deltas are NOT reliable).
  * token_usage_record (newer clients) = per-response usage with response_id;
    superset of token_count (also logs remote-compaction requests).
  * input_tokens INCLUDES cached_input_tokens; total_tokens = input + output;
    output_tokens INCLUDES reasoning_output_tokens.
  Normalized: in = input - cached - cache_write, cr = cached, cw5m = cache_write
  (TTL unknown), out = output, reason = reasoning (informational).
"""
import argparse, collections, datetime, gzip, hashlib, io, json, os, re, shutil
import sqlite3, subprocess, sys, time
from concurrent.futures import ProcessPoolExecutor

from vcw.roots import db_uri, ext_of

SRC = "codex"
UUID_RX = re.compile(r"([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})")
TYPE_RX = re.compile(rb'"type":"([A-Za-z_]+)"')
TS_RX = re.compile(rb'"timestamp":"([^"]+)"')
ITEM_RX = re.compile(rb'"item":\{"type":"([A-Za-z_]+)"')
ROLL_RX = re.compile(r"^rollout-.*\.jsonl(\.zst|\.gz)?$")
# turn_attribution.turn_trigger values meaning "a person started this turn".
# Everything else (guardian_review, goal, automation_heartbeat_scheduled,
# app_tool_send_message, app_update_resume, *_retry*, resume_interrupted_task, exec, ...)
# is treated as automatic.  None = older clients without attribution.
HUMAN_TRIGGERS = {None, "", "composer", "queue", "composer_queue_run_now", "remote_ios",
                  "send_user_message_async_question", "user", "user_input"}
# a user-role message that opens with one of these tags was put there by the app or by another session, not typed
INJECTED_RX = re.compile(r"\s*<(codex_delegation|heartbeat|task-notification|system-reminder|local-command-stdout"
                         r"|local-command-stderr|bash-stdout|bash-stderr)[\s>/]")
TOK_FIELDS = ("input_tokens", "cached_input_tokens", "cache_write_input_tokens",
              "output_tokens", "reasoning_output_tokens", "total_tokens")
HOME = os.path.expanduser("~")


def mark_injected(ev, text):
    """Keep the tag's name only, never the text. `auto` stays as it is, so nothing that counts prompts changes."""
    m = INJECTED_RX.match(text) if isinstance(text, str) else None
    if m:
        ev["inj"] = m.group(1)
    return ev


def tilde(p):
    if p and isinstance(p, str) and p.startswith(HOME + os.sep):
        return "~" + p[len(HOME):]
    return p


def sha12(s):
    return hashlib.sha1(s.encode("utf-8", "replace")).hexdigest()[:12]


def iso_ms(ms):
    return datetime.datetime.fromtimestamp(ms / 1000, datetime.timezone.utc) \
        .strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def iso_s(s):
    return datetime.datetime.fromtimestamp(s, datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def norm_ts(ts):
    """Codex timestamps are already UTC ISO with Z; normalise variants."""
    if not ts or not isinstance(ts, str):
        return None
    if ts.endswith("Z"):
        return ts
    try:
        d = datetime.datetime.fromisoformat(ts)
        if d.tzinfo is None:
            d = d.replace(tzinfo=datetime.timezone.utc)
        return d.astimezone(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"
    except Exception:
        return ts


# ---------------------------------------------------------------- file opening
def open_lines(path):
    """Yield raw byte lines of a (possibly compressed) jsonl file."""
    if path.endswith(".zst"):
        try:
            from compression import zstd  # Python >= 3.14
            with zstd.open(path, "rb") as fh:
                yield from fh
            return
        except ImportError:
            pass
        exe = shutil.which("zstd")
        if not exe:
            raise RuntimeError("no zstd decoder (need python>=3.14 or zstd CLI)")
        p = subprocess.Popen([exe, "-dc", "--", path], stdout=subprocess.PIPE,
                             stderr=subprocess.DEVNULL, bufsize=1 << 20)
        try:
            yield from p.stdout
        finally:
            p.stdout.close()
            p.kill() if p.poll() is None else None
            p.wait()
        return
    if path.endswith(".gz"):
        with gzip.open(path, "rb") as fh:
            yield from fh
        return
    with open(path, "rb") as fh:
        yield from fh


# ------------------------------------------------------------- diff counting
def count_unified(diff):
    """Count added/removed lines in a unified diff (headers before first @@ ignored)."""
    a = r = 0
    in_hunk = False
    for ln in diff.split("\n"):
        if ln.startswith("@@"):
            in_hunk = True
            continue
        if not in_hunk:
            continue
        if ln.startswith("+"):
            a += 1
        elif ln.startswith("-"):
            r += 1
    return a, r


def nlines(text):
    if not text:
        return 0
    n = text.count("\n")
    return n + (0 if text.endswith("\n") else 1)


def change_counts(kind, diff, content):
    """kind in add/delete/update; returns (added, removed, new)."""
    if diff and "@@" in diff:
        a, r = count_unified(diff)
        return a, r, kind == "add"
    body = diff if diff else content
    if kind == "add":
        return nlines(body), 0, True
    if kind == "delete":
        return 0, nlines(body), False
    if body:  # update without hunks: count +/- prefixed lines
        a = sum(1 for l in body.split("\n") if l.startswith("+") and not l.startswith("+++"))
        r = sum(1 for l in body.split("\n") if l.startswith("-") and not l.startswith("---"))
        return a, r, False
    return 0, 0, False


def parse_apply_patch(patch):
    """Codex apply_patch envelope -> list of (path, added, removed, new)."""
    out = []
    cur = None
    for ln in patch.split("\n"):
        if ln.startswith("*** Add File: "):
            cur = [ln[14:].strip(), 0, 0, True]; out.append(cur)
        elif ln.startswith("*** Update File: "):
            cur = [ln[17:].strip(), 0, 0, False]; out.append(cur)
        elif ln.startswith("*** Delete File: "):
            cur = [ln[17:].strip(), 0, 0, False]; out.append(cur)
        elif ln.startswith("*** "):
            continue
        elif cur is not None:
            if ln.startswith("+"):
                cur[1] += 1
            elif ln.startswith("-"):
                cur[2] += 1
    return [tuple(x) for x in out]


# ------------------------------------------------------------- usage mapping
def usage_fields(u, includes_reasoning=None):
    """Map a Codex token usage dict to normalized fields + anomaly flags."""
    inp = int(u.get("input_tokens") or 0)
    cached = int(u.get("cached_input_tokens") or 0)
    cw = int(u.get("cache_write_input_tokens") or 0)
    out = int(u.get("output_tokens") or 0)
    rsn = int(u.get("reasoning_output_tokens") or 0)
    tot = u.get("total_tokens")
    flags = []
    if cached > inp:
        flags.append("cached>input")
    if tot is not None and int(tot) != inp + out:
        flags.append("total!=in+out")
        if includes_reasoning is False and int(tot) == inp + out + rsn:
            out += rsn
            flags.append("reasoning_added")
    if rsn > out:
        flags.append("reason>out")
    uncached = inp - cached - cw
    if uncached < 0:
        uncached = max(0, inp - cached)
        flags.append("cw_not_in_input?")
    d = {"in": uncached, "out": out, "cr": cached}
    if cw:
        d["cw5m"] = cw
    if rsn:
        d["reason"] = rsn
    d["ctx"] = inp
    return d, flags


def ukey(u):
    return tuple(int(u.get(k) or 0) for k in TOK_FIELDS)


# ------------------------------------------------------------- per-file parse
def classify_source(src):
    """source field: str ('cli','vscode','exec','mcp',...) or {'subagent':...}."""
    if isinstance(src, str):
        return src, None, None
    if isinstance(src, dict) and "subagent" in src:
        sa = src["subagent"]
        if isinstance(sa, dict):
            if "thread_spawn" in sa:
                ts = sa["thread_spawn"] or {}
                return "subagent", "thread_spawn", ts.get("parent_thread_id")
            if "other" in sa:
                return "subagent", str(sa["other"]), None
            k = next(iter(sa), None)
            return "subagent", str(k), None
        return "subagent", str(sa), None
    return (json.dumps(src)[:40] if src is not None else None), None, None


def thread_source(named, kind):
    """What the log names as the thread's source. The reviewer also shows as a subagent of the kind "guardian": either mark is enough."""
    return named or ("guardian_review" if kind == "guardian" else None)


def entry_of(source, originator):
    o = (originator or "").lower()
    if source == "exec" or "exec" in o:
        return "exec"
    if "desktop" in o:
        return "desktop"
    if source == "vscode" or "vscode" in o:
        return "ide"
    if source == "cli" or "tui" in o or "cli" in o:
        return "cli"
    if source == "mcp":
        return "mcp"
    return source or (originator or "unknown")


def parse_file(path):
    """Parse one rollout file. Returns dict(events=[...], stats=..., info=...)."""
    st = collections.Counter()
    anomalies = collections.Counter()
    enums = collections.defaultdict(collections.Counter)
    ev = []
    base = os.path.basename(path)
    ids = UUID_RX.findall(base)
    fid = ids[0] if ids else None
    own = None
    meta = {}
    tsrc = None
    sid = fid
    psid = None
    sub = False
    proj = None
    entry = None
    inherited = False
    cur_model = cur_effort = cur_tier = cur_trigger = cur_turn = None
    turn_model = {}
    turn_trig = {}
    first_ts = last_ts = None
    turs = []          # (idx, ts, usage, turn, model, rid)
    tcs = []           # (idx, ts, usage, turn, model, incl)
    prev_total = None
    have_items = False
    fb_acts = []       # fallback activity (only if file has no item_completed events)
    fb_edits = []
    n_lines = 0
    try:
        for idx, line in enumerate(open_lines(path)):
            n_lines += 1
            head = line[:400]
            tm = TS_RX.search(head)
            ts = norm_ts(tm.group(1).decode()) if tm else None
            types = TYPE_RX.findall(head[:300])
            top = types[0].decode() if types else None
            pt = types[1].decode() if len(types) > 1 else None
            st["rec:" + str(top)] += 1
            if top == "session_meta":
                try:
                    o = json.loads(line)
                except Exception:
                    anomalies["bad_json"] += 1
                    continue
                p = o.get("payload") or {}
                pid = p.get("id")
                if own is None:
                    own = pid or fid
                    sid = own
                    meta = p
                    src, skind, sparent = classify_source(p.get("source"))
                    par = p.get("parent_thread_id") or sparent
                    tsrc = thread_source(p.get("thread_source"), skind)
                    sub = bool(src == "subagent" or tsrc in ("subagent", "guardian_review")
                               or (par and par != own))
                    psid = par if par and par != own else (sparent if sparent != own else None)
                    proj = p.get("cwd")
                    entry = entry_of(src, p.get("originator"))
                    enums["originator"][str(p.get("originator"))] += 1
                    enums["source"][str(src) + (":" + skind if skind else "")] += 1
                    enums["thread_source"][str(tsrc)] += 1
                    enums["cli_version"][str(p.get("cli_version"))] += 1
                    st["has_history_base"] += 1 if p.get("history_base") is not None else 0
                elif pid and pid != own:
                    inherited = True
                    st["forked_history_files"] += 0  # counted below
                    anomalies["foreign_session_meta"] += 1
                continue
            if ts:
                if first_ts is None or ts < first_ts:
                    first_ts = ts
                if last_ts is None or ts > last_ts:
                    last_ts = ts
            # end of copied parent history
            if inherited and (pt in ("thread_settings_applied", "item_completed", "token_count")
                              or top == "token_usage_record"):
                inherited = False
            if inherited:
                st["inherited_lines"] += 1
                continue
            if top == "turn_context":
                o = json.loads(line)
                p = o.get("payload") or {}
                cur_model = p.get("model") or cur_model
                cur_effort = p.get("effort") or p.get("reasoning_effort") or cur_effort
                if p.get("service_tier"):
                    cur_tier = p.get("service_tier")
                if p.get("cwd") and not proj:
                    proj = p.get("cwd")
                if p.get("turn_id"):
                    turn_model[p["turn_id"]] = (cur_model, cur_effort)
                    cur_turn = p["turn_id"]
                enums["model"][str(cur_model)] += 1
                enums["effort"][str(cur_effort)] += 1
                continue
            if top == "event_msg":
                if pt == "item_completed":
                    have_items = True
                    m = ITEM_RX.search(line[:800])
                    it_type = m.group(1).decode() if m else None
                    if it_type in (None, "UserMessage", "AgentMessage", "FileChange",
                                   "McpToolCall", "Extension", "CollabAgentToolCall",
                                   "SubAgentActivity"):
                        o = json.loads(line)
                        p = o.get("payload") or {}
                        it = p.get("item") or {}
                        it_type = it.get("type")
                    else:
                        it = None
                        p = None
                    enums["item_type"][str(it_type)] += 1
                    handle_item(ev, it_type, it, ts, sid, sub, proj, entry, cur_trigger)
                    continue
                if pt in ("token_count", "task_started", "task_complete",
                          "thread_settings_applied", "turn_aborted", "context_compacted",
                          "user_message", "agent_message", "exec_command_end",
                          "patch_apply_end", "mcp_tool_call_end", "web_search_end"):
                    o = json.loads(line)
                    p = o.get("payload") or {}
                    enums["event_msg"][pt] += 1
                else:
                    enums["event_msg"][str(pt)] += 1
                    continue
                if pt == "token_count":
                    info = p.get("info")
                    if not info:
                        st["token_count_null"] += 1
                        continue
                    T = info.get("total_token_usage")
                    L = info.get("last_token_usage")
                    if T is not None and T == prev_total:
                        st["token_count_repeat"] += 1
                        continue
                    prev_total = T
                    if not L:
                        anomalies["token_count_no_last"] += 1
                        continue
                    if not (L.get("input_tokens") or L.get("output_tokens")):
                        # total-only snapshot (no split; seen around compaction) - not a request
                        anomalies["token_count_total_only_skipped"] += 1
                        continue
                    tcs.append((idx, ts, L, cur_turn, cur_model,
                                info.get("last_usage_includes_reasoning")))
                    enums["last_usage_includes_reasoning"][str(info.get("last_usage_includes_reasoning"))] += 1
                elif pt == "task_started":
                    ta = p.get("turn_attribution") or {}
                    cur_trigger = ta.get("turn_trigger")
                    cur_turn = p.get("turn_id") or cur_turn
                    if p.get("turn_id"):
                        turn_trig[p["turn_id"]] = cur_trigger
                    enums["turn_trigger"][str(cur_trigger)] += 1
                    a = {"k": "act", "src": SRC, "sid": sid, "ts": ts, "who": "agent",
                         "what": "turn_start", "sub": sub, "proj": proj}
                    if cur_trigger:
                        a["trig"] = cur_trigger
                    if sub or entry == "exec" or cur_trigger not in HUMAN_TRIGGERS:
                        a["auto"] = True
                    ev.append(a)
                elif pt in ("task_complete", "turn_aborted"):
                    a = {"k": "act", "src": SRC, "sid": sid, "ts": ts, "who": "agent",
                         "what": "turn_end", "sub": sub, "proj": proj}
                    if pt == "turn_aborted":
                        a["aborted"] = True
                    if isinstance(p.get("duration_ms"), int):
                        a["ms"] = p["duration_ms"]
                    ev.append(a)
                elif pt == "thread_settings_applied":
                    s = p.get("thread_settings") or {}
                    if s.get("service_tier"):
                        cur_tier = s["service_tier"]
                    enums["service_tier"][str(s.get("service_tier"))] += 1
                    if s.get("model"):
                        cur_model = s["model"]
                    if s.get("reasoning_effort"):
                        cur_effort = s["reasoning_effort"]
                elif pt == "context_compacted":
                    fb_acts.append({"k": "act", "src": SRC, "sid": sid, "ts": ts, "who": "agent",
                                    "what": "compact", "sub": sub, "proj": proj, "auto": True})
                elif pt == "user_message":
                    msg = p.get("message") or ""
                    a = {"k": "act", "src": SRC, "sid": sid, "ts": ts, "who": "human",
                         "what": "prompt", "sub": sub, "proj": proj,
                         "chars": len(msg) if isinstance(msg, str) else 0}
                    if sub or entry == "exec" or cur_trigger not in HUMAN_TRIGGERS:
                        a["auto"] = True
                    fb_acts.append(mark_injected(a, msg))
                elif pt == "agent_message":
                    msg = p.get("message") or ""
                    fb_acts.append({"k": "act", "src": SRC, "sid": sid, "ts": ts, "who": "agent",
                                    "what": "msg", "sub": sub, "proj": proj,
                                    "chars": len(msg) if isinstance(msg, str) else 0})
                elif pt == "exec_command_end":
                    fb_acts.append({"k": "act", "src": SRC, "sid": sid, "ts": ts, "who": "agent",
                                    "what": "tool_call", "tool": "exec_command", "sub": sub,
                                    "proj": proj})
                continue
            if top == "token_usage_record":
                o = json.loads(line)
                p = o.get("payload") or {}
                u = p.get("usage")
                if not u:
                    anomalies["tur_no_usage"] += 1
                    continue
                tid = p.get("thread_id")
                if tid and own and tid != own:
                    anomalies["tur_foreign_thread"] += 1
                turn = p.get("turn_id")
                mdl = p.get("model") or (turn_model.get(turn, (None,))[0]) or cur_model
                turs.append((idx, ts, u, turn, mdl, p.get("response_id")))
                continue
            if top == "compacted":
                fb_acts.append({"k": "act", "src": SRC, "sid": sid, "ts": ts, "who": "agent",
                                "what": "compact", "sub": sub, "proj": proj, "auto": True})
                continue
            if top == "response_item" and pt in ("function_call", "custom_tool_call",
                                                 "local_shell_call", "web_search_call"):
                # fallback activity source for old formats without item_completed
                try:
                    o = json.loads(line)
                except Exception:
                    anomalies["bad_json"] += 1
                    continue
                p = o.get("payload") or {}
                name = p.get("name") or pt
                enums["tool_name"][str(name)[:40]] += 1
                fb_acts.append({"k": "act", "src": SRC, "sid": sid, "ts": ts, "who": "agent",
                                "what": "tool_call", "tool": name, "sub": sub, "proj": proj})
                if name == "apply_patch":
                    patch = p.get("input")
                    if patch is None:
                        try:
                            patch = json.loads(p.get("arguments") or "{}").get("input")
                        except Exception:
                            patch = None
                    if isinstance(patch, str):
                        for pth, a, r, new in parse_apply_patch(patch):
                            fb_edits.append({"k": "edit", "src": SRC, "sid": sid, "ts": ts,
                                             "tool": "apply_patch", "ext": ext_of(pth),
                                             "added": a, "removed": r, "ph": sha12(pth),
                                             "new": new})
                continue
            if top == "response_item" and pt == "message" and not have_items:
                # fallback human prompts for old formats (role=user, typed text)
                if b'"role":"user"' in line[:2000] or b'"role": "user"' in line[:2000]:
                    st["resp_user_msgs"] += 1
                continue
    except Exception as e:  # truncated / corrupt file: keep what we have
        anomalies["read_error:" + type(e).__name__] += 1

    # ---- usage: token_usage_record preferred; token_count only when unmatched
    tur_keys = collections.Counter((t[3], ukey(t[2])) for t in turs)
    tur_keys_any = collections.Counter(ukey(t[2]) for t in turs)
    for (idx, ts, u, turn, mdl, rid) in turs:
        d, flags = usage_fields(u)
        for f in flags:
            anomalies["usage:" + f] += 1
        e = {"k": "usage", "src": SRC, "sid": sid, "ts": ts, "model": mdl, "sub": sub,
             "proj": proj, "rid": rid or ("tur:" + sha12(f"{sid}|{ts}|{ukey(u)}"))}
        if psid:
            e["psid"] = psid
        tm = turn_model.get(turn)
        if tm and tm[1]:
            e["effort"] = tm[1]
        if cur_tier:
            e["tier"] = cur_tier
        if turn_trig.get(turn):
            e["trig"] = turn_trig[turn]
        e.update(d)
        e["via"] = "tur"
        ev.append(e)
    for (idx, ts, u, turn, mdl, incl) in tcs:
        k = ukey(u)
        if tur_keys.get((turn, k), 0) > 0:
            tur_keys[(turn, k)] -= 1
            tur_keys_any[k] -= 1
            st["tc_matched_tur"] += 1
            continue
        if tur_keys_any.get(k, 0) > 0:   # turn id unknown on one side
            tur_keys_any[k] -= 1
            st["tc_matched_tur_loose"] += 1
            continue
        d, flags = usage_fields(u, incl)
        for f in flags:
            anomalies["usage:" + f] += 1
        e = {"k": "usage", "src": SRC, "sid": sid, "ts": ts, "model": mdl, "sub": sub,
             "proj": proj, "rid": "tc:" + sha12(f"{sid}|{ts}|{k}")}
        if psid:
            e["psid"] = psid
        tm = turn_model.get(turn)
        if tm and tm[1]:
            e["effort"] = tm[1]
        if cur_tier:
            e["tier"] = cur_tier
        e.update(d)
        e["via"] = "tc"
        ev.append(e)
        st["tc_unmatched"] += 1
    st["tur"] += len(turs)
    st["tc"] += len(tcs)

    if not have_items:
        ev.extend(fb_acts)
        ev.extend(fb_edits)
        st["files_fallback_activity"] += 1
    else:
        # compaction markers are not item_completed in some versions; keep them
        ev.extend(a for a in fb_acts if a.get("what") == "compact"
                  and not enums["item_type"].get("ContextCompaction"))
    if own is None:
        anomalies["no_session_meta"] += 1
    sess = {"k": "session", "src": SRC, "sid": sid, "start": first_ts, "end": last_ts,
            "proj": proj, "ver": meta.get("cli_version"), "entry": entry, "file": tilde(path),
            "sub": sub}
    if psid:
        sess["psid"] = psid
    if meta.get("originator"):
        sess["orig"] = meta.get("originator")
    if tsrc:
        sess["tsrc"] = tsrc
    if len(ids) > 1:
        sess["segment"] = ids[-1]
    if meta.get("history_base") is not None:
        sess["rebased"] = True
    if anomalies.get("foreign_session_meta"):
        sess["forked"] = True
    ev.append(sess)
    for e in ev:
        for k in [k for k, v in e.items() if v is None]:
            del e[k]
    return {"path": path, "sid": sid, "events": ev, "stats": dict(st),
            "anomalies": dict(anomalies), "enums": {k: dict(v) for k, v in enums.items()},
            "lines": n_lines}


def handle_item(ev, it_type, it, ts, sid, sub, proj, entry, trigger):
    base = {"src": SRC, "sid": sid, "ts": ts, "sub": sub, "proj": proj}
    if it_type == "UserMessage":
        chars = sum(len(c.get("text") or "") for c in (it.get("content") or [])
                    if isinstance(c, dict))
        a = dict(base, k="act", who="human", what="prompt", chars=chars)
        if sub or entry == "exec" or trigger not in HUMAN_TRIGGERS:
            a["auto"] = True
        if trigger:
            a["trig"] = trigger
        ev.append(mark_injected(a, next((c["text"] for c in (it.get("content") or []) if isinstance(c, dict) and c.get("text")), "")))
    elif it_type == "AgentMessage":
        chars = sum(len(c.get("text") or "") for c in (it.get("content") or [])
                    if isinstance(c, dict))
        ev.append(dict(base, k="act", who="agent", what="msg", chars=chars))
    elif it_type == "CommandExecution":
        ev.append(dict(base, k="act", who="agent", what="tool_call", tool="exec_command"))
    elif it_type == "FileChange":
        ev.append(dict(base, k="act", who="agent", what="tool_call", tool="apply_patch"))
        ch = it.get("changes") or {}
        items = ch.items() if isinstance(ch, dict) else \
            ((c.get("path"), c) for c in ch if isinstance(c, dict))
        for pth, c in items:
            if not isinstance(c, dict) or not pth:
                continue
            kind = c.get("type") if isinstance(c.get("type"), str) else \
                ((c.get("kind") or {}).get("type") if isinstance(c.get("kind"), dict) else c.get("kind"))
            a, r, new = change_counts(kind, c.get("unified_diff") or c.get("diff"),
                                      c.get("content"))
            ev.append({"k": "edit", "src": SRC, "sid": sid, "ts": ts, "tool": "apply_patch",
                       "ext": ext_of(c.get("move_path") or pth), "added": a, "removed": r,
                       "ph": sha12(pth), "new": bool(new), "sub": sub})
    elif it_type == "McpToolCall":
        ev.append(dict(base, k="act", who="agent", what="tool_call",
                       tool="mcp:%s/%s" % (it.get("server"), it.get("tool")), err=True if it.get("status") == "failed" else None))
    elif it_type == "Extension":
        ev.append(dict(base, k="act", who="agent", what="tool_call",
                       tool="ext:%s" % (it.get("kind") or (it.get("action") or {}).get("type"))))
    elif it_type == "CollabAgentToolCall":
        ev.append(dict(base, k="act", who="agent", what="tool_call",
                       tool="collab:%s" % it.get("tool")))
    elif it_type == "SubAgentActivity":
        ev.append(dict(base, k="act", who="agent", what="tool_call",
                       tool="subagent:%s" % it.get("kind")))
    elif it_type == "ImageView":
        ev.append(dict(base, k="act", who="agent", what="tool_call", tool="view_image"))
    elif it_type == "ContextCompaction":
        ev.append(dict(base, k="act", who="agent", what="compact", auto=True))
    elif it_type in ("Reasoning", None):
        pass
    else:
        ev.append(dict(base, k="act", who="agent", what="tool_call", tool=str(it_type)))


# ------------------------------------------------------------- discovery
def find_rollouts(dirs):
    seen = {}
    visited = set()
    for d in dirs:
        if not os.path.isdir(d):
            continue
        for dp, dn, fn in os.walk(d):
            for f in fn:
                if ROLL_RX.match(f):
                    p = os.path.realpath(os.path.join(dp, f))
                    if p in visited:
                        continue
                    visited.add(p)
                    stem = re.sub(r"\.(zst|gz)$", "", f)
                    try:
                        s = os.stat(p)
                    except OSError:
                        continue
                    seen.setdefault(stem, []).append((s.st_mtime, s.st_size, p))
    chosen, dupes = [], []
    for stem, lst in seen.items():
        # same rollout in several roots (live/archived/backup, compressed or not):
        # keep the most recently modified copy (rollouts are append-only), log others
        lst.sort(reverse=True)
        chosen.append(lst[0][2])
        dupes.extend(x[2] for x in lst[1:])
    return chosen, dupes


def roots_from_args(codex_home, extra):
    dirs = [os.path.join(codex_home, "sessions"), os.path.join(codex_home, "archived_sessions")]
    for r in extra or []:
        r = os.path.expanduser(r)
        if os.path.isdir(os.path.join(r, "sessions")) or os.path.isdir(os.path.join(r, "archived_sessions")):
            dirs += [os.path.join(r, "sessions"), os.path.join(r, "archived_sessions")]
        dirs.append(r)  # rollout files are recognised by name, so the whole root can be searched
    return dirs


# ------------------------------------------------------------- sqlite helpers
def ro_connect(path):
    """Strictly read-only open.  mode=ro fails on a WAL database whose -shm file
    does not exist (app closed); then fall back to immutable=1, which is safe only
    when there is no pending -wal content.  Never opens read-write (that would
    create sidecar files in the user's codex home)."""
    try:
        c = sqlite3.connect(db_uri(path), uri=True, timeout=30)
        c.execute("select 1 from sqlite_master limit 1").fetchall()
        return c
    except sqlite3.OperationalError:
        wal = path + "-wal"
        if os.path.exists(wal) and os.path.getsize(wal) > 0:
            raise
        c = sqlite3.connect(db_uri(path, "&immutable=1"), uri=True, timeout=30)
        c.execute("select 1 from sqlite_master limit 1").fetchall()
        return c


def load_threads(codex_home):
    """Return {thread_id: row-dict} from the newest state_*.sqlite (metadata only)."""
    if not os.path.isdir(codex_home):
        return None, None
    cands = sorted((f for f in os.listdir(codex_home) if re.match(r"state_\d+\.sqlite$", f)),
                   key=lambda f: int(re.findall(r"\d+", f)[0]))
    if not cands:
        return None, None
    path = os.path.join(codex_home, cands[-1])
    c = ro_connect(path)
    cols = [r[1] for r in c.execute("pragma table_info(threads)")]
    want = [x for x in ("id", "rollout_path", "created_at", "updated_at", "created_at_ms",
                        "updated_at_ms", "source", "model_provider", "cwd", "tokens_used",
                        "archived", "cli_version", "model", "reasoning_effort", "thread_source",
                        "agent_role", "originator") if x in cols]   # never text columns
    rows = {}
    for r in c.execute("select %s from threads" % ",".join(want)):
        d = dict(zip(want, r))
        rows[d["id"]] = d
    edges = {}
    try:
        for p, ch, s in c.execute("select parent_thread_id, child_thread_id, status from thread_spawn_edges"):
            edges[ch] = p
    except sqlite3.Error:
        pass
    c.close()
    return rows, {"path": tilde(path), "edges": edges, "columns": want}


def history_db_backfill(codex_home, thread_rows, tids, out_events, stats):
    """Activity (turns, tool calls, edits, prompts) for threads whose rollout is gone,
    from thread_history_*.sqlite projections.  Flags every event agg=true."""
    cands = [f for f in os.listdir(codex_home) if re.match(r"thread_history_\d+\.sqlite$", f)]
    if not cands:
        return
    c = ro_connect(os.path.join(codex_home, sorted(cands)[-1]))
    tool_of = {"commandExecution": "exec_command", "fileChange": "apply_patch",
               "imageView": "view_image", "webSearch": "ext:web_search",
               "dynamicToolCall": "dynamic_tool", "imageGeneration": "image_generation",
               "functionCallOutput": None, "reasoning": None, "agentMessage": None,
               "userMessage": None, "contextCompaction": None, "sleep": "sleep", "plan": "plan"}
    for tid in tids:
        row = thread_rows.get(tid) or {}
        src, skind, sparent = classify_source(_maybe_json(row.get("source")))
        sub = src == "subagent" or row.get("thread_source") in ("subagent", "guardian_review")
        proj = row.get("cwd")
        entry = entry_of(src, row.get("originator"))
        n = 0
        for turn_id, s_at, c_at, dur, status in c.execute(
                "select turn_id, started_at, completed_at, duration_ms, status from thread_turns where thread_id=?", (tid,)):
            if s_at:
                a = {"k": "act", "src": SRC, "sid": tid, "ts": iso_s(s_at), "who": "agent",
                     "what": "turn_start", "sub": sub, "proj": proj, "agg": True}
                if sub or entry == "exec":
                    a["auto"] = True
                out_events.append(a); n += 1
            if c_at:
                a = {"k": "act", "src": SRC, "sid": tid, "ts": iso_s(c_at), "who": "agent",
                     "what": "turn_end", "sub": sub, "proj": proj, "agg": True}
                if dur:
                    a["ms"] = dur
                if status == "interrupted":
                    a["aborted"] = True
                if status == "failed":
                    a["failed"] = True
                out_events.append(a); n += 1
        q = ("select item_type, created_at_ms, "
             "case when item_type='mcpToolCall' then json_extract(item_json,'$.server')||'/'||json_extract(item_json,'$.tool') end, "
             "case when item_type='userMessage' then "
             "(select sum(length(json_extract(value,'$.text'))) from json_each(item_json,'$.content')) "
             "when item_type='agentMessage' then length(json_extract(item_json,'$.text')) end, "
             "case when item_type='fileChange' then item_json end, "
             "case when item_type='userMessage' then (select substr(json_extract(value,'$.text'),1,80) "
             "from json_each(item_json,'$.content') where json_extract(value,'$.text')<>'' limit 1) end, "
             "case item_type when 'subAgentActivity' then json_extract(item_json,'$.kind') when 'collabAgentToolCall' then json_extract(item_json,'$.tool') end "
             "from thread_items where thread_id=?")
        for it, cms, mcp, chars, fjson, head, kind in c.execute(q, (tid,)):
            ts = iso_ms(cms) if cms else None
            base = {"src": SRC, "sid": tid, "ts": ts, "sub": sub, "proj": proj, "agg": True}
            if it == "userMessage":
                a = dict(base, k="act", who="human", what="prompt", chars=chars or 0)
                if sub or entry == "exec":
                    a["auto"] = True
                out_events.append(mark_injected(a, head))
            elif it == "agentMessage":
                out_events.append(dict(base, k="act", who="agent", what="msg", chars=chars or 0))
            elif it == "contextCompaction":
                out_events.append(dict(base, k="act", who="agent", what="compact", auto=True))
            elif it == "mcpToolCall":
                out_events.append(dict(base, k="act", who="agent", what="tool_call", tool="mcp:" + str(mcp)))
            elif it in ("subAgentActivity", "collabAgentToolCall"):   # named as in the logs: subagent:interacted, collab:wait
                name = "subagent" if it == "subAgentActivity" else "collab"
                out_events.append(dict(base, k="act", who="agent", what="tool_call", tool=f"{name}:{kind}" if kind else name))
            elif tool_of.get(it, it):
                out_events.append(dict(base, k="act", who="agent", what="tool_call", tool=tool_of.get(it, it)))
            if it == "fileChange" and fjson:
                try:
                    for ch in json.loads(fjson).get("changes") or []:
                        pth = ch.get("path")
                        kind = (ch.get("kind") or {}).get("type") if isinstance(ch.get("kind"), dict) else ch.get("kind")
                        a, r, new = change_counts(kind, ch.get("diff"), None)
                        out_events.append({"k": "edit", "src": SRC, "sid": tid, "ts": ts,
                                           "tool": "apply_patch", "ext": ext_of(pth), "added": a,
                                           "removed": r, "ph": sha12(pth or ""), "new": bool(new),
                                           "sub": sub, "agg": True})
                except Exception:
                    stats["history_db_bad_filechange"] += 1
            n += 1
        if n:
            stats["history_db_threads"] += 1
            stats["history_db_events"] += n
    c.close()


def _maybe_json(s):
    if isinstance(s, str) and s.startswith("{"):
        try:
            return json.loads(s)
        except Exception:
            return s
    return s


# ------------------------------------------------------------- main
def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--out", required=True)
    ap.add_argument("--root", action="append", default=[])
    ap.add_argument("--codex-home", default=os.environ.get("CODEX_HOME") or os.path.join(HOME, ".codex"))
    ap.add_argument("--workers", type=int, default=4)
    ap.add_argument("--no-db", action="store_true", help="skip state_*.sqlite aggregates")
    ap.add_argument("--no-history-db", action="store_true", help="skip thread_history backfill")
    ap.add_argument("--limit", type=int, default=0, help="debug: only first N files")
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)
    home = os.path.expanduser(args.codex_home)
    t0 = time.time()
    dirs = roots_from_args(home, args.root)
    files, dup_files = find_rollouts(dirs)
    # big files first for better load balance
    files.sort(key=lambda p: -os.path.getsize(p))
    if args.limit:
        files = files[:args.limit]
    meta = {"src": SRC, "generated_at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
            "codex_home": tilde(home), "roots": [tilde(d) for d in dirs],
            "files_found": len(files), "duplicate_rollout_copies_skipped": len(dup_files),
            "token_semantics": {
                "token_count.last_token_usage": "per-request delta",
                "token_count.total_token_usage": "cumulative per thread; may be rebased (history_base) -> not used",
                "token_usage_record.usage": "per-response delta with response_id (preferred; includes compaction calls)",
                "input_tokens": "includes cached_input_tokens (in = input - cached - cache_write)",
                "output_tokens": "includes reasoning_output_tokens",
                "cache_write_input_tokens": "mapped to cw5m (TTL unknown)",
                "state_db.tokens_used": "= final cumulative total_tokens (input incl. cached + output) of the thread"}}
    stats = collections.Counter()
    anomalies = collections.Counter()
    enums = collections.defaultdict(collections.Counter)
    seen_rid = set()
    sids_with_file = set()
    first = last = None
    counts = collections.Counter()
    out_path = os.path.join(args.out, "codex.events.jsonl.gz")
    tmp_path = out_path + ".tmp"
    gz = gzip.open(tmp_path, "wt", encoding="utf-8", compresslevel=6)

    def emit(e):
        nonlocal first, last
        counts[e["k"] + (":agg" if e.get("agg") else "")] += 1
        t = e.get("ts") or e.get("start")
        if t and not e.get("agg"):
            first = t if first is None or t < first else first
            last = t if last is None or t > last else last
        gz.write(json.dumps(e, separators=(",", ":"), ensure_ascii=False) + "\n")

    done = 0
    with ProcessPoolExecutor(max_workers=max(1, min(4, args.workers))) as ex:
        for res in ex.map(parse_file, files, chunksize=1):
            done += 1
            sids_with_file.add(res["sid"])
            for k, v in res["stats"].items():
                stats[k] += v
            for k, v in res["anomalies"].items():
                anomalies[k] += v
            for k, d in res["enums"].items():
                for kk, v in d.items():
                    enums[k][kk] += v
            if res["anomalies"].get("foreign_session_meta"):
                stats["files_with_forked_parent_history"] += 1
            for e in res["events"]:
                if e["k"] == "usage":
                    if e["rid"] in seen_rid:
                        stats["usage_dup_dropped"] += 1
                        continue
                    seen_rid.add(e["rid"])
                emit(e)
            if done % 500 == 0:
                print("  %d/%d files  %.0fs" % (done, len(files), time.time() - t0), file=sys.stderr)

    # ---- state DB aggregates for threads without any rollout file
    dbinfo = None
    if not args.no_db:
        try:
            rows, dbinfo = load_threads(home)
        except (sqlite3.Error, OSError) as e:
            rows, dbinfo = None, {"error": str(e)}
        if rows:
            missing = [t for t in rows if t not in sids_with_file]
            agg_tok = 0
            for tid in missing:
                r = rows[tid]
                src, skind, sparent = classify_source(_maybe_json(r.get("source")))
                par = sparent or (dbinfo["edges"].get(tid) if dbinfo else None)
                sub = src == "subagent" or r.get("thread_source") in ("subagent", "guardian_review")
                c_s = (r.get("created_at_ms") / 1000) if r.get("created_at_ms") else r.get("created_at")
                u_s = (r.get("updated_at_ms") / 1000) if r.get("updated_at_ms") else r.get("updated_at")
                s = {"k": "session", "src": SRC, "sid": tid, "start": iso_s(c_s) if c_s else None,
                     "end": iso_s(u_s) if u_s else None, "proj": r.get("cwd"),
                     "ver": r.get("cli_version"), "entry": entry_of(src, r.get("originator")),
                     "file": tilde(r.get("rollout_path")), "sub": sub, "agg": True,
                     "file_missing": True}
                if par and par != tid:
                    s["psid"] = par
                if thread_source(r.get("thread_source"), skind):
                    s["tsrc"] = thread_source(r.get("thread_source"), skind)
                emit({k: v for k, v in s.items() if v is not None})
                tok = int(r.get("tokens_used") or 0)
                if tok:
                    agg_tok += tok
                    u = {"k": "usage", "src": SRC, "sid": tid, "ts": iso_s(c_s) if c_s else None,
                         "ts_end": iso_s(u_s) if u_s else None, "model": r.get("model"),
                         "effort": r.get("reasoning_effort"), "sub": sub, "proj": r.get("cwd"),
                         "rid": "agg:" + tid, "agg": True, "tot": tok,
                         "missing": "in/out/cr split unknown: tot = input(incl. cached)+output"}
                    if par and par != tid:
                        u["psid"] = par
                    emit({k: v for k, v in u.items() if v is not None})
            stats["db_threads"] = len(rows)
            stats["db_threads_without_rollout"] = len(missing)
            stats["db_agg_tokens_emitted"] = agg_tok
            # cross-check numbers for threads that do have files
            meta["db_tokens_used_total"] = sum(int(r.get("tokens_used") or 0) for r in rows.values())
            if not args.no_history_db:
                try:
                    history_db_backfill(home, rows, missing, _Emitter(emit), stats)
                except (sqlite3.Error, OSError):
                    anomalies["history_db_error"] += 1
    # ---- history.jsonl prompt timestamps (separate src; text ignored)
    hp = os.path.join(home, "history.jsonl")
    if os.path.exists(hp):
        n = 0
        with open(hp, "rb") as fh:
            for line in fh:
                try:
                    o = json.loads(line)
                except Exception:
                    continue
                t = o.get("ts") if isinstance(o, dict) else None
                if not isinstance(t, (int, float)):
                    continue
                txt = o.get("text")
                emit({"k": "act", "src": "codex-history", "sid": o.get("session_id"),
                      "ts": iso_s(t), "who": "human", "what": "prompt",
                      "chars": len(txt) if isinstance(txt, str) else 0})
                n += 1
        stats["history_jsonl_prompts"] = n
    gz.close()
    os.replace(tmp_path, out_path)
    meta.update({"counts": dict(counts), "stats": dict(stats), "anomalies": dict(anomalies),
                 "enums": {k: dict(v.most_common(60)) for k, v in enums.items()},
                 "coverage": {"first_ts": first, "last_ts": last},
                 "state_db": {k: v for k, v in (dbinfo or {}).items() if k != "edges"},
                 "dedup": {"usage_rid_dupes_dropped": stats.get("usage_dup_dropped", 0),
                           "token_count_repeats_skipped": stats.get("token_count_repeat", 0),
                           "token_count_matched_to_token_usage_record": stats.get("tc_matched_tur", 0) + stats.get("tc_matched_tur_loose", 0),
                           "inherited_parent_history_lines_skipped": stats.get("inherited_lines", 0),
                           "duplicate_file_copies_skipped": len(dup_files)},
                 "elapsed_s": round(time.time() - t0, 1)})
    with open(os.path.join(args.out, "codex.meta.json"), "w") as fh:
        json.dump(meta, fh, indent=1, sort_keys=True)
    print("wrote %s (%s) in %.0fs" % (out_path, dict(counts), time.time() - t0), file=sys.stderr)


class _Emitter(list):
    """list-like adapter so history_db_backfill can append straight to the output."""
    def __init__(self, fn):
        super().__init__()
        self.fn = fn

    def append(self, e):
        self.fn({k: v for k, v in e.items() if v is not None})


if __name__ == "__main__":
    main()
