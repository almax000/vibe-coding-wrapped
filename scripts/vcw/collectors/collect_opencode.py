#!/usr/bin/env python3
"""Collector for OpenCode (sst/opencode).

Default root: $XDG_DATA_HOME/opencode or ~/.local/share/opencode
Sources (all optional, unioned):
  * opencode.db (SQLite, >=1.x): tables session, message, part (legacy layout) and, in some 1.18-1.19 builds,
    a dual-written v2 layout session_v2 / session_message. Rows are unioned by message id, legacy preferred.
  * storage/ (pre-SQLite JSON layout): storage/session/info/*.json, storage/message/<sid>/*.json,
    storage/part/<mid>/*.json (read if present; same object shapes as the DB `data` column).
Token semantics (verified: for every row with reasoning>0, tokens.total == input+output+reasoning+cache.read+cache.write):
  tokens.input = UNCACHED input (OpenCode subtracts cached tokens), tokens.output EXCLUDES reasoning,
  so out = output + reasoning. cache.write TTL unknown -> cw5m. message.cost = cost computed by OpenCode (USD).
Per-request (per assistant message / step) deltas.
Never reads text content beyond len().
"""
import argparse, collections, datetime, difflib, glob, hashlib, json, os, sqlite3

from vcw.roots import atomic_open, db_uri, ext_of, find_dirs, unique

SRC = "opencode"


