#!/usr/bin/env python3
"""Collector for Hermes Agent (Nous Research) local state.

Default root: $HERMES_HOME or ~/.hermes  (reads <root>/state.db read-only; WAL is honoured via mode=ro)
Tables used:
  sessions             one row per conversation: source (local|tui|oneshot|weixin|telegram|...), model, started_at,
                       ended_at, cwd, git_repo_root, message/tool/api call counts, token + cost aggregates.
  session_model_usage  per (session, model, task) AGGREGATE: api_call_count, input/output/cache_read/cache_write/
                       reasoning tokens, estimated_cost_usd, actual_cost_usd, cost_status, first_seen, last_seen.
                       task '' = main turns; title_generation / background_review / approval / compression = auxiliary.
  messages             role, timestamp, tool_name, length(content)  (content itself is never read)
Hermes keeps NO per-request usage log, so usage events are aggregates: one event per session_model_usage row,
ts = first_seen, ts_end = last_seen, agg = true. A row spanning several months cannot be split exactly; with
--split-by-messages the row is apportioned across months by the session's assistant-message timestamps (est=true).
Token semantics (inferred): input_tokens excludes cache reads (cache_read >> input on DeepSeek rows);
reasoning_tokens reported separately -- whether output includes it is provider-dependent (unknown), so out=output.
"""
import argparse, collections, datetime, json, os, sqlite3

from vcw.roots import atomic_open, db_uri, find_dirs, unique

SRC = "hermes"


