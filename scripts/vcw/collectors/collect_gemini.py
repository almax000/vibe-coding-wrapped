#!/usr/bin/env python3
"""Collector for Google Gemini CLI chat recordings.  STATUS: UNTESTED against real data (none on the dev machine).

Default root: $GEMINI_CLI_HOME/.gemini or ~/.gemini  -> scans <root>/tmp/*/chats/session-*.json(l) and <root>/tmp/*/logs.json
Expected shapes (Gemini CLI ChatRecordingService):
  session-*.json : {"sessionId","projectHash","startTime","lastUpdated","messages":[{"id","timestamp","type":"user|gemini|info|error",
                    "content", "toolCalls":[{"name",...}], "tokens":{"input","output","cached","thoughts","tool","total"}, "model"}]}
  session-*.jsonl: one message object per line (same keys) and/or a header line with sessionId/startTime.
  logs.json      : [{"sessionId","messageId","timestamp","type":"user","message"}]  (user prompts only; used only when no chat file).
Token semantics (Gemini API usageMetadata): tokens.input = promptTokenCount INCLUDING cached -> in = input - cached (+ tool prompt
tokens); tokens.output = candidatesTokenCount EXCLUDING thoughts -> out = output + thoughts. Cost not recorded by the CLI.
Note: Google Antigravity also uses ~/.gemini (subdir antigravity/) - that is NOT Gemini CLI data and is ignored here.
"""
import argparse, collections, datetime, glob, json, os

from vcw.roots import atomic_open, find_dirs, unique

SRC = "gemini"


def iso(v):
    if v is None:
        return None
    try:
        if isinstance(v, (int, float)):
            v = v / 1000.0 if v > 1e12 else v
            return datetime.datetime.fromtimestamp(v, datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"
        d = datetime.datetime.fromisoformat(str(v).replace("Z", "+00:00"))
        if d.tzinfo is None:
            d = d.replace(tzinfo=datetime.timezone.utc)
        return d.astimezone(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"
    except Exception:
        return None


def clen(c):
    if isinstance(c, str):
        return len(c)
    if isinstance(c, list):
        return sum(len(p.get("text", "")) for p in c if isinstance(p, dict) and isinstance(p.get("text"), str))
    return None


def folder_of(place):
    """Which project a folder below tmp/ is for. Older versions keep only its fingerprint."""
    try:
        with open(os.path.join(place, ".project_root"), encoding="utf-8") as fh:
            return fh.read().strip() or None
    except (OSError, ValueError):
        return None


def load(path):
    if path.endswith(".jsonl"):
        hdr, msgs = {}, []
        for line in open(path, errors="replace"):
            try:
                o = json.loads(line)
            except Exception:
                continue
            if isinstance(o, dict) and "type" in o and ("timestamp" in o or "tokens" in o):
                msgs.append(o)
            elif isinstance(o, dict):
                hdr.update({k: v for k, v in o.items() if k != "messages"})
                msgs += o.get("messages") or []
        hdr["messages"] = msgs
        return hdr
    return json.load(open(path, errors="replace"))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--root", action="append", default=[])
    a = ap.parse_args()
    home = os.environ.get("GEMINI_CLI_HOME")
    roots = unique([os.path.join(home, ".gemini") if home else os.path.expanduser("~/.gemini")]
                   + find_dirs(a.root, {".gemini"}, lambda r: glob.glob(os.path.join(glob.escape(r), "tmp", "*", "chats"))))
    os.makedirs(a.out, exist_ok=True)
    meta = collections.Counter(); seen = set(); seen_sid = set(); first = last = None; projects_with_chats = set()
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
            for f in sorted(glob.glob(os.path.join(glob.escape(root), "tmp", "*", "chats", "session-*.json*"))):
                try:
                    d = load(f)
                except Exception:
                    meta["unreadable"] += 1; continue
                sid = d.get("sessionId") or os.path.basename(f)
                projects_with_chats.add(os.path.dirname(os.path.dirname(f)))
                if sid in seen_sid:
                    meta["session_seen_twice"] += 1  # checkpoints/resumes may re-save a session; messages dedup by id
                seen_sid.add(sid)
                proj = folder_of(os.path.dirname(os.path.dirname(f))) or d.get("projectHash")
                s0 = s1 = None
                for m in d.get("messages") or []:
                    if not isinstance(m, dict):
                        continue
                    ts = iso(m.get("timestamp"))
                    if ts:
                        s0 = ts if s0 is None or ts < s0 else s0; s1 = ts if s1 is None or ts > s1 else s1
                    mid = "%s:%s" % (sid, m.get("id"))
                    if m.get("id") is not None and mid in seen:
                        meta["dup_message"] += 1; continue
                    seen.add(mid)
                    typ = m.get("type")
                    if typ == "user":
                        emit({"k": "act", "src": SRC, "sid": sid, "ts": ts, "who": "human", "what": "prompt", "chars": clen(m.get("content")), "proj": proj})
                    elif typ in ("gemini", "model", "assistant"):
                        tk = m.get("tokens") if isinstance(m.get("tokens"), dict) else None
                        if tk:
                            inp = int(tk.get("input") or 0); cached = int(tk.get("cached") or 0)
                            emit({"k": "usage", "src": SRC, "sid": sid, "ts": ts, "model": m.get("model"), "in": max(inp - cached, 0) + int(tk.get("tool") or 0),
                                  "out": int(tk.get("output") or 0) + int(tk.get("thoughts") or 0), "cr": cached, "reason": tk.get("thoughts") or None,
                                  "rid": mid, "ctx": inp, "proj": proj})
                        emit({"k": "act", "src": SRC, "sid": sid, "ts": ts, "who": "agent", "what": "msg", "chars": clen(m.get("content")), "proj": proj})
                        for tc in m.get("toolCalls") or []:
                            if isinstance(tc, dict):
                                emit({"k": "act", "src": SRC, "sid": sid, "ts": iso(tc.get("timestamp")) or ts, "who": "agent", "what": "tool_call", "tool": tc.get("name"), "proj": proj})
                emit({"k": "session", "src": SRC, "sid": sid, "start": iso(d.get("startTime")) or s0, "end": iso(d.get("lastUpdated")) or s1, "proj": proj, "entry": "cli", "file": f})
            for f in glob.glob(os.path.join(glob.escape(root), "tmp", "*", "logs.json")):
                if os.path.dirname(f) in projects_with_chats:
                    continue
                try:
                    arr = json.load(open(f, errors="replace"))
                except Exception:
                    continue
                for e in arr if isinstance(arr, list) else []:
                    if isinstance(e, dict) and e.get("type") == "user":
                        emit({"k": "act", "src": SRC, "sid": e.get("sessionId"), "ts": iso(e.get("timestamp")), "who": "human", "what": "prompt",
                              "chars": len(e["message"]) if isinstance(e.get("message"), str) else None, "from": "logs.json"})
    m2 = {"src": SRC, "status": "untested", "roots": roots, "events": dict(meta), "coverage": {"first": first, "last": last},
          "semantics": {"in": "tokens.input - tokens.cached + tokens.tool", "out": "tokens.output + tokens.thoughts", "cost": "not recorded",
                        "dedup": "sessionId:messageId"}}
    with open(os.path.join(a.out, SRC + ".meta.json"), "w") as fh:
        json.dump(m2, fh, indent=1)
    print(json.dumps({"events": dict(meta), "coverage": m2["coverage"]}))


if __name__ == "__main__":
    main()
