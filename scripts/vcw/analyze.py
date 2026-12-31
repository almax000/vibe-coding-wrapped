#!/usr/bin/env python3
"""Turn normalized events (*.events.jsonl.gz) into stats.json.

Single streaming pass; memory holds only timestamps and counters.
Usage: python3 -m vcw.analyze --data <dir> --out stats.json
       [--tz Area/City] [--since YYYY-MM-DD] [--until YYYY-MM-DD]
"""
from __future__ import annotations

import argparse
import glob
import gzip
import json
import os
import re
import sys
from array import array
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from zlib import crc32

from . import timecalc as T
from .roots import atomic_open

TOK = ("in", "out", "cr", "cw5m", "cw1h")
ANSWERS = {"send_user_message_async_question"}   # what started the turn was the person's answer to a question the agent asked
REVIEW_THREADS = {"guardian_review"}   # threads that only judge whether another agent's step may go ahead: no work of their own, and one starts for nearly every such step


# what agents do with each other, by the name of the tool: (figure, name without punctuation)
TEAM_TOOLS = (
    ("advice", r"advisor"),                                                     # another model looks over the work so far
    ("handbacks", r"(subagent)?handback"),                                      # a subagent delivers its report
    ("naps", r"sleep"),                                                         # not the ones inside a shell command: those are not visible
    ("alarms", r"schedulewakeup|croncreate"),
    ("questions", r"askuserquestion|requestuserinput|question"),                # the agent stops to ask the person
    ("workflows", r"workflow"),                                                 # one call sends out a scripted group
)
# one agent writing to another that is there already. The whole name: a chat app has a send_message too, and that goes to people
MESSAGES = {"SendMessage", "mcp__ccd_session_mgmt__send_message", "subagent:interacted", "mcp:codex_app/send_message_to_thread"}
HELPERS = {"claude-code", "codex", "opencode", "pi", "zcode"}   # tools where a session with a parent is one an agent sent out; in Hermes it can be the same one, carried on


def team_figure(name):
    """The TEAM_TOOLS figure a tool name counts for, or None."""
    own = re.sub(r"[\W_]", "", re.fullmatch(r"(?:.*(?:__|[/:.]))?(.*)", name, re.S)[1]).lower()
    return next((figure for figure, rx in TEAM_TOOLS if re.fullmatch(rx, own)), None)


def family(src):
    """claude-code-history -> claude-code (history files are prompt-only mirrors)."""
    return src[:-8] if src.endswith("-history") else src


