"""Estimates that sit ON TOP of observed numbers.  Each one is separate, has a
formula, and can be switched off.  Nothing here invents activity for periods
without evidence: every estimate needs a logged signal (a prompt, a partial
usage record, an aggregate token count) to scale from.

1. partial_output  - responses whose final usage line was never written: the
   logged output is a streaming partial.  Imputed = count x mean output of the
   complete sub-agent responses of the same model in the same month.
2. gap_fill        - days where the prompt history proves the tool was used but
   no token record survived (transcripts deleted, no aggregate).  Imputed =
   prompts on that day x (tokens per prompt) of the nearest 30 days of
   the same tool that have both.  Uses both sides when both exist (mean).
3. agent_time_agg  - days known only through vendor aggregates have tokens but
   no event timestamps.  Agent time = aggregate output tokens x the observed
   seconds of agent activity per output token of the same tool.
"""
from __future__ import annotations

from collections import defaultdict
from datetime import date, timedelta

TOK = ("in", "out", "cr", "cw5m", "cw1h")
WINDOW_DAYS = 30


def _d(s):
    return date.fromisoformat(s)


def add_estimates(stats):
    fam_day = defaultdict(dict)
    for key, v in stats.get("family_day", {}).items():
        fam, day = key.split("|")
        fam_day[fam][day] = v
    est = {"partial_output": {
        "extra_out_tokens": sum(v["imputed_extra_out"] for v in stats.get("partial_output", {}).values()),
        "responses": sum(v["partial_responses"] for v in stats.get("partial_output", {}).values()),
    }}
    # ---- gap fill
    gap = {"by_family": {}, "tokens": 0, "days": 0, "prompts": 0, "by_month": defaultdict(lambda: {"tokens": 0, "prompts": 0, "days": 0})}
    for fam, days in fam_day.items():
        covered = sorted(d for d, v in days.items() if sum(v[t] for t in TOK) > 0 and v["prompts"] > 0)
        side = (stats.get("aggregate_sidecars") or {}).get(fam) or {}
        lo, hi = (side.get("first") or "9999")[:10], side.get("cutoff") or "0000"
        # a vendor aggregate already holds the exact total for its window, even on
        # days it does not list: never gap-fill inside it
        gaps = sorted(d for d, v in days.items() if sum(v[t] for t in TOK) == 0 and v["prompts"] > 0 and not (lo <= d <= hi))
        if not covered or not gaps:
            continue
        gapset = set(gaps)
        fam_tot = {"tokens": 0, "days": 0, "prompts": 0, "spans": []}
        span = None
        for g in gaps:
            before = [d for d in covered if d < g]
            after = [d for d in covered if d > g]
            rates = []
            # reference = 30 CALENDAR days starting at the nearest covered day on each
            # side; prompts of every day in that span count, so tokens that an
            # aggregate lumps onto one day are divided by all the prompts they served
            for edge, step in ((before[-1] if before else None, -1), (after[0] if after else None, 1)):
                if not edge or abs((_d(edge) - _d(g)).days) > 120:
                    continue
                # a vendor aggregate books a whole long session on the day it started, so a short
                # window next to it is dominated by a few lumps: use 90 days there
                win = 90 if lo <= edge <= hi else WINDOW_DAYS
                span_days = [(_d(edge) + timedelta(days=step * i)).isoformat() for i in range(win)]
                span_days = [d for d in span_days if d in days and d not in gapset]
                p = sum(days[d]["prompts"] for d in span_days)
                tk = sum(sum(days[d][t] for t in TOK) for d in span_days)
                if p >= 50 and tk > 0:
                    rates.append(tk / p)
            if not rates:
                continue
            tpp = sum(rates) / len(rates)
            n = days[g]["prompts"]
            fam_tot["tokens"] += n * tpp; fam_tot["days"] += 1; fam_tot["prompts"] += n
            m = gap["by_month"][g[:7]]
            m["tokens"] += n * tpp; m["prompts"] += n; m["days"] += 1
            if span and (_d(g) - _d(span[1])).days <= 3:
                span[1] = g; span[2] += n
            else:
                span = [g, g, n]; fam_tot["spans"].append(span)
        if fam_tot["days"]:
            fam_tot["tokens"] = round(fam_tot["tokens"])
            fam_tot["spans"] = [s for s in fam_tot["spans"] if s[2] >= 20][:12]
            gap["by_family"][fam] = fam_tot
            for k in ("tokens", "days", "prompts"):
                gap[k] += fam_tot[k]
    gap["by_month"] = {k: {"tokens": round(v["tokens"]), "prompts": v["prompts"], "days": v["days"]} for k, v in sorted(gap["by_month"].items())}
    est["gap_fill"] = gap
    # ---- agent time for aggregate-only days
    agent = {}
    for prof, tb in stats.get("time", {}).items():
        add = 0.0
        detail = {}
        for fam, days in fam_day.items():
            obs_out = sum(v["out"] - v.get("agg_out", 0) for v in days.values())
            obs_out += sum(v["imputed_extra_out"] for k, v in stats.get("partial_output", {}).items() if k.split("|")[0] == fam)
            agg_out = sum(v.get("agg_out", 0) for v in days.values())  # only tools whose aggregate has no event timestamps at all
            hrs = tb.get("per_source", {}).get(fam, {}).get("agent_hours_sum", 0)
            if fam in (stats.get("aggregate_sidecars") or {}) and obs_out > 1e6 and agg_out > 0 and hrs > 0:
                sec_per_tok = hrs * 3600 / obs_out
                detail[fam] = {"seconds_per_output_token": round(sec_per_tok, 4), "aggregate_output_tokens": agg_out, "hours": round(agg_out * sec_per_tok / 3600, 1)}
                add += agg_out * sec_per_tok / 3600
        agent[prof] = {"extra_agent_hours": round(add, 1), "detail": detail}
    est["agent_time_agg"] = agent
    stats["estimates"] = est
    return stats
