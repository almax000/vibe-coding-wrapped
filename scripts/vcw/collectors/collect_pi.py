#!/usr/bin/env python3
"""Collector for Pi coding agent (pi-mono / @earendil-works) session logs.

Default root: $PI_CODING_AGENT_DIR/sessions or ~/.pi/agent/sessions; every --root is added to it.
Format: one JSONL per session. Line 1 is usually {"type":"session","id","cwd","version","timestamp","parentSession"?}.
Entries: type=message (message.role in user|assistant|toolResult|system|custom), custom_message, custom,
model_change, thinking_level_change, session_info, context_edit, compaction, usage(kind=cache_warm).

Token semantics (verified on real data: totalTokens == input+output+cacheRead+cacheWrite on every record):
  usage.input   = UNCACHED input       usage.output = output incl. reasoning (reasoning <= output always)
  usage.cacheRead, usage.cacheWrite (total writes), usage.cacheWrite1h (subset of cacheWrite, anthropic only)
  usage.cost.total = cost computed by Pi itself from its model price table (USD).
Per-request deltas, not cumulative.

Dedup: assistant usage keyed by message.responseId (fallback sid:entryId). toolResult messages of the
`subagent`/`bg_wait` tools also carry a `usage` dict = rolled-up child usage; those are SKIPPED because the
child runs are logged as their own session files (header.parentSession). Totals are reported in meta.

Output: <out>/pi.events.jsonl.gz + <out>/pi.meta.json. stdlib only. Never stores message content.
"""
import argparse, collections, datetime, difflib, glob, hashlib, json, os

from vcw.roots import SKIP, atomic_open, ext_of, unique

SRC = "pi"