class Acc:
    def __init__(self, tz, since=None, until=None):
        self.tz = tz
        self.since, self.until = since, until
        self.seen = set()
        self.dups = Counter()
        self.prompts = defaultdict(lambda: array("d"))  # src family -> human prompt ts
        self.prompt_seen = set()
        self.prompt_of = {}  # (family, ts) of a counted prompt -> [session or None, put there by a program, answer to an agent's question]
        self.prompt_sids = defaultdict(set)
        self.lanes = defaultdict(lambda: array("d"))  # (src, sid) -> agent event ts
        self.lane_sub = {}
        self.lane_review = set()  # lanes of REVIEW_THREADS: they are nobody at work
        self.compacts = defaultdict(lambda: [0, 0])  # lane -> [boundaries, summaries]: some tools log both for one compaction
        self.lane_proj = {}
        self.parent = {}          # lane -> lane of the session that started it
        self.tool_sub = Counter()    # calls made by subagents
        self.tool_month = Counter()
        self.tool_day = Counter()
        self.tool_ts = defaultdict(lambda: array("d"))  # lane -> times of its tool calls
        self.review_requests = 0
        self.tasks = {}           # lane of a subagent -> when it was sent out
        self.reports = defaultdict(set)   # lane -> when it said it was done, where there is a record for that
        self.ends = defaultdict(lambda: dict.fromkeys(("step", "said", "reply", "form"), float("-inf")))   # lane of a subagent -> last time of each, to tell whether it came to an end
        self.messages = {}        # (family, time, tool) -> lane that sent it: a record that is there twice is one message
        self.unsent = {}          # the same for those that came back as an error
        self.skills = Counter()   # fingerprint of a skill or command -> how often it was called
        self.tok = defaultdict(lambda: Counter())  # (src, model) -> tokens/n
        self.tok_month = defaultdict(lambda: Counter())  # (month, src, model)
        self.tok_day = defaultdict(lambda: Counter())  # day -> tokens
        self.tok_sub = Counter()
        self.sess_tok = defaultdict(lambda: Counter())  # (src, sid)
        self.agg_tokens = Counter()
        self.tools = Counter()
        self.tool_src = defaultdict(Counter)
        self.edits = Counter()
        self.edit_ext = defaultdict(Counter)
        self.edit_month = defaultdict(Counter)
        self.edit_paths = set()
        self.new_files = 0
        self.sessions = {}
        self.counts = Counter()
        self.prompt_chars = 0
        self.first = {}
        self.last = {}
        self.day_prompts = Counter()
        self.real_days = defaultdict(set)   # family -> days with a logged event or prompt (no padding)
        self.shell_days = defaultdict(set)  # CLI name -> days it was started by hand, from shell history
        self.late_days = set()              # days with a prompt between 00:00 and 04:59
        self.max_req = {}
        self.obs_day = defaultdict(lambda: Counter())
        self.cutoff = {}            # family -> day; raw usage up to that day is superseded by an aggregate
        self.superseded = Counter()
        self.pending_tot = []       # aggregate usage with only a total: split later by model ratios
        self.fam_day = defaultdict(lambda: Counter())   # (fam, day) -> tokens/prompts
        self.aggdays = {}
        self.part = defaultdict(lambda: Counter())      # (fam, month, model) -> partial-output bookkeeping
        self.split_by_model = defaultdict(lambda: Counter())  # (fam, model) -> observed in/out/cr/cw of non-agg

    def day(self, ts):
        return datetime.fromtimestamp(ts, self.tz).strftime("%Y-%m-%d")

    def in_range(self, ts):
        if ts is None:
            return False
        d = None
        if self.since or self.until:
            d = self.day(ts)
            if self.since and d < self.since:
                return False
            if self.until and d > self.until:
                return False
        return True

    def follow(self, lane, e, ts):
        """What tells when a subagent reported. All of it, whatever the window: only then is the last thing it did the last."""
        what, name, end = e.get("what"), e.get("tool") or "", self.ends[lane]
        if what == "turn_end":
            self.reports[lane].update([] if e.get("aborted") or e.get("failed") else [ts])
        elif what == "tool_call" and team_figure(name) == "handbacks":
            self.reports[lane].add(ts)
        if e.get("k") == "usage" and not e.get("agg"):
            mark = "reply" if e.get("out") and e.get("stop") not in ("aborted", "error") else "step"
        elif what == "msg":
            mark = "said"
        elif what == "tool_result" and name == "StructuredOutput" and not e.get("err"):
            mark = "form"
        elif what in ("tool_call", "tool_result") or what == "prompt" and e.get("who") != "tool":   # Pi's own notices are no prompts
            mark = "step"
        else:
            return
        end[mark] = max(end[mark], ts)

    def feed(self, e):
        k = e.get("k")
        src = e.get("src", "?")
        fam = family(src)
        if k == "aggday":
            self.aggdays[(fam, e.get("day"))] = {x: e.get(x, 0) for x in ("messages", "sessions", "tool_calls")}
            return
        if k == "session":
            self.sessions[(fam, e.get("sid"))] = {x: e.get(x) for x in ("psid", "proj", "ver", "entry", "start", "end", "wf")}
            if e.get("psid"):
                self.parent[(fam, e.get("sid"))] = (fam, e["psid"])
            self.counts["session_records"] += 1
            if e.get("tsrc") in REVIEW_THREADS:
                self.lane_review.add((fam, e.get("sid")))
            if e.get("sub") and e.get("psid") and fam in HELPERS and not e.get("copied"):
                self.tasks[(fam, e.get("sid"))] = T.parse_ts(e.get("start"))
            return
        ts = T.parse_ts(e.get("ts"))
        if e.get("sub") and ts is not None:
            self.follow((fam, e.get("sid") or "?"), e, ts)
        if not self.in_range(ts):
            self.counts["out_of_range"] += 1
            return
        self.real_days[fam].add(self.day(ts))
        if fam not in self.first or ts < self.first[fam]:
            self.first[fam] = ts
        if fam not in self.last or ts > self.last[fam]:
            self.last[fam] = ts
        sid = e.get("sid") or "?"
        lane = (fam, sid)
        if k == "usage":
            rid = e.get("rid")
            if rid:
                h = crc32(rid.encode()) ^ (hash((fam, len(rid), rid[-12:])) << 1)
                if h in self.seen:
                    self.dups[fam] += 1
                    return
                self.seen.add(h)
            model = e.get("model") or "unknown"
            if not e.get("agg") and fam in self.cutoff and self.day(ts) <= self.cutoff[fam]:
                self.superseded[fam] += 1
                self.lanes[lane].append(ts)
                return
            if e.get("agg") and e.get("tot") and not any(e.get(t) for t in TOK):
                self.pending_tot.append((fam, sid, ts, model, int(e["tot"]), bool(e.get("sub"))))
                return
            u = {t: int(e.get(t) or 0) for t in TOK}
            # an aggregate is many requests added up: its size says nothing about any one prompt
            u["ctx"] = 0 if e.get("agg") else int(e.get("ctx") or (u["in"] + u["cr"] + u["cw5m"] + u["cw1h"]))
            day = self.day(ts)
            c = self.tok[(fam, model)]
            cm = self.tok_month[(day[:7], fam, model)]
            cd = self.tok_day[day]
            cs = self.sess_tok[lane] if not str(sid).startswith("official-") else Counter()
            for t in TOK:
                v = u[t]
                if v:
                    c[t] += v; cm[t] += v; cd[t] += v; cs[t] += v
            fd = self.fam_day[(fam, day)]
            for t in TOK:
                if u[t]:
                    fd[t] += u[t]
            if e.get("agg"):
                fd["agg_out"] += u["out"]; fd["agg_tok"] += sum(u[t] for t in TOK)
            else:
                od = self.obs_day[day]
                od["tok"] += sum(u[t] for t in TOK); od["n"] += 1; od["out"] += u["out"]
            if not e.get("agg"):
                sp = self.split_by_model[(fam, model)]
                for t in TOK:
                    sp[t] += u[t]
                pk = self.part[(fam, day[:7], model)]
                if e.get("part"):
                    pk["part_n"] += 1; pk["part_out"] += u["out"]
                elif e.get("sub"):
                    pk["full_sub_n"] += 1; pk["full_sub_out"] += u["out"]
            for cc in (c, cm, cd, cs):
                cc["n"] += 1
            c["reason"] += int(e.get("reason") or 0)
            if u["ctx"] > c.get("lc_max", 0):
                c["lc_max"] = u["ctx"]
            if u["ctx"] > 200_000:
                c["n_gt200k"] += 1
            if e.get("sub"):
                self.tok_sub["tokens"] += sum(u[t] for t in TOK)
                self.tok_sub["n"] += 1
            if e.get("agg"):
                self.agg_tokens[fam] += sum(u[t] for t in TOK)
            else:
                self.lanes[lane].append(ts)
            if e.get("sub"):
                self.lane_sub[lane] = True
            if e.get("proj"):
                self.lane_proj.setdefault(lane, e["proj"])
            if e.get("agg"):
                pass
            elif u["out"] > self.max_req.get("out", (0,))[0]:
                self.max_req["out"] = (u["out"], fam, model, day)
            if not e.get("agg") and u["ctx"] > self.max_req.get("ctx", (0,))[0]:
                self.max_req["ctx"] = (u["ctx"], fam, model, day)
        elif k == "act":
            who, what = e.get("who"), e.get("what")
            if what == "prompt" and e.get("trig") in REVIEW_THREADS:
                self.review_requests += 1
            if who == "human" and what == "prompt" and not e.get("auto") and not e.get("sub"):
                # the same prompt is often logged twice (history file + transcript): count it once
                pk = (fam, int(ts))
                if pk in self.prompt_seen or (fam, int(ts) - 1) in self.prompt_seen or (fam, int(ts) + 1) in self.prompt_seen:
                    self.counts["mirrored_prompts_skipped"] += 1
                    return
                self.prompt_seen.add(pk)
                self.prompts[fam].append(ts)
                self.prompt_of[(fam, ts)] = (e.get("sid") or None, bool(e.get("inj")), e.get("trig") in ANSWERS)
                self.prompt_sids[fam].add(sid)
                if e.get("skill"):
                    self.skills[e["skill"]] += 1
                if not src.endswith("-history"):
                    self.counts["prompts_in_transcripts"] += 1
                    self.prompt_chars += int(e.get("chars") or 0)
                else:
                    self.counts["prompts_in_history"] += 1
                self.day_prompts[self.day(ts)] += 1
                if datetime.fromtimestamp(ts, self.tz).hour < 5:
                    self.late_days.add(self.day(ts))
                self.fam_day[(fam, self.day(ts))]["prompts"] += 1
            else:
                if who != "human":  # e.g. a CLI start seen in shell history is the person, not an agent lane
                    self.lanes[lane].append(ts)
                if e.get("sub"):
                    self.lane_sub[lane] = True
                if what == "cli_invoke":
                    self.shell_days[e.get("tool") or "?"].add(self.day(ts))
                if what == "tool_call":
                    name = e.get("tool") or "?"
                    self.tools[name] += 1
                    self.tool_src[fam][name] += 1
                    self.tool_month[self.day(ts)[:7]] += 1
                    self.tool_day[self.day(ts)] += 1
                    self.tool_ts[lane].append(ts)
                    if name in MESSAGES and not e.get("err"):
                        self.messages[(fam, ts, name)] = lane
                    if e.get("skill"):
                        self.skills[e["skill"]] += 1
                    if e.get("sub") or self.lane_sub.get(lane):
                        self.tool_sub[name] += 1
                    self.counts["tool_calls"] += 1
                elif what == "tool_result":
                    if e.get("err") and e.get("tool") in MESSAGES:
                        self.unsent[(fam, ts, e["tool"])] = lane
                elif what == "msg":
                    self.counts["agent_msgs"] += 1
                elif what == "compact":
                    self.compacts[lane][e.get("via") == "compact_summary"] += 1
            if e.get("proj"):
                self.lane_proj.setdefault(lane, e["proj"])
        elif k == "edit":
            a, r = int(e.get("added") or 0), int(e.get("removed") or 0)
            self.edits["added"] += a
            self.edits["removed"] += r
            self.edits["calls"] += 1
            ext = (e.get("ext") or "").lower() or "(none)"
            self.edit_ext[ext]["added"] += a
            self.edit_ext[ext]["removed"] += r
            m = self.day(ts)[:7]
            self.edit_month[m]["added"] += a
            self.edit_month[m]["removed"] += r
            if e.get("ph"):
                self.edit_paths.add(e["ph"])
            if e.get("new"):
                self.new_files += 1
            self.lanes[lane].append(ts)


