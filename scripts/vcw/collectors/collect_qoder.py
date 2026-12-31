#!/usr/bin/env python3
"""Collector for Qoder CLI local AI-code attribution data.

Default root: ~/.qoder-cli  (and ~/.qoder if present)
Qoder CLI keeps NO token/usage log locally. What it keeps is `ai-stats/`:
  projects/<repo-hash>/*.jsonl  one record per AI-touched file: filePath, gitRoot?, lineDetails[{type: added|deleted,
                               lines[...], sessionId, brand, product, scenario}], aiModifiedContent (NEVER read here).
  verified-<commit>.json       per-commit attribution computed by Qoder: totalAdded/DeletedLines, totalAIAdded/DeletedLines,
                               brandBreakdown, isMergeCommit, patchId.
Emits `edit` events (counts only; ts = record file mtime because records carry no timestamp -> ts_approx=true)
and puts commit-level attribution (dedup by patchId, merge commits dropped) into meta.
Also emits `session` events from a Qoder desktop main.sqlite (chat_sessions) when found under --root.
"""
import argparse, collections, datetime, glob, hashlib, json, os, sqlite3

from vcw.roots import atomic_open, db_uri, ext_of, find_dirs, unique

SRC = "qoder"


def iso(v):
    try:
        v = float(v)
        if v > 1e12:
            v /= 1000.0
        return datetime.datetime.fromtimestamp(v, datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"
    except Exception:
        return None


def ph(p):
    return hashlib.sha1(p.encode("utf-8", "replace")).hexdigest()[:12] if p else None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--root", action="append", default=[])
    a = ap.parse_args()
    roots = unique([p for p in (os.path.expanduser("~/.qoder-cli"), os.path.expanduser("~/.qoder")) if os.path.isdir(p)]
                   + find_dirs(a.root, {".qoder-cli", ".qoder"}, lambda r: os.path.isdir(os.path.join(r, "ai-stats"))))
    os.makedirs(a.out, exist_ok=True)
    meta = collections.Counter(); commits = {}; brands = collections.Counter(); first = last = None; read = set()
    with atomic_open(os.path.join(a.out, SRC + ".events.jsonl.gz")) as out:
        def emit(ev):
            nonlocal first, last
            ev = {k: v for k, v in ev.items() if v is not None}
            out.write(json.dumps(ev, ensure_ascii=False, separators=(",", ":")) + "\n")
            meta["ev_" + ev["k"]] += 1
            t = ev.get("ts")
            if t and ev["k"] in ("edit", "act"):
                first = t if first is None or t < first else first
                last = t if last is None or t > last else last
        for root in roots:
            for f in glob.glob(os.path.join(glob.escape(root), "ai-stats", "projects", "*", "*.jsonl")):
                key = tuple(f.split(os.sep)[-2:])
                if key in read:  # the same file in a backup
                    continue
                try:
                    ts = iso(os.path.getmtime(f)); fh = open(f, errors="replace")
                except OSError:
                    meta["unreadable"] += 1; continue
                read.add(key)
                with fh:
                    for line in fh:
                        try:
                            o = json.loads(line)
                        except Exception:
                            meta["bad_line"] += 1; continue
                        if not isinstance(o, dict):
                            continue
                        path = o.get("filePath")
                        per = collections.defaultdict(lambda: [0, 0])
                        for d in o.get("lineDetails") or []:
                            if not isinstance(d, dict):
                                continue
                            n = len(d.get("lines") or [])
                            key = (d.get("sessionId"), d.get("product"), d.get("brand"))
                            per[key][0 if d.get("type") == "added" else 1] += n
                            brands["%s/%s/%s" % (d.get("brand"), d.get("product"), d.get("scenario"))] += n
                        for (sid, prod, brand), (ad, rm) in per.items():
                            emit({"k": "edit", "src": SRC, "sid": sid, "ts": ts, "ts_approx": True, "tool": "%s-%s" % (brand, prod),
                                  "ext": ext_of(path), "added": ad, "removed": rm, "ph": ph(path)})
            for f in glob.glob(os.path.join(glob.escape(root), "ai-stats", "verified-*.json")):
                try:
                    d = json.load(open(f))
                except Exception:
                    continue
                meta["verified_files"] += 1
                if d.get("isMergeCommit"):
                    meta["merge_commits_dropped"] += 1; continue
                key = d.get("patchId") or d.get("commitId") or f
                if key in commits:
                    meta["dup_patchId_dropped"] += 1; continue
                commits[key] = {k: d.get(k) or 0 for k in ("totalAddedLines", "totalDeletedLines", "totalAIAddedLines", "totalAIDeletedLines")}
                commits[key]["mtime"] = iso(os.path.getmtime(f))
            for db in glob.glob(os.path.join(glob.escape(root), "**", "main.sqlite"), recursive=True):
                try:
                    c = sqlite3.connect(db_uri(db, "&immutable=1"), uri=True)
                    for sid, cwd, model, t0 in c.execute("select session_id, cwd, model, created_at from chat_sessions"):
                        emit({"k": "session", "src": SRC, "sid": sid, "start": iso(t0), "proj": cwd, "entry": "desktop", "file": db, "model": model})
                except sqlite3.Error:
                    meta["sqlite_unreadable"] += 1
    tot = collections.Counter()
    for v in commits.values():
        tot.update({k: v[k] for k in v if k != "mtime"})
    mt = sorted(v["mtime"] for v in commits.values() if v.get("mtime"))
    m2 = {"src": SRC, "roots": roots, "events": dict(meta), "coverage": {"first": first, "last": last},
          "line_brand_breakdown": dict(brands),
          "commit_attribution_by_qoder": {"commits": len(commits), **dict(tot), "verified_file_mtime_range": [mt[0], mt[-1]] if mt else None},
          "semantics": {"usage": "not recorded locally by Qoder CLI", "edit.ts": "file mtime (approximate)",
                        "extension_fields": ["ts_approx", "model"]}}
    with open(os.path.join(a.out, SRC + ".meta.json"), "w") as fh:
        json.dump(m2, fh, indent=1, default=str)
    print(json.dumps({"events": dict(meta), "coverage": m2["coverage"], "commits": m2["commit_attribution_by_qoder"]}))


if __name__ == "__main__":
    main()