def iso(ts):
    """Accept ms/s epoch numbers or ISO strings; return ISO-8601 UTC with Z."""
    if ts is None:
        return None
    try:
        if isinstance(ts, (int, float)):
            if ts > 1e12:
                ts = ts / 1000.0
            return datetime.datetime.fromtimestamp(ts, datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"
        s = str(ts)
        if s.endswith("Z"):
            return s
        d = datetime.datetime.fromisoformat(s)
        if d.tzinfo is None:
            d = d.replace(tzinfo=datetime.timezone.utc)
        return d.astimezone(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"
    except Exception:
        return None


def ph(path):
    return hashlib.sha1(path.encode("utf-8", "replace")).hexdigest()[:12] if path else None


def line_delta(old, new):
    a = (old or "").splitlines()
    b = (new or "").splitlines()
    added = removed = 0
    for tag, i1, i2, j1, j2 in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
        if tag in ("replace", "delete"):
            removed += i2 - i1
        if tag in ("replace", "insert"):
            added += j2 - j1
    return added, removed


def text_len(content):
    if isinstance(content, str):
        return len(content)
    n = 0
    if isinstance(content, list):
        for c in content:
            if isinstance(c, dict) and isinstance(c.get("text"), str):
                n += len(c["text"])
    return n


def default_roots():
    base = os.environ.get("PI_CODING_AGENT_DIR") or os.path.expanduser("~/.pi/agent")
    return [os.path.join(base, "sessions")]


def is_pi_session(path):
    """An extra root can hold any tool's .jsonl files; only Pi starts one with this header."""
    try:
        with open(path, errors="replace") as fh:
            for line in fh:
                if line.strip():
                    o = json.loads(line)
                    return isinstance(o, dict) and o.get("type") == "session" and "id" in o and "cwd" in o
    except (OSError, ValueError):
        pass
    return False


def extra_files(root):
    if os.path.isfile(root):
        return [root] if is_pi_session(root) else []
    out = []
    for dp, dns, fns in os.walk(root):
        dns[:] = [d for d in dns if d not in SKIP]
        out += [os.path.join(dp, f) for f in fns if f.endswith(".jsonl")]
    return [f for f in out if is_pi_session(f)]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--root", action="append", default=[])
    a = ap.parse_args()
    roots = default_roots()
    os.makedirs(a.out, exist_ok=True)
    files = []
    for r in roots:
        files += glob.glob(os.path.join(glob.escape(r), "**", "*.jsonl"), recursive=True)
    for r in a.root:
        files += extra_files(os.path.abspath(os.path.expanduser(r)))
    roots += a.root
    # a backup repeats live sessions under the same file name: keep the longest copy
    # (sub-agent files can share a generic name, so the parent folder is part of the key)
    copies = {}
    for f in unique(files):
        key = tuple(f.split(os.sep)[-2:])
        if key not in copies or os.path.getsize(f) > os.path.getsize(copies[key]):
            copies[key] = f
    files = sorted(os.path.realpath(f) for f in copies.values())

    meta = collections.Counter()
    anomalies = collections.Counter()
    fmt_versions = collections.Counter()
    skipped_rollup = collections.Counter()
    seen_rid = set()
    seen_sid = set()
    first_ts = last_ts = None
    # pass 1: headers so child sessions can be linked to parent ids
    hdr_by_path = {}
    for f in files:
        try:
            with open(f, errors="replace") as fh:
                for line in fh:
                    line = line.strip()
                    if not line:
                        continue
                    try:
                        o = json.loads(line)
                    except Exception:
                        break
                    if o.get("type") == "session":
                        hdr_by_path[f] = o
                    elif "runId" in o and "recordType" in o:
                        # pi-subagents child transcript mirror (no session header)
                        hdr_by_path[f] = {"_child_mirror": True, "cwd": o.get("cwd"), "id": "run:" + str(o.get("runId")) + ":" + str(o.get("childIndex", ""))}
                    break
        except OSError:
            anomalies["unreadable_file"] += 1

    out_path = os.path.join(a.out, SRC + ".events.jsonl.gz")
    with atomic_open(out_path) as out:
        def emit(ev):
            nonlocal first_ts, last_ts
            ev = {k: v for k, v in ev.items() if v is not None}
            out.write(json.dumps(ev, ensure_ascii=False, separators=(",", ":")) + "\n")
            meta["ev_" + ev["k"]] += 1
            t = ev.get("ts") or ev.get("start")
            if t and ev["k"] in ("usage", "act"):
                first_ts = t if first_ts is None or t < first_ts else first_ts
                last_ts = t if last_ts is None or t > last_ts else last_ts

        for f in files:
            hdr = hdr_by_path.get(f) or {}
            sid = hdr.get("id") or os.path.splitext(os.path.basename(f))[0]
            if sid in seen_sid:
                anomalies["duplicate_session_id_file"] += 1
                sid = sid + "#" + ph(f)
            seen_sid.add(sid)
            if hdr.get("version") is not None:
                fmt_versions[str(hdr.get("version"))] += 1
            elif not hdr.get("_child_mirror"):
                anomalies["file_without_session_header"] += 1
            proj = hdr.get("cwd")
            psid = None
            ps = hdr.get("parentSession")
            if ps:
                p = os.path.realpath(ps) if isinstance(ps, str) and "/" in ps else None
                psid = (hdr_by_path.get(p) or {}).get("id") if p else ps
                if psid is None:
                    psid = os.path.splitext(os.path.basename(ps))[0].split("_")[-1]
            sub = bool(ps) or bool(hdr.get("_child_mirror"))
            if hdr.get("_child_mirror"):
                # pi-subagents mirror of a child run already logged elsewhere: skip to avoid double-counting
                anomalies["subagent_child_mirror_files_skipped"] += 1
                continue
            s_start = s_end = copied = None
            nlines = 0
            try:
                fh = open(f, errors="replace")
            except OSError:
                continue
            with fh:
                for line in fh:
                    line = line.strip()
                    if not line:
                        continue
                    nlines += 1
                    try:
                        o = json.loads(line)
                    except Exception:
                        anomalies["bad_json_line"] += 1
                        continue
                    if not isinstance(o, dict):
                        continue
                    typ = o.get("type")
                    m = o.get("message") if isinstance(o.get("message"), dict) else None
                    ts = iso((m or {}).get("timestamp")) or iso(o.get("timestamp"))
                    if ts:
                        copied = copied or (ps and ts < (iso(hdr.get("timestamp")) or ts)) or None   # older than the session: the person went on from an earlier point of another one
                        s_start = ts if s_start is None or ts < s_start else s_start
                        s_end = ts if s_end is None or ts > s_end else s_end
                    if typ == "usage" and isinstance(o.get("usage"), dict):
                        u = o["usage"]
                        rid = "%s:%s" % (sid, o.get("id"))
                        if rid in seen_rid:
                            meta["dup_usage"] += 1
                            continue
                        seen_rid.add(rid)
                        cw = int(u.get("cacheWrite") or 0); cw1 = int(u.get("cacheWrite1h") or 0)
                        emit({"k": "usage", "src": SRC, "sid": sid, "psid": psid, "ts": iso(o.get("timestamp")),
                              "model": o.get("model"), "prov": o.get("provider"), "in": int(u.get("input") or 0),
                              "out": int(u.get("output") or 0), "cr": int(u.get("cacheRead") or 0),
                              "cw5m": max(cw - cw1, 0), "cw1h": cw1 or None, "sub": sub, "proj": proj, "rid": rid,
                              "cost": (u.get("cost") or {}).get("total"), "note": o.get("kind")})
                        continue
                    if typ == "compaction":
                        emit({"k": "act", "src": SRC, "sid": sid, "ts": ts, "who": "agent", "what": "compact", "sub": sub, "proj": proj})
                        continue
                    if typ == "custom_message":
                        emit({"k": "act", "src": SRC, "sid": sid, "ts": ts, "who": "tool", "what": "prompt", "auto": True,
                              "tool": o.get("customType"), "sub": sub, "proj": proj, "chars": text_len(o.get("content"))})
                        continue
                    if m is None:
                        continue
                    role = m.get("role")
                    if role == "assistant":
                        u = m.get("usage") if isinstance(m.get("usage"), dict) else None
                        if u:
                            rid = m.get("responseId") or "%s:%s" % (sid, o.get("id"))
                            if rid in seen_rid:
                                meta["dup_usage"] += 1
                            else:
                                seen_rid.add(rid)
                                inp = int(u.get("input") or 0); cr = int(u.get("cacheRead") or 0)
                                cw = int(u.get("cacheWrite") or 0); cw1 = int(u.get("cacheWrite1h") or 0)
                                if cw1 > cw:
                                    anomalies["cacheWrite1h_gt_cacheWrite"] += 1
                                    cw = cw1
                                tot = u.get("totalTokens")
                                if tot is not None and tot != inp + int(u.get("output") or 0) + cr + cw:
                                    anomalies["total_identity_mismatch"] += 1
                                emit({"k": "usage", "src": SRC, "sid": sid, "psid": psid, "ts": ts, "model": m.get("model"),
                                      "prov": m.get("provider"), "in": inp, "out": int(u.get("output") or 0), "cr": cr,
                                      "cw5m": cw - cw1, "cw1h": cw1 or None, "reason": u.get("reasoning") or None,
                                      "sub": sub, "proj": proj, "rid": rid, "ctx": inp + cr + cw,
                                      "cost": (u.get("cost") or {}).get("total"), "api": m.get("api"),
                                      "stop": m.get("stopReason")})
                        emit({"k": "act", "src": SRC, "sid": sid, "ts": ts, "who": "agent", "what": "msg", "sub": sub,
                              "proj": proj, "chars": text_len(m.get("content"))})
                        for c in m.get("content") or []:
                            if not isinstance(c, dict) or c.get("type") != "toolCall":
                                continue
                            name = c.get("name")
                            emit({"k": "act", "src": SRC, "sid": sid, "ts": ts, "who": "agent", "what": "tool_call",
                                  "tool": name, "sub": sub, "proj": proj})
                            args = c.get("arguments") if isinstance(c.get("arguments"), dict) else {}
                            path = args.get("path") or args.get("file_path") or args.get("filePath")
                            if name == "edit":
                                edits = args.get("edits")
                                pairs = []
                                if isinstance(edits, list):
                                    pairs = [(e.get("oldText"), e.get("newText")) for e in edits if isinstance(e, dict)]
                                elif "oldText" in args or "newText" in args:
                                    pairs = [(args.get("oldText"), args.get("newText"))]
                                ad = rm = 0
                                for old, new in pairs:
                                    x, y = line_delta(old if isinstance(old, str) else "", new if isinstance(new, str) else "")
                                    ad += x; rm += y
                                if pairs:
                                    emit({"k": "edit", "src": SRC, "sid": sid, "ts": ts, "tool": name, "ext": ext_of(path),
                                          "added": ad, "removed": rm, "ph": ph(path), "sub": sub})
                            elif name == "write" and isinstance(args.get("content"), str):
                                emit({"k": "edit", "src": SRC, "sid": sid, "ts": ts, "tool": name, "ext": ext_of(path),
                                      "added": len(args["content"].splitlines()), "removed": 0, "ph": ph(path), "sub": sub,
                                      "note": "write: overwrite vs create unknown; removed lines unknown"})
                    elif role == "user":
                        emit({"k": "act", "src": SRC, "sid": sid, "ts": ts, "who": "human", "what": "prompt",
                              "auto": True if sub else None, "sub": sub, "proj": proj, "chars": text_len(m.get("content"))})
                    elif role == "toolResult":
                        if isinstance(m.get("usage"), dict):
                            u = m["usage"]
                            skipped_rollup["records"] += 1
                            skipped_rollup["in"] += int(u.get("input") or 0)
                            skipped_rollup["out"] += int(u.get("output") or 0)
                            skipped_rollup["cr"] += int(u.get("cacheRead") or 0)
                            skipped_rollup["cost_x1e6"] += int(round(((u.get("cost") or {}).get("total") or 0) * 1e6))
                        emit({"k": "act", "src": SRC, "sid": sid, "ts": ts, "who": "tool", "what": "tool_result", "auto": True,
                              "tool": m.get("toolName"), "sub": sub, "proj": proj, "chars": text_len(m.get("content"))})
                    elif role in ("system", "custom"):
                        emit({"k": "act", "src": SRC, "sid": sid, "ts": ts, "who": "tool", "what": "prompt", "auto": True,
                              "sub": sub, "proj": proj, "chars": text_len(m.get("content"))})
            emit({"k": "session", "src": SRC, "sid": sid, "psid": psid, "start": s_start or iso(hdr.get("timestamp")),
                  "end": s_end, "proj": proj, "ver": "format-v%s" % hdr.get("version") if hdr.get("version") is not None else None,
                  "entry": "cli", "sub": sub, "copied": copied, "file": f, "lines": nlines})
    m2 = {
        "src": SRC, "roots": roots, "files": len(files), "events": dict(meta), "format_versions_seen": dict(fmt_versions),
        "anomalies": dict(anomalies), "coverage": {"first": first_ts, "last": last_ts},
        "dedup": {"key": "message.responseId (fallback sid:entryId)", "duplicates_dropped": meta.get("dup_usage", 0)},
        "skipped_subagent_rollup_usage_in_toolResults": dict(skipped_rollup),
        "semantics": {"in": "uncached input (usage.input)", "out": "usage.output, already includes reasoning",
                      "counters": "per-request deltas", "cost": "usage.cost.total computed by Pi from its price table (USD)",
                      "cw5m": "cacheWrite - cacheWrite1h", "extension_fields": ["prov", "cost", "api", "stop", "note", "lines"]},
    }
    with open(os.path.join(a.out, SRC + ".meta.json"), "w") as fh:
        json.dump(m2, fh, indent=1, default=str)
    print(json.dumps({"files": len(files), "events": dict(meta), "coverage": m2["coverage"]}))


if __name__ == "__main__":
    main()