def iso(ms):
    if ms is None:
        return None
    try:
        v = float(ms)
        if v > 1e12:
            v /= 1000.0
        return datetime.datetime.fromtimestamp(v, datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"
    except Exception:
        return None


def ph(p):
    return hashlib.sha1(p.encode("utf-8", "replace")).hexdigest()[:12] if p else None


def line_delta(old, new):
    a = (old or "").splitlines(); b = (new or "").splitlines(); ad = rm = 0
    for tag, i1, i2, j1, j2 in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
        if tag in ("replace", "delete"):
            rm += i2 - i1
        if tag in ("replace", "insert"):
            ad += j2 - j1
    return ad, rm


def open_ro(path):
    for uri in (db_uri(path), db_uri(path, "&immutable=1")):
        try:
            c = sqlite3.connect(uri, uri=True)
            c.execute("select count(*) from sqlite_master").fetchone()
            return c
        except sqlite3.Error:
            continue
    return None


def tables(c):
    return {r[0] for r in c.execute("select name from sqlite_master where type='table'")}


def cols(c, t):
    return [r[1] for r in c.execute('pragma table_info("%s")' % t)]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--root", action="append", default=[])
    a = ap.parse_args()
    base = os.environ.get("XDG_DATA_HOME") or os.path.expanduser("~/.local/share")
    roots = unique([os.path.join(base, "opencode")]
                   + find_dirs(a.root, {"opencode"}, lambda r: glob.glob(os.path.join(glob.escape(r), "opencode*.db"))))
    os.makedirs(a.out, exist_ok=True)
    meta = collections.Counter(); anomalies = collections.Counter(); versions = collections.Counter()
    sessions = {}   # sid -> dict(parent, dir, ver, start, end, file)
    messages = {}   # mid -> (sid, data-dict, origin)
    parts = collections.defaultdict(list)  # mid -> [part dicts]
    crosscheck = {}
    for root in roots:
        dbs = [root] if root.endswith(".db") else sorted(glob.glob(os.path.join(glob.escape(root), "opencode*.db")))
        for db in dbs:
            c = open_ro(db)
            if not c:
                anomalies["db_unopenable"] += 1
                continue
            T = tables(c)
            for st in ("session", "session_v2"):
                if st not in T:
                    continue
                cl = cols(c, st)
                want = [x for x in ("id", "parent_id", "directory", "version", "time_created", "time_updated") if x in cl]
                for row in c.execute('select %s from "%s"' % (",".join(want), st)):
                    d = dict(zip(want, row))
                    if d["id"] in sessions:
                        meta["session_dup_%s" % st] += 1
                        continue
                    sessions[d["id"]] = {"parent": d.get("parent_id"), "dir": d.get("directory"), "ver": d.get("version"),
                                         "start": d.get("time_created"), "end": d.get("time_updated"), "file": db, "table": st}
                agg_cols = [x for x in ("cost", "tokens_input", "tokens_output", "tokens_reasoning", "tokens_cache_read", "tokens_cache_write") if x in cl]
                if agg_cols:
                    r = c.execute('select %s from "%s"' % (",".join("sum(%s)" % x for x in agg_cols), st)).fetchone()
                    crosscheck["%s:%s" % (os.path.basename(db), st)] = dict(zip(agg_cols, r))
            if "message" in T:
                for mid, sid, data in c.execute("select id, session_id, data from message"):
                    try:
                        d = json.loads(data)
                    except Exception:
                        anomalies["bad_message_json"] += 1; continue
                    if mid in messages:
                        meta["msg_dup_across_roots"] += 1; continue
                    messages[mid] = (sid, d, "message")
                    meta["legacy_messages"] += 1
            if "session_message" in T:
                ov = 0
                for mid, sid, typ, data in c.execute("select id, session_id, type, data from session_message"):
                    if mid in messages:
                        ov += 1; continue
                    try:
                        d = json.loads(data)
                    except Exception:
                        anomalies["bad_v2_json"] += 1; continue
                    if typ not in ("user", "assistant"):
                        meta["v2_nonchat_rows_" + str(typ)] += 1
                        continue
                    d["role"] = typ
                    messages[mid] = (sid, d, "session_message")
                    meta["v2_only_messages"] += 1
                meta["v2_rows_overlapping_legacy_ids"] += ov
            if "part" in T:
                for pid, mid, data in c.execute("select id, message_id, data from part"):
                    try:
                        parts[mid].append(json.loads(data))
                    except Exception:
                        anomalies["bad_part_json"] += 1
            c.close()
        # legacy JSON storage
        st_root = os.path.join(root, "storage") if os.path.isdir(os.path.join(root, "storage")) else None
        if st_root:
            for f in glob.glob(os.path.join(glob.escape(st_root), "session", "**", "*.json"), recursive=True):
                try:
                    d = json.load(open(f))
                except Exception:
                    continue
                sid = d.get("id")
                if not sid or sid in sessions:
                    continue
                t = d.get("time") or {}
                sessions[sid] = {"parent": d.get("parentID"), "dir": d.get("directory"), "ver": d.get("version"),
                                 "start": t.get("created"), "end": t.get("updated"), "file": f, "table": "storage"}
            for f in glob.glob(os.path.join(glob.escape(st_root), "message", "*", "*.json")):
                try:
                    d = json.load(open(f))
                except Exception:
                    continue
                mid = d.get("id")
                if not mid or mid in messages:
                    meta["storage_msg_dup"] += 1; continue
                messages[mid] = (d.get("sessionID"), d, "storage"); meta["storage_messages"] += 1
            for f in glob.glob(os.path.join(glob.escape(st_root), "part", "*", "*.json")):
                try:
                    d = json.load(open(f))
                except Exception:
                    continue
                if d.get("messageID") and not any(p.get("id") == d.get("id") for p in parts[d["messageID"]]):
                    parts[d["messageID"]].append(d)

    first = last = None
    sums = collections.Counter()
    out_path = os.path.join(a.out, SRC + ".events.jsonl.gz")
    with atomic_open(out_path) as out:
        def emit(ev):
            nonlocal first, last
            ev = {k: v for k, v in ev.items() if v is not None}
            out.write(json.dumps(ev, ensure_ascii=False, separators=(",", ":")) + "\n")
            meta["ev_" + ev["k"]] += 1
            t = ev.get("ts")
            if t and ev["k"] in ("usage", "act"):
                first = t if first is None or t < first else first
                last = t if last is None or t > last else last

        for mid, (sid, d, origin) in messages.items():
            s = sessions.get(sid) or {}
            if not s:
                anomalies["message_without_session_row"] += 1
            sub = bool(s.get("parent"))
            psid = s.get("parent")
            proj = ((d.get("path") or {}).get("cwd")) or s.get("dir")
            tm = d.get("time") or {}
            ts = iso(tm.get("created"))
            role = d.get("role")
            if role == "assistant":
                tok = d.get("tokens") if isinstance(d.get("tokens"), dict) else None
                model = d.get("modelID") or (d.get("model") or {}).get("id") or (d.get("model") or {}).get("modelID")
                prov = d.get("providerID") or (d.get("model") or {}).get("providerID")
                if tok:
                    cache = tok.get("cache") or {}
                    i = int(tok.get("input") or 0); o = int(tok.get("output") or 0); r = int(tok.get("reasoning") or 0)
                    cr = int(cache.get("read") or 0); cw = int(cache.get("write") or 0)
                    tot = tok.get("total")
                    if tot is not None and r and tot not in (i + o + r + cr + cw,):
                        anomalies["reasoning_total_identity_mismatch"] += 1
                    cost = d.get("cost")
                    emit({"k": "usage", "src": SRC, "sid": sid, "psid": psid, "ts": ts, "model": model, "prov": prov,
                          "in": i, "out": o + r, "cr": cr, "cw5m": cw, "reason": r or None, "sub": sub, "proj": proj,
                          "rid": mid, "ctx": i + cr + cw, "cost": cost, "agent": d.get("agent") or d.get("mode"),
                          "origin": origin})
                    sums["cost"] += cost or 0; sums["in"] += i; sums["out"] += o; sums["reason"] += r; sums["cr"] += cr; sums["cw"] += cw
                emit({"k": "act", "src": SRC, "sid": sid, "ts": ts, "who": "agent", "what": "msg", "sub": sub, "proj": proj})
                if d.get("agent") == "compaction" or d.get("mode") == "compaction" or d.get("summary") is True:
                    emit({"k": "act", "src": SRC, "sid": sid, "ts": ts, "who": "agent", "what": "compact", "sub": sub, "proj": proj})
                plist = parts.get(mid) or []
                if not plist and isinstance(d.get("content"), list):  # v2 layout keeps parts inline
                    plist = [dict(p, tool=p.get("name")) if p.get("type") == "tool" else p for p in d["content"]]
                nsf = 0
                for p in plist:
                    pt = p.get("type")
                    if pt == "step-finish":
                        nsf += 1
                    if pt != "tool":
                        continue
                    tool = p.get("tool") or p.get("name")
                    state = p.get("state") or {}
                    pts = iso((state.get("time") or {}).get("start")) or iso((p.get("time") or {}).get("created")) or ts
                    emit({"k": "act", "src": SRC, "sid": sid, "ts": pts, "who": "agent", "what": "tool_call", "tool": tool, "sub": sub, "proj": proj})
                    emit({"k": "act", "src": SRC, "sid": sid, "ts": iso((state.get("time") or {}).get("end")) or pts, "who": "tool",
                          "what": "tool_result", "tool": tool, "auto": True, "sub": sub, "proj": proj})
                    inp = state.get("input") if isinstance(state.get("input"), dict) else {}
                    path = inp.get("filePath") or inp.get("path") or inp.get("file_path")
                    if tool == "edit" and ("oldString" in inp or "newString" in inp):
                        ad, rm = line_delta(inp.get("oldString") if isinstance(inp.get("oldString"), str) else "",
                                            inp.get("newString") if isinstance(inp.get("newString"), str) else "")
                        emit({"k": "edit", "src": SRC, "sid": sid, "ts": pts, "tool": tool, "ext": ext_of(path), "added": ad, "removed": rm, "ph": ph(path), "sub": sub})
                    elif tool == "multiedit" and isinstance(inp.get("edits"), list):
                        ad = rm = 0
                        for e in inp["edits"]:
                            if isinstance(e, dict):
                                x, y = line_delta(e.get("oldString") or "", e.get("newString") or ""); ad += x; rm += y
                        emit({"k": "edit", "src": SRC, "sid": sid, "ts": pts, "tool": tool, "ext": ext_of(path), "added": ad, "removed": rm, "ph": ph(path), "sub": sub})
                    elif tool == "write" and isinstance(inp.get("content"), str):
                        md = state.get("metadata") if isinstance(state.get("metadata"), dict) else {}
                        new = (md.get("exists") is False) if "exists" in md else None
                        emit({"k": "edit", "src": SRC, "sid": sid, "ts": pts, "tool": tool, "ext": ext_of(path),
                              "added": len(inp["content"].splitlines()), "removed": 0 if new else None, "ph": ph(path), "new": new, "sub": sub})
                if nsf > 1:
                    anomalies["messages_with_multiple_step_finish"] += 1
            elif role == "user":
                plist = parts.get(mid) or []
                chars = 0; synthetic = False
                for p in plist:
                    if p.get("type") == "text" and isinstance(p.get("text"), str):
                        chars += len(p["text"]); synthetic = synthetic or bool(p.get("synthetic"))
                if not plist and isinstance(d.get("text"), str):
                    chars = len(d["text"])
                emit({"k": "act", "src": SRC, "sid": sid, "ts": ts, "who": "human", "what": "prompt", "chars": chars,
                      "auto": True if (sub or synthetic) else None, "sub": sub, "proj": proj})
            versions[str(s.get("ver"))] += 1
        for sid, s in sessions.items():
            emit({"k": "session", "src": SRC, "sid": sid, "psid": s.get("parent"), "start": iso(s.get("start")), "end": iso(s.get("end")),
                  "proj": s.get("dir"), "ver": s.get("ver"), "entry": "cli", "sub": bool(s.get("parent")), "file": s.get("file"), "table": s.get("table")})
    m2 = {"src": SRC, "roots": roots, "events": dict(meta), "anomalies": dict(anomalies), "client_versions_by_message": dict(versions),
          "coverage": {"first": first, "last": last},
          "dedup": {"key": "message id; legacy `message` preferred over v2 `session_message` (dual-written mirror)",
                    "v2_rows_overlapping_legacy_ids": meta.get("v2_rows_overlapping_legacy_ids", 0)},
          "emitted_sums": {k: (round(v, 6) if isinstance(v, float) else v) for k, v in sums.items()},
          "tool_aggregate_crosscheck": crosscheck,
          "semantics": {"in": "tokens.input (uncached)", "out": "tokens.output + tokens.reasoning (OpenCode stores reasoning separately)",
                        "cw5m": "cache.write, TTL unknown", "cost": "message.cost computed by OpenCode (USD); 0 for free/subscription models",
                        "counters": "per assistant message deltas", "extension_fields": ["prov", "cost", "agent", "origin", "table"]}}
    with open(os.path.join(a.out, SRC + ".meta.json"), "w") as fh:
        json.dump(m2, fh, indent=1, default=str)
    print(json.dumps({"events": dict(meta), "coverage": m2["coverage"]}))


if __name__ == "__main__":
    main()