def settle_totals(acc: Acc):
    """Split aggregate-only totals (no in/out/cache breakdown) using the observed
    token mix of the same model in the same tool; fall back to the tool's overall mix."""
    fam_mix = defaultdict(Counter)
    for (fam, model), c in acc.split_by_model.items():
        fam_mix[fam].update(c)
    info = Counter()
    for fam, sid, ts, model, tot, sub in acc.pending_tot:
        mix = acc.split_by_model.get((fam, model))
        basis = "model"
        if not mix or sum(mix.values()) < 1e6:
            mix, basis = fam_mix.get(fam), "tool"
        if not mix or not sum(mix.values()):
            mix, basis = Counter({"cr": 1}), "none"
        s = sum(mix[t] for t in TOK)
        ev = {"k": "usage", "src": fam, "sid": sid, "ts": ts, "model": model, "agg": True, "sub": sub}
        for t in TOK:
            ev[t] = round(tot * mix[t] / s)
        info[f"{fam}|{basis}"] += tot
        acc.feed(ev)
    acc.pending_tot = []
    return dict(info)


def remove_metronomic(acc: Acc):
    for fam in list(acc.prompts):
        kept, dropped = T.drop_metronomic(list(acc.prompts[fam]))
        if dropped:
            acc.prompts[fam] = array("d", kept)
            acc.counts["metronomic_prompts_removed"] += dropped