def iso(v):
    if v is None:
        return None
    try:
        v = float(v)
        if v > 1e12:
            v /= 1000.0
        return datetime.datetime.fromtimestamp(v, datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"
    except Exception:
        return None


def open_ro(path):
    for uri in (db_uri(path), db_uri(path, "&immutable=1")):
        try:
            c = sqlite3.connect(uri, uri=True)
            c.execute("select count(*) from sqlite_master").fetchone()
            return c
        except sqlite3.Error:
            continue
    return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--root", action="append", default=[])
    ap.add_argument("--split-by-messages", action="store_true")
    a = ap.parse_args()
    roots = unique([os.environ.get("HERMES_HOME") or os.path.expanduser("~/.hermes")]
                   + find_dirs(a.root, {".hermes"}, lambda r: os.path.exists(os.path.join(r, "state.db"))))
    os.makedirs(a.out, exist_ok=True)
    meta = collections.Counter(); anomalies = collections.Counter(); sources = collections.Counter()
    recon = {}; first = last = None; seen_sid = set()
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

        for root in roots:
            db = root if root.endswith(".db") else os.path.join(root, "state.db")
            if not os.path.exists(db):
                anomalies["no_state_db"] += 1; continue
            c = open_ro(db)
            if not c:
                anomalies["db_unopenable"] += 1; continue
            T = {r[0] for r in c.execute("select name from sqlite_master where type='table'")}
            scols = [r[1] for r in c.execute("pragma table_info(sessions)")] if "sessions" in T else []
            want = [x for x in ("id", "source", "created_source", "model", "parent_session_id", "started_at", "ended_at",
                                "last_activity_at", "cwd", "git_repo_root", "message_count", "tool_call_count", "api_call_count",
                                "input_tokens", "output_tokens", "cache_read_tokens", "cache_write_tokens", "reasoning_tokens",
                                "estimated_cost_usd", "actual_cost_usd") if x in scols]
            sess = {}
            for row in c.execute("select %s from sessions" % ",".join(want)) if want else []:
                d = dict(zip(want, row)); sess[d["id"]] = d
            if not sess:  # not a Hermes database
                c.close(); continue
            copies = seen_sid & set(sess)  # a backup of a database already read
            # assistant message timestamps per session (for optional month split) + act events
            msg_ts = collections.defaultdict(list)
            if "messages" in T:
                mcols = [r[1] for r in c.execute("pragma table_info(messages)")]
                tn = "tool_name" if "tool_name" in mcols else "NULL"
                for sid, role, ts, tool, clen in c.execute("select session_id, role, timestamp, %s, length(content) from messages order by timestamp" % tn):
                    if sid in copies:
                        continue
                    s = sess.get(sid) or {}
                    sub = bool(s.get("parent_session_id"))
                    t = iso(ts)
                    if role == "assistant":
                        msg_ts[sid].append(ts)
                        emit({"k": "act", "src": SRC, "sid": sid, "ts": t, "who": "agent", "what": "msg", "chars": clen, "sub": sub, "proj": s.get("cwd")})
                    elif role == "user":
                        emit({"k": "act", "src": SRC, "sid": sid, "ts": t, "who": "human", "what": "prompt", "chars": clen, "sub": sub,
                              "proj": s.get("cwd"), "chan": s.get("source")})
                    elif role == "tool":
                        emit({"k": "act", "src": SRC, "sid": sid, "ts": t, "who": "tool", "what": "tool_result", "tool": tool, "auto": True,
                              "chars": clen, "sub": sub, "proj": s.get("cwd")})
                    else:
                        meta["msg_role_" + str(role)] += 1
            usage_sum = collections.Counter()
            if "session_model_usage" in T:
                ucols = [r[1] for r in c.execute("pragma table_info(session_model_usage)")]
                uw = [x for x in ("session_id", "model", "billing_provider", "billing_mode", "task", "api_call_count", "input_tokens",
                                  "output_tokens", "cache_read_tokens", "cache_write_tokens", "reasoning_tokens", "estimated_cost_usd",
                                  "actual_cost_usd", "cost_status", "cost_source", "first_seen", "last_seen") if x in ucols]
                for row in c.execute("select %s from session_model_usage" % ",".join(uw)):
                    d = dict(zip(uw, row))
                    if d.get("session_id") in copies:
                        continue
                    s = sess.get(d.get("session_id")) or {}
                    i = int(d.get("input_tokens") or 0); o = int(d.get("output_tokens") or 0); cr = int(d.get("cache_read_tokens") or 0)
                    cw = int(d.get("cache_write_tokens") or 0); r = int(d.get("reasoning_tokens") or 0)
                    cost = d.get("actual_cost_usd") or d.get("estimated_cost_usd")
                    for k, v in (("in", i), ("out", o), ("cr", cr), ("cw", cw), ("reason", r), ("calls", int(d.get("api_call_count") or 0))):
                        usage_sum[k] += v
                    usage_sum["cost_e6"] += int(round((cost or 0) * 1e6))
                    base = {"k": "usage", "src": SRC, "sid": d.get("session_id"), "psid": s.get("parent_session_id"), "model": d.get("model"),
                            "prov": d.get("billing_provider") or None, "sub": bool(s.get("parent_session_id")), "proj": s.get("cwd"),
                            "agg": True, "calls": d.get("api_call_count"), "task": d.get("task") or "main",
                            "cost_status": d.get("cost_status"), "chan": s.get("source")}
                    rid = "%s|%s|%s|%s" % (d.get("session_id"), d.get("model"), d.get("task"), d.get("first_seen"))
                    t0, t1 = d.get("first_seen"), d.get("last_seen")
                    months = collections.Counter()
                    if a.split_by_messages and t0 and t1 and iso(t0)[:7] != iso(t1)[:7]:
                        for ts in msg_ts.get(d.get("session_id"), []):
                            if t0 <= ts <= t1:
                                months[iso(ts)[:7]] += 1
                    if len(months) > 1:
                        n = sum(months.values()); acc = collections.Counter()
                        for idx, (mon, cnt) in enumerate(sorted(months.items())):
                            fr = cnt / n; lastpart = idx == len(months) - 1
                            part = {}
                            for k, v in (("in", i), ("out", o), ("cr", cr), ("cw5m", cw), ("reason", r)):
                                part[k] = v - acc[k] if lastpart else int(round(v * fr)); acc[k] += part[k]
                            ev = dict(base, ts=mon + "-01T00:00:00.000Z" if mon != iso(t0)[:7] else iso(t0), ts_end=iso(t1), rid=rid + "#" + mon,
                                      est=True, cost=(cost or 0) * fr if cost is not None else None, **part)
                            emit(ev)
                    else:
                        emit(dict(base, ts=iso(t0), ts_end=iso(t1), rid=rid, **{"in": i, "out": o, "cr": cr, "cw5m": cw, "reason": r or None, "cost": cost}))
            sess_sum = collections.Counter()
            for sid, d in sess.items():
                for k, col in (("in", "input_tokens"), ("out", "output_tokens"), ("cr", "cache_read_tokens"), ("cw", "cache_write_tokens"), ("reason", "reasoning_tokens"), ("calls", "api_call_count")):
                    sess_sum[k] += int(d.get(col) or 0)
                sess_sum["cost_e6"] += int(round((d.get("actual_cost_usd") or d.get("estimated_cost_usd") or 0) * 1e6))
                sources[str(d.get("source"))] += 1
                if d.get("git_repo_root"):
                    meta["sessions_with_git_repo_root"] += 1
                if d.get("cwd"):
                    meta["sessions_with_cwd"] += 1
                if sid in copies:
                    continue
                seen_sid.add(sid)
                emit({"k": "session", "src": SRC, "sid": sid, "psid": d.get("parent_session_id"), "start": iso(d.get("started_at")),
                      "end": iso(d.get("ended_at") or d.get("last_activity_at")), "proj": d.get("cwd"), "entry": d.get("source"),
                      "sub": bool(d.get("parent_session_id")), "file": db, "msgs": d.get("message_count"), "tools": d.get("tool_call_count")})
            recon[db] = {"session_model_usage_sum": dict(usage_sum), "sessions_columns_sum": dict(sess_sum)}
            c.close()
    m2 = {"src": SRC, "roots": roots, "events": dict(meta), "anomalies": dict(anomalies), "session_sources": dict(sources),
          "coverage": {"first": first, "last": last}, "reconciliation": recon,
          "semantics": {"usage_events": "AGGREGATES per (session, model, task) from session_model_usage; agg=true; ts=first_seen, ts_end=last_seen",
                        "in": "input_tokens (inferred uncached)", "out": "output_tokens (reasoning inclusion unknown)",
                        "cost": "actual_cost_usd if set else estimated_cost_usd (Hermes' own estimate; 0 for unknown pricing)",
                        "dedup": "single source table for usage; sessions table aggregates used only for reconciliation",
                        "extension_fields": ["prov", "cost", "agg", "calls", "task", "cost_status", "chan", "ts_end", "est", "msgs", "tools"]}}
    with open(os.path.join(a.out, SRC + ".meta.json"), "w") as fh:
        json.dump(m2, fh, indent=1, default=str)
    print(json.dumps({"events": dict(meta), "coverage": m2["coverage"]}))


if __name__ == "__main__":
    main()
