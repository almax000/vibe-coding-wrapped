#!/usr/bin/env python3
"""Collector for ZCode desktop/CLI coding agent.

Default root: ~/.zcode  (reads <root>/cli/db/db.sqlite read-only)
Tables used: session (id, parent_id, directory, version, time_created/updated),
  model_usage (one row per model request attempt: logical_request_id, attempt_index, session_id, query_source
  [main_turn|subagent|session_title|git_commit_message], provider_id, model_id, status, started_at, input_tokens,
  output_tokens, reasoning_tokens, cache_creation_input_tokens, cache_read_input_tokens, provider_total_tokens),
  turn_usage (one row per user turn), tool_usage (one row per tool call).
Token semantics (verified on real data): provider_total_tokens == input_tokens + output_tokens, and
  input_tokens ~= cache_read + uncached, i.e. input_tokens INCLUDES cached input -> in = input - cr - cw.
Fallback if the DB is missing: <root>/cli/rollout/model-io-*.jsonl (raw request/response log; uses
  response.providerMetadata.anthropic.usage.input_tokens which is already uncached). The rollout log is size-capped
  (`modelIOReset` records) so it under-counts; the DB is preferred and the rollout is only reported in meta.
Dedup: model_usage.id (each retry attempt is a separately billed request; failed attempts with no tokens add 0).
"""
import argparse, collections, datetime, glob, json, os, sqlite3

from vcw.roots import atomic_open, db_uri, find_dirs, unique

SRC = "zcode"


def iso(v):
    if v is None:
        return None
    try:
        if isinstance(v, str) and not v.replace(".", "").isdigit():
            d = datetime.datetime.fromisoformat(v.replace("Z", "+00:00"))
            return d.astimezone(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"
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
    a = ap.parse_args()
    roots = unique([os.path.expanduser("~/.zcode")]
                   + find_dirs(a.root, {".zcode"}, lambda r: os.path.exists(os.path.join(r, "cli", "db", "db.sqlite"))))
    os.makedirs(a.out, exist_ok=True)
    meta = collections.Counter(); anomalies = collections.Counter(); first = last = None; rollout = collections.Counter()
    seen = set(); done = set()
    with atomic_open(os.path.join(a.out, SRC + ".events.jsonl.gz")) as out:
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
            db = os.path.join(root, "cli", "db", "db.sqlite")
            c = open_ro(db) if os.path.exists(db) else None
            used_db = False
            if c:
                T = {r[0] for r in c.execute("select name from sqlite_master where type='table'")}
                sess = {}; copies = set(done)  # sessions already read from another copy of the database
                if "session" in T:
                    for sid, par, d, ver, t0, t1 in c.execute("select id, parent_id, directory, version, time_created, time_updated from session"):
                        sess[sid] = (par, d); done.add(sid)
                        if sid in copies:
                            continue
                        emit({"k": "session", "src": SRC, "sid": sid, "psid": par, "start": iso(t0), "end": iso(t1), "proj": d, "ver": ver,
                              "entry": "desktop-cli", "sub": bool(par), "file": db})
                if "model_usage" in T:
                    used_db = True
                    for row in c.execute("select id, session_id, query_source, provider_id, model_id, status, started_at, input_tokens, output_tokens, "
                                         "reasoning_tokens, cache_creation_input_tokens, cache_read_input_tokens, attempt_index, agent from model_usage"):
                        mid, sid, qs, prov, model, st, t0, i, o, r, cw, cr, att, agent = row
                        if mid in seen:
                            meta["dup"] += 1; continue
                        seen.add(mid)
                        i, o, r, cw, cr = [int(x or 0) for x in (i, o, r, cw, cr)]
                        unc = i - cr - cw
                        if unc < 0:
                            anomalies["input_lt_cache"] += 1; unc = i
                        par, d = sess.get(sid, (None, None))
                        sub = bool(par) or qs == "subagent"
                        emit({"k": "usage", "src": SRC, "sid": sid, "psid": par, "ts": iso(t0), "model": model, "prov": prov, "in": unc, "out": o,
                              "cr": cr, "cw5m": cw, "reason": r or None, "sub": sub, "proj": d, "rid": mid, "ctx": i, "qs": qs, "status": st,
                              "attempt": att})
                if "turn_usage" in T:
                    for sid, t0 in c.execute("select session_id, started_at from turn_usage"):
                        if sid in copies:
                            continue
                        par, d = sess.get(sid, (None, None))
                        emit({"k": "act", "src": SRC, "sid": sid, "ts": iso(t0), "who": "human", "what": "turn_start", "sub": bool(par), "proj": d})
                if "tool_usage" in T:
                    for sid, name, t0 in c.execute("select session_id, tool_name, started_at from tool_usage"):
                        if sid in copies:
                            continue
                        par, d = sess.get(sid, (None, None))
                        emit({"k": "act", "src": SRC, "sid": sid, "ts": iso(t0), "who": "agent", "what": "tool_call", "tool": name, "sub": bool(par), "proj": d})
                c.close()
            # rollout log: cross-check only (or fallback)
            for f in glob.glob(os.path.join(glob.escape(root), "cli", "rollout", "model-io-*.jsonl")):
                sid = os.path.basename(f)[len("model-io-"):-len(".jsonl")]
                with open(f, errors="replace") as fh:
                    for line in fh:
                        try:
                            o = json.loads(line)
                        except Exception:
                            continue
                        if o.get("modelIOReset"):
                            rollout["truncation_resets"] += 1
                        resp = o.get("response") or {}
                        au = ((resp.get("providerMetadata") or {}).get("anthropic") or {}).get("usage") or {}
                        if not au:
                            continue
                        rollout["requests"] += 1
                        rollout["in_uncached"] += int(au.get("input_tokens") or 0); rollout["out"] += int(au.get("output_tokens") or 0)
                        rollout["cr"] += int(au.get("cache_read_input_tokens") or 0)
                        if not used_db:
                            rid = resp.get("responseId") or o.get("requestId")
                            if rid in seen:
                                continue
                            seen.add(rid)
                            emit({"k": "usage", "src": SRC, "sid": sid, "ts": iso(o.get("completedAt")), "model": (o.get("model") or {}).get("modelId"),
                                  "prov": (o.get("model") or {}).get("providerId"), "in": int(au.get("input_tokens") or 0), "out": int(au.get("output_tokens") or 0),
                                  "cr": int(au.get("cache_read_input_tokens") or 0), "cw5m": int(au.get("cache_creation_input_tokens") or 0), "rid": rid,
                                  "qs": o.get("querySource")})
    m2 = {"src": SRC, "roots": roots, "events": dict(meta), "anomalies": dict(anomalies), "coverage": {"first": first, "last": last},
          "rollout_log_crosscheck": dict(rollout),
          "semantics": {"in": "model_usage.input_tokens - cache_read - cache_creation (input_tokens includes cache)", "out": "output_tokens (reasoning_tokens always 0 here)",
                        "cw5m": "cache_creation_input_tokens, TTL unknown", "cost": "not recorded by ZCode", "counters": "per request attempt",
                        "extension_fields": ["prov", "qs", "status", "attempt"]}}
    with open(os.path.join(a.out, SRC + ".meta.json"), "w") as fh:
        json.dump(m2, fh, indent=1, default=str)
    print(json.dumps({"events": dict(meta), "coverage": m2["coverage"], "rollout": dict(rollout)}))


if __name__ == "__main__":
    main()