def juggle_block(acc: Acc):
    """How many sessions the person was holding at once, from what they entered in them: never from what agents ran.
    Subagents, automated and clockwork prompts are gone already; messages a program put into a session go here. How each
    figure is counted is in docs/METHODS.md."""
    every = [(t, fam, *acc.prompt_of[(fam, t)]) for fam, arr in acc.prompts.items() for t in arr]

    def project(sess):
        where = acc.lane_proj.get(sess)
        return (sess[0], where) if where else None

    def held(rows):
        placed = sorted((t, (fam, sid)) for t, fam, sid, injected, _ in rows if sid and not injected)
        real = T.real_conversations(placed)
        return T.join_restarts([p for p in placed if p[1] in real], project)
    mine = held(every)
    return {"prompts_injected": sum(r[3] for r in every), "prompts_answering": sum(r[4] and not r[3] for r in every),
            "prompts_without_session": sum(not r[2] and not r[3] for r in every),
            **T.juggle(mine, acc.tz), "peak_hour": T.peak_hour(mine, acc.tz),
            "typed_only": T.juggle(held([r for r in every if not r[4]]), acc.tz)}


def entered(acc: Acc):
    """Times of every prompt the person entered themselves: none that a program put into a session."""
    return sorted(t for fam, arr in acc.prompts.items() for t in arr if not acc.prompt_of[(fam, t)][1])


def clock_block(acc: Acc):
    """Is the time zone the one the person lives by? Only what they entered themselves can tell."""
    return T.clock_check(entered(acc), acc.tz)


def projects_block(acc: Acc):
    """How many projects the person pushed forward on the same day, from the same prompts as juggle_block."""
    rows = sorted((t, T.project_folder(acc.lane_proj.get((fam, acc.prompt_of[(fam, t)][0])))) for fam, arr in acc.prompts.items() for t in arr
                  if acc.prompt_of[(fam, t)][0] and not acc.prompt_of[(fam, t)][1])
    fold = T.fold_projects({f for _, f in rows if f})
    return T.multi_project([(t, fold.get(f)) for t, f in rows], acc.tz)


def crowd_block(acc: Acc):
    """How many agents were sent out: within any 24 hours in a row, only those that used a tool in them, and by a single session.
    Not who worked at the same moment: that is sustained_concurrency_all."""
    lanes = {k: T.drop_bursts(sorted(arr)) for k, arr in acc.lanes.items() if k not in acc.lane_review}
    calls = []
    for k, arr in acc.tool_ts.items():
        real = set(lanes.get(k, ()))
        calls.append(sorted(t for t in arr if t in real))
    n, end = T.fullest_window([ts for ts in calls if ts])
    iso = lambda t: datetime.fromtimestamp(t, acc.tz).isoformat(timespec="seconds")

    def session(lane):
        seen = {lane}
        while acc.parent.get(lane) and acc.parent[lane] not in seen:  # a log that names itself as its own ancestor must not loop
            lane = acc.parent[lane]
            seen.add(lane)
        return lane
    sent = defaultdict(list)
    for k, ts in lanes.items():
        if ts and acc.lane_sub.get(k) and acc.parent.get(k):
            sent[session(k)].append(ts[0])
    most = min(sent.values(), key=lambda v: (-len(v), min(v)), default=[])
    return {"agents_24h": {"n": n, "from": iso(end - 86400), "to": iso(end)} if n else None,
            "session_max": {"n": len(most), "day": acc.day(min(most))} if most else None}


