#!/usr/bin/env python3
"""Turn vendor aggregate statistics into dated `usage` events (flag agg:true).

Claude Code keeps `stats-cache.json` after it deletes old transcripts.  It has
exact per-model totals (input / output / cache read / cache write) and, per
day, input+output per model.  We spread each model's totals over days in
proportion to that day's input+output for the model.  Totals stay exact; only
the day-level split of cache tokens is an approximation.

Writes <out>/claude-code-official.events.jsonl.gz and a sidecar
<out>/claude-code-official.backfill.json = {"family", "cutoff"}: the analyzer
ignores raw (non-aggregate) usage of that family up to the cutoff day, so the
overlap is never counted twice.
"""
from __future__ import annotations

import argparse
import json
import os
from datetime import datetime

from .roots import atomic_open
from .timecalc import machine_tz, named_tz


def run(official_path, out_dir, tz=None):
    tz = named_tz(tz or machine_tz())
    o = json.load(open(official_path, encoding="utf-8"))
    totals = o.get("model_usage_total") or {}
    daily = o.get("daily") or []
    weight = {}
    for d in daily:
        for m, v in (d.get("tokens_in_plus_out_by_model") or {}).items():
            weight[m] = weight.get(m, 0) + (v or 0)
    os.makedirs(out_dir, exist_ok=True)
    n = 0
    fp = os.path.join(out_dir, "claude-code-official.events.jsonl.gz")
    with atomic_open(fp) as f:
        for d in daily:
            day = d["date"]
            noon = datetime.fromisoformat(day + "T12:00:00").replace(tzinfo=tz).isoformat()  # stays on this day in --tz
            for m, v in (d.get("tokens_in_plus_out_by_model") or {}).items():
                t = totals.get(m)
                if not t or not weight.get(m) or not v:
                    continue
                w = v / weight[m]
                ev = {"k": "usage", "src": "claude-code", "sid": f"official-{day}", "ts": noon,
                      "model": m, "agg": True, "rid": f"official:{day}:{m}",
                      "in": round((t.get("in") or 0) * w), "out": round((t.get("out") or 0) * w),
                      "cr": round((t.get("cr") or 0) * w), "cw5m": round((t.get("cw") or 0) * w), "cw1h": 0, "ctx": 0}
                f.write(json.dumps(ev) + "\n"); n += 1
            f.write(json.dumps({"k": "aggday", "src": "claude-code", "day": day, "messages": d.get("messages", 0),
                                "sessions": d.get("sessions", 0), "tool_calls": d.get("tool_calls", 0)}) + "\n")
    side = {"family": "claude-code", "cutoff": o.get("last_computed_date"), "first": o.get("first_session_ts"),
            "total_sessions": o.get("total_sessions"), "total_messages": o.get("total_messages"),
            "longest_session": o.get("longest_session"), "hour_counts_local": o.get("hour_counts_local"),
            "note": "cache-write TTL is not recorded in the aggregate; priced at the 5-minute rate (the cheaper one)"}
    with atomic_open(os.path.join(out_dir, "claude-code-official.backfill.json"), gz=False) as f:
        json.dump(side, f, indent=1)
    return n


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--official", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--tz")
    a = ap.parse_args()
    print(run(a.official, a.out, a.tz), "events")