def last_word(end):
    """When a subagent that has no tool for its report gave it: with an answer that called no tool any more, or with a filled-in
    form that was accepted. None if it broke off, or if what it ended with was put there by the client."""
    if end["form"] >= end["step"] and end["form"] > float("-inf"):
        return end["form"]
    last = end["said"] if end["said"] > float("-inf") else end["reply"]
    return end["reply"] if last > end["step"] and end["reply"] >= end["said"] else None


def talk_block(acc: Acc):
    """How often one agent had something to say to another: tasks given, reports brought back, messages in between. Each is read on
    one side only: the task and the report from the subagent's own session, a message from the one who sent it."""
    tasks = {k: t for k, t in acc.tasks.items() if k not in acc.lane_review}
    reports = [t for k in tasks for t in (acc.reports[k] if k in acc.reports else [last_word(acc.ends[k])])]
    sent, failed = (sum(1 for k in rows.values() if k not in acc.lane_review) for rows in (acc.messages, acc.unsent))
    n = {"tasks": sum(map(acc.in_range, tasks.values())), "reports": sum(map(acc.in_range, reports)), "messages": max(0, sent - failed)}
    return {**n, "all": sum(n.values())}


def teamwork_block(acc: Acc):
    """How often agents dealt with each other, with a clock and with the person."""
    n, sub = Counter({figure: 0 for figure, *_ in TEAM_TOOLS}), Counter()
    for name, c in acc.tools.items():
        figure = team_figure(name)
        if figure:
            n[figure] += c
            sub[figure] += acc.tool_sub[name]
    return {**n, "talk": talk_block(acc)["all"], "reviews": acc.review_requests, "advice_by_subagents": sub["advice"],
            "workflows": {"calls": n["workflows"], "agents": sum(1 for s in acc.sessions.values() if s.get("wf"))}}


def per_prompt_block(acc: Acc):
    return T.per_prompt(Counter(acc.day(t)[:7] for t in entered(acc)), acc.tool_month)


def window_bounds(acc: Acc):
    """The window as [start, end) seconds, to clip padding that would spill over its edges."""
    def at(day, plus=0):
        d = datetime.strptime(day, "%Y-%m-%d") + timedelta(days=plus)
        return d.replace(tzinfo=acc.tz).timestamp()
    return [[at(acc.since) if acc.since else float("-inf"), at(acc.until, 1) if acc.until else float("inf")]]


def time_block(acc: Acc, prof_name):
    p = T.Profile(**T.PROFILES[prof_name])
    tz = acc.tz
    window = window_bounds(acc)
    # human: union across every tool (one person)
    allp = sorted(t for arr in acc.prompts.values() for t in arr)  # metronomic prompts were removed in run()
    # collapse identical prompts mirrored in history + transcript (same second)
    allp = T.drop_bursts(allp, 5)
    dedup = []
    for t in allp:
        if not dedup or t - dedup[-1] > 1.0:
            dedup.append(t)
    human = T.intersect(T.presence(dedup, p), window)
    lanes, steps = {}, {}
    for lane, arr in acc.lanes.items():
        if lane in acc.lane_review:
            continue
        ts = T.drop_bursts(sorted(arr))
        if ts:
            lanes[lane], steps[lane] = T.intersect(T.runs(ts, p.agent_gap, p.tail), window), ts
    main = [v for k, v in lanes.items() if not acc.lane_sub.get(k)]
    sub = [v for k, v in lanes.items() if acc.lane_sub.get(k)]
    agent_wall = T.merge([iv for v in lanes.values() for iv in v])
    agent_sum = sum(T.total(v) for v in lanes.values())
    main_sum = sum(T.total(v) for v in main)
    sub_sum = sum(T.total(v) for v in sub)
    unattended_wall = T.subtract(agent_wall, human)
    unattended_sum = sum(T.total(T.subtract(v, human)) for v in lanes.values())
    either = T.merge([list(x) for x in human] + [list(x) for x in agent_wall])
    peak_all, peak_all_t, at_all, sus_all = T.concurrency(list(lanes.values()))
    peak_main, peak_main_t, at_main, sus_main = T.concurrency(main)
    per_src = {}
    for fam in sorted({k[0] for k in lanes} | set(acc.prompts)):
        fl = [v for k, v in lanes.items() if k[0] == fam]
        fh = T.intersect(T.presence(sorted(acc.prompts.get(fam, [])), p), window)
        wall = T.merge([iv for v in fl for iv in v])
        per_src[fam] = {
            "human_h": T.total(fh) / 3600,
            "agent_hours_sum": sum(T.total(v) for v in fl) / 3600,
            "agent_wall_h": T.total(wall) / 3600,
            "lanes": len(fl),
        }
    # calendars
    day_h = Counter(); day_a = Counter(); day_as = Counter()
    how = [[0.0] * 24 for _ in range(7)]
    hod = [0.0] * 24
    for d, wd, hr, sec in T.split_by_hour(human, tz):
        day_h[d] += sec; how[wd][hr] += sec; hod[hr] += sec
    for d, wd, hr, sec in T.split_by_hour(agent_wall, tz):
        day_a[d] += sec
    for v in lanes.values():
        for a, b in v:
            # attribute lane time to the local day it started (cheap, runs are short)
            day_as[datetime.fromtimestamp(a, tz).strftime("%Y-%m-%d")] += b - a
    days = sorted(set(day_h) | set(day_a))
    night = sum(hod[0:5]); total_h = sum(hod) or 1
    weekend = sum(sum(how[wd]) for wd in (5, 6))
    # all-nighters: human presence in >= 4 of the 5 hours 01:00-05:59 on one date
    night_hours = defaultdict(set)
    for d, wd, hr, sec in T.split_by_hour(human, tz):
        if 1 <= hr <= 5 and sec >= 300:
            night_hours[d].add(hr)
    allnighters = sorted(d for d, hs in night_hours.items() if len(hs) >= 4)
    late_days = sorted({d for d, wd, hr, sec in T.split_by_hour(human, tz) if hr < 5 and sec >= 300})

    def top(counter, n=5, scale=3600):
        return [{"key": k, "hours": v / scale} for k, v in counter.most_common(n)]

    week = Counter(); month = Counter(); week_a = Counter(); month_a = Counter()
    for d, v in day_h.items():
        dt = datetime.strptime(d, "%Y-%m-%d")
        iso = dt.isocalendar()
        week[f"{iso[0]}-W{iso[1]:02d}"] += v; month[d[:7]] += v
    for d, v in day_as.items():
        dt = datetime.strptime(d, "%Y-%m-%d")
        iso = dt.isocalendar()
        week_a[f"{iso[0]}-W{iso[1]:02d}"] += v; month_a[d[:7]] += v
    longest_human = max(human, key=lambda iv: iv[1] - iv[0]) if human else None
    longest_run = None
    for k, ts in steps.items():
        run = T.longest_work([t for t in ts if window[0][0] <= t < window[0][1]], p.agent_gap)
        if run and (longest_run is None or run[1] > longest_run[1]):
            longest_run = (*run, k[0], bool(acc.lane_sub.get(k)))
    iso = lambda t: datetime.fromtimestamp(t, tz).isoformat(timespec="seconds") if t else None
    return {
        "profile": dict(T.PROFILES[prof_name]),
        "human_hours": T.total(human) / 3600,
        "human_sessions": len(human),
        "agent_hours_sum": agent_sum / 3600,
        "agent_hours_main": main_sum / 3600,
        "agent_hours_sub": sub_sum / 3600,
        "agent_wall_hours": T.total(agent_wall) / 3600,
        "unattended_wall_hours": T.total(unattended_wall) / 3600,
        "unattended_agent_hours_sum": unattended_sum / 3600,
        "any_activity_wall_hours": T.total(either) / 3600,
        "leverage_agent_per_human": (agent_sum / T.total(human)) if human else None,
        "active_days": len(days),
        "human_days": len(day_h),
        "streak_any": T.longest_streak(days),
        "streak_human": T.longest_streak(day_h),
        "peak_concurrency_all": {"n": peak_all, "at": iso(peak_all_t)},
        "peak_concurrency_main": {"n": peak_main, "at": iso(peak_main_t)},
        "sustained_concurrency_all": {str(d): {"n": v[0], "at": iso(v[1])} for d, v in sus_all.items()},
        "sustained_concurrency_main": {str(d): {"n": v[0], "at": iso(v[1])} for d, v in sus_main.items()},
        "hours_at_concurrency_all": {str(k): v / 3600 for k, v in sorted(at_all.items())},
        "hours_at_concurrency_main": {str(k): v / 3600 for k, v in sorted(at_main.items())},
        "per_source": per_src,
        "hour_of_week_human_h": [[x / 3600 for x in row] for row in how],
        "hour_of_day_human_h": [x / 3600 for x in hod],
        "night_share_0_5": night / total_h,
        "weekend_share": weekend / total_h,
        "late_night_days": len(late_days),
        "all_nighters": allnighters,
        "top_days_human": top(day_h), "top_days_agent_sum": top(day_as),
        "top_weeks_human": top(week), "top_weeks_agent_sum": top(week_a),
        "top_months_human": top(month), "top_months_agent_sum": top(month_a),
        "month_human_h": {k: v / 3600 for k, v in sorted(month.items())},
        "month_agent_sum_h": {k: v / 3600 for k, v in sorted(month_a.items())},
        "day_human_h": {k: round(v / 3600, 3) for k, v in sorted(day_h.items())},
        "day_agent_sum_h": {k: round(v / 3600, 3) for k, v in sorted(day_as.items())},
        "longest_human_sitting": {"hours": (longest_human[1] - longest_human[0]) / 3600, "start": iso(longest_human[0]), "end": iso(longest_human[1])} if longest_human else None,
        "longest_agent_run": {"hours": longest_run[1] / 3600, "start": iso(longest_run[0]), "src": longest_run[2], "sub": longest_run[3]} if longest_run else None,
    }


def token_block(acc: Acc):
    def pack(c):
        d = {t: c.get(t, 0) for t in TOK}
        d["total"] = sum(d.values())
        d["requests"] = c.get("n", 0)
        return d
    by_model = Counter(); by_src = Counter()
    models = {}; srcs = defaultdict(Counter)
    grand = Counter()
    for (fam, model), c in acc.tok.items():
        m = models.setdefault(model, Counter())
        for k, v in c.items():
            if k == "lc_max":
                m[k] = max(m.get(k, 0), v)
            else:
                m[k] += v; srcs[fam][k] += v; grand[k] += v
    months = defaultdict(lambda: {"models": {}, "sources": {}})
    for (mo, fam, model), c in acc.tok_month.items():
        mm = months[mo]["models"].setdefault(model, Counter()); mm.update(c)
        ms = months[mo]["sources"].setdefault(fam, Counter()); ms.update(c)
    top_sessions = sorted(acc.sess_tok.items(), key=lambda kv: -sum(kv[1].get(t, 0) for t in TOK))[:10]
    top_days = sorted(acc.tok_day.items(), key=lambda kv: -sum(kv[1].get(t, 0) for t in TOK))[:10]
    return {
        "grand": pack(grand),
        "by_model": {m: dict(pack(c), reasoning=c.get("reason", 0), max_ctx=c.get("lc_max", 0), requests_gt200k=c.get("n_gt200k", 0)) for m, c in sorted(models.items(), key=lambda kv: (-sum(kv[1].get(t, 0) for t in TOK), kv[0]))},
        "by_source": {s: pack(c) for s, c in srcs.items()},
        "by_source_model": {f"{f}|{m}": pack(c) for (f, m), c in acc.tok.items()},
        "by_month": {mo: {"models": {m: pack(c) for m, c in v["models"].items()}, "sources": {s: pack(c) for s, c in v["sources"].items()}} for mo, v in sorted(months.items())},
        "by_day": {d: pack(c) for d, c in sorted(acc.tok_day.items())},
        "subagent": dict(acc.tok_sub),
        "aggregate_only_tokens": dict(acc.agg_tokens),
        "dedup_dropped": dict(acc.dups),
        "top_sessions": [{"src": k[0], "sid_hash": format(crc32(str(k[1]).encode()), "08x"), "sub": bool(acc.lane_sub.get(k)), **pack(c)} for k, c in top_sessions],
        "top_days": [{"day": d, **pack(c)} for d, c in top_days],
        "top_days_observed": [{"day": d, "tokens": c["tok"], "requests": c["n"], "out": c["out"]} for d, c in sorted(acc.obs_day.items(), key=lambda kv: -kv[1]["tok"])[:10]],
        "by_day_observed": {d: c["tok"] for d, c in sorted(acc.obs_day.items())},
        "max_request": {k: {"tokens": v[0], "src": v[1], "model": v[2], "day": v[3]} for k, v in acc.max_req.items()},
    }


def run(data_dir, tzname=None, since=None, until=None, sources=None):
    """sources: names of the folders under data_dir to count; None counts everything there."""
    tz = T.named_tz(tzname or T.machine_tz())
    acc = Acc(tz, since, until)
    bases = [os.path.join(data_dir, s) for s in sources] if sources is not None else [data_dir]
    files, sides = (sorted(f for b in bases for f in glob.glob(os.path.join(glob.escape(b), "**", pat), recursive=True))
                    for pat in ("*.events.jsonl.gz", "*.backfill.json"))
    sidecars = {}
    for sp in sides:
        with open(sp, encoding="utf-8") as f:
            side = json.load(f)
        if side.get("family") and side.get("cutoff"):
            acc.cutoff[side["family"]] = side["cutoff"]
            sidecars[side["family"]] = side
    for fp in files:
        with gzip.open(fp, "rt", encoding="utf-8", errors="replace") as f:
            for line in f:
                try:
                    acc.feed(json.loads(line))
                except Exception:
                    acc.counts["bad_lines"] += 1
    imputed_split = settle_totals(acc)
    remove_metronomic(acc)
    iso = lambda t: datetime.fromtimestamp(t, tz).isoformat(timespec="seconds")
    partial = {}
    for (fam, mo, model), c in acc.part.items():
        if c["part_n"] and c["full_sub_n"]:
            mean = c["full_sub_out"] / c["full_sub_n"]
            add = max(0.0, c["part_n"] * mean - c["part_out"])
            partial[f"{fam}|{mo}|{model}"] = {"partial_responses": c["part_n"], "logged_out": c["part_out"],
                                             "mean_complete_subagent_out": round(mean, 1), "imputed_extra_out": round(add)}
    stats = {
        "schema": "vcw.stats/1",
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "timezone": str(tz),
        "range": {"since": since, "until": until},
        "inputs": [os.path.relpath(f, data_dir) for f in files],
        "coverage": {f: {"first": iso(acc.first[f]), "last": iso(acc.last[f])} for f in sorted(acc.first)},
        "days": {"by_source": {f: sorted(d) for f, d in sorted(acc.real_days.items())}, "late_prompts": sorted(acc.late_days),
                 "shell_starts": {t: sorted(d) for t, d in sorted(acc.shell_days.items())}},
        "counts": dict(acc.counts, sessions_with_agent_activity=len(acc.lanes),
                       subagent_lanes=sum(1 for k in acc.lanes if acc.lane_sub.get(k) and k not in acc.lane_review),
                       review_lanes=sum(1 for k in acc.lanes if k in acc.lane_review),
                       compactions=sum(max(n) for n in acc.compacts.values()),
                       sessions=len({k for k in acc.lanes if not acc.lane_sub.get(k)}
                                    | {(f, s) for f, ids in acc.prompt_sids.items() for s in ids}),
                       human_prompts={f: len(a) for f, a in acc.prompts.items()},
                       human_prompt_chars=acc.prompt_chars,
                       projects=len({v for v in acc.lane_proj.values() if v})),
        "time": {name: time_block(acc, name) for name in T.PROFILES},
        "juggle": juggle_block(acc),
        "clock": clock_block(acc),
        "multi_project": projects_block(acc),
        "crowd": crowd_block(acc),
        "teamwork": teamwork_block(acc),
        "per_prompt": per_prompt_block(acc),
        "skill_runs": dict(acc.skills),   # by fingerprint, everybody's and the built-in commands too: facts.py knows which are the user's
        "tokens": token_block(acc),
        "tools": {"top": acc.tools.most_common(40), "distinct": len(acc.tools),
                  "by_source": {s: c.most_common(12) for s, c in acc.tool_src.items()}},
        "ai_edits": {"added": acc.edits["added"], "removed": acc.edits["removed"], "calls": acc.edits["calls"],
                     "distinct_files": len(acc.edit_paths), "new_files": acc.new_files,
                     "by_ext": {k: dict(v) for k, v in sorted(acc.edit_ext.items(), key=lambda kv: -kv[1]["added"])[:40]},
                     "by_month": {k: dict(v) for k, v in sorted(acc.edit_month.items())}},
        "busiest_prompt_days": acc.day_prompts.most_common(10),
        "tool_calls_by_day": dict(sorted(acc.tool_day.items())),
        # a subagent counts on the day it began; these add up to counts.subagent_lanes
        "subagents_by_day": dict(sorted(Counter(acc.day(min(ts)) for k, ts in acc.lanes.items() if acc.lane_sub.get(k) and k not in acc.lane_review).items())),
        "family_day": {f"{f}|{d}": {**{t: c.get(t, 0) for t in TOK}, "prompts": c.get("prompts", 0), "agg_out": c.get("agg_out", 0), "agg_tok": c.get("agg_tok", 0)} for (f, d), c in sorted(acc.fam_day.items())},
        "aggregate_days": {f"{f}|{d}": v for (f, d), v in sorted(acc.aggdays.items())},
        "aggregate_sidecars": sidecars,
        "superseded_raw_usage_events": dict(acc.superseded),
        "imputed_split_tokens": imputed_split,
        "partial_output": partial,
    }
    from .estimate import add_estimates
    add_estimates(stats)
    return stats


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--data", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--tz")
    ap.add_argument("--since")
    ap.add_argument("--until")
    ap.add_argument("--sources", help="comma-separated folders under --data to count (default: all)")
    a = ap.parse_args(argv)
    stats = run(a.data, a.tz, a.since, a.until,
                [s for s in a.sources.split(",") if s] if a.sources is not None else None)
    with atomic_open(a.out, gz=False) as f:
        json.dump(stats, f, ensure_ascii=False, indent=1)
    g = stats["tokens"]["grand"]
    print(f"wrote {a.out}: {g['total']:,} tokens, "
          f"human {stats['time']['medium']['human_hours']:.0f}h (medium)", file=sys.stderr)


if __name__ == "__main__":
    main()
