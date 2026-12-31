"""python3 tests/test_facts.py   (or: python3 -m unittest discover tests)

Everything runs on invented events in temporary folders; the real home folder is never touched.
"""
import copy
import gzip
import json
import os
import re
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from collections import Counter
from datetime import datetime, timedelta, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
SKILL = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(SKILL, "scripts"))
sys.dont_write_bytecode = True
DECOY = tempfile.mkdtemp(prefix="vcw-decoy-")
os.environ["HOME"] = os.environ["USERPROFILE"] = DECOY   # whatever a test forgets lands here, not at home

from vcw import analyze, facts as F, rules as R, sources as S, timecalc as T  # noqa: E402
from vcw.collectors.collect_git import agent_identity, launch_signs, resolve_identities  # noqa: E402

RUN = os.path.join(SKILL, "scripts", "vcw", "run.py")
PRODUCTS = re.compile(r"claude|codex|gemini|cursor|opencode|qoder|hermes|zcode|\bpi\b|gpt|opus|sonnet|haiku|deepseek", re.I)


def tearDownModule():
    shutil.rmtree(DECOY, ignore_errors=True)


def at(text, minutes=0):
    d = datetime.fromisoformat(text)
    d = d.replace(tzinfo=d.tzinfo or timezone.utc) + timedelta(minutes=minutes)
    return d.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


def prompt(ts, src="claude-code", sid="s1", **k):
    return dict(k="act", src=src, sid=sid, ts=ts, who="human", what="prompt", **k)


def usage(ts, rid, src="claude-code", sid="s1", model="claude-sonnet-5", i=100, out=50, cr=1000, **k):
    return {"k": "usage", "src": src, "sid": sid, "ts": ts, "model": model, "rid": rid, "in": i, "out": out, "cr": cr, **k}


def tool(ts, src="claude-code", sid="s1", **k):
    return dict(k="act", src=src, sid=sid, ts=ts, who="agent", what="tool_call", tool="Bash", **k)


def commit(ad, sha="a", aid="self", files=((100, 10, "source"),), proj="p", **k):
    return {"sha": sha, "bucket": "default", "merge": False, "aid": aid, "ad": ad, "proj": proj,
            "files": [[f"h{sha}{n}", "py", c, "Python", a, d, 1] for n, (a, d, c) in enumerate(files)], **k}


def make(events, commits=None, since="2026-01-01", until="2026-12-31", tz="UTC", kind="custom", show=None, **more):
    with tempfile.TemporaryDirectory() as d:
        by = {}
        for e in events:
            by.setdefault(e["src"].replace("-history", ""), []).append(e)
        for src, rows in by.items():
            os.makedirs(os.path.join(d, src))
            with gzip.open(os.path.join(d, src, src + ".events.jsonl.gz"), "wt") as f:
                f.writelines(json.dumps(r) + "\n" for r in rows)
        stats = json.loads(json.dumps(analyze.run(d, tz, since, until)))
    return F.build(stats, commits, kind=kind, since=since, until=until, tz=tz, show=show, **more)


def day(d, n=5, **k):
    # uneven gaps: evenly spaced prompts are taken for a scheduler and dropped
    return [prompt(at(f"2026-03-{d:02d}T10:00:00", 9 * i + i * i % 7 + d * d % 11), sid=f"s{d}", **k) for i in range(n)]


# fields that may be unknown although their block is complete
ALONE = {("code", x) for x in ("launched", "explorations", "parallel", "fixes", "features", "prs")} | {("together", x) for x in ("hour", "switches_day", "agents_24h", "squad", "per_prompt")} | \
    {("growth", x) for x in ("first", "times", "recent", "weeks", "week")} | {("skills", x) for x in ("runs", "top", "names")} | {("juggle", "names")}


class Case(unittest.TestCase):
    def sound(self, f):
        """What holds for every facts.json, whatever went in."""
        json.dumps(f, allow_nan=False)
        F.check_private(f, ["alex", "sam"])
        self.assertEqual(set(f["have"]), set(F.BLOCKS))
        for k, blank in F.BLOCKS.items():
            self.assertEqual(f["have"][k]["state"] == "ok", f["have"][k]["why"] is None, k)
            if f["have"][k]["state"] == "none":
                self.assertEqual(f[k], blank, k)
            if isinstance(blank, dict):
                if f["have"][k]["state"] == "ok":
                    self.assertNotIn(None, [v for x, v in f[k].items() if (k, x) not in ALONE], k)
                self.assertEqual(set(f[k]), set(blank), k)
        for a in f["agents"]:   # the days it was used, one character a day
            on, bits = a["active"], a["active"]["bits"]
            self.assertEqual((on["from"], bits.count("1"), bits[0] + bits[-1], set(bits) <= {"0", "1"}), (a["first"], a["days"], "11", True), a["id"])
            self.assertEqual(len(bits), (F.date.fromisoformat(a["last"]) - F.date.fromisoformat(a["first"])).days + 1, a["id"])
        self.assertGreaterEqual(len(f["titles"]), 1)
        for row in f["titles"] + f["equivalents"] + f["moments"]:
            for u in row["uses"]:
                self.assertIsNotNone(R.get(f, u), (row["id"], u))
        return f


class NothingCrashes(Case):
    def test_no_data_at_all(self):
        for f in (make([]), make([], []), F.build({}, None), F.build({}, [])):
            self.sound(f)
            self.assertEqual({v["state"] for v in f["have"].values()}, {"none"})
            self.assertEqual((f["size"], len(f["titles"]), f["agents"]), ("tiny", 1, []))

    def test_only_prompts(self):
        f = self.sound(make(day(2)))
        self.assertEqual(f["have"]["tokens"]["state"], "none")
        self.assertIsNone(f["tokens"]["total"])
        self.assertIsNone(f["agents"][0]["tokens"])
        self.assertEqual((f["together"]["peak"], f["have"]["together"]["state"]), (None, "partial"))
        self.assertGreater(f["time"]["hours"], 0)

    def test_rules_survive_any_number(self):
        def leaves(v, path=()):
            for k, x in v.items() if isinstance(v, dict) else enumerate(v) if isinstance(v, list) else ():
                yield from leaves(x, path + (k,))
            if isinstance(v, (int, float)) and not isinstance(v, bool):
                yield path
        body = [p for p in leaves(BASE) if p[0] in F.BLOCKS]
        self.assertGreater(len(body), 60)
        for value in (0, None, 1e12):
            for paths in [[p] for p in body] + [body]:
                f = copy.deepcopy(BASE)
                for *head, last in paths:
                    cur = f
                    for k in head:
                        cur = cur[k]
                    cur[last] = value
                R.equivalents(f), R.moments(f)
                for t in R.titles(f):
                    self.assertNotRegex(t["why_en"], r"None|\bnan\b|\binf\b", paths)
        self.assertEqual(F.build({}, kind="year", until="2026-05-01")["window"]["year"], 2026)

    def test_only_usage(self):
        f = self.sound(make([usage("2026-03-02T10:00:00Z", "r1")]))
        self.assertEqual(f["tokens"]["total"], 1150)
        self.assertEqual(f["time"]["hours"], None)
        self.assertEqual(f["agents"][0]["hours"], 0)      # the tool logs prompts and there were none
        self.assertEqual((f["together"]["peak"], f["together"]["subagents"], f["together"]["prompts"]), (1, 0, 0))

    def test_tools_that_keep_no_prompts(self):
        z = [usage(at("2026-03-02T10:00:00", i), f"z{i}", src="zcode", model="glm-5") for i in range(9)]
        f = self.sound(make(z))
        self.assertEqual((f["have"]["time"]["state"], f["time"]["hours"], f["agents"][0]["hours"]), ("partial", None, None))
        self.assertIsNone(f["together"]["prompts"])
        q = [dict(k="edit", src="qoder", sid="q", ts="2026-03-02T10:00:00Z", added=5, removed=1, ts_approx=True)]
        f = self.sound(make(q))
        self.assertEqual(f["have"]["time"]["state"], "none")
        self.assertEqual([a["id"] for a in f["agents"]], ["qoder"])
        f = self.sound(make(z + q + day(2)))
        self.assertEqual([a["id"] for a in f["agents"]], ["claude-code", "zcode", "qoder"])
        self.assertAlmostEqual(sum(a["share"] or 0 for a in f["agents"]), 1)

    def test_only_git(self):
        f = self.sound(make([], [commit("2026-03-02T10:00:00+00:00")]))
        self.assertEqual((f["code"]["commits"], f["span"]["active_days"], f["have"]["span"]["state"]), (1, 1, "partial"))

    def test_shell_history_is_never_an_agent(self):
        sh = [dict(k="act", src="shellhist", ts=f"2026-02-0{i}T10:00:00Z", who="human", what="cli_invoke", tool="claude") for i in range(1, 6)]
        f = self.sound(make(sh))
        self.assertEqual((f["agents"], f["have"]["span"]["state"]), ([], "none"))
        f = self.sound(make(sh + day(2)))
        self.assertEqual((len(f["agents"]), f["span"]["first"]), (1, "2026-03-02"))
        self.assertIn("5 days that have no logs left", f["have"]["time"]["why"])

    def test_vendor_total_without_split_or_known_mix(self):
        f = self.sound(make([dict(k="usage", src="codex", sid="t", ts="2026-03-02T10:00:00Z", model="gpt-6-sol", agg=True, tot=5_000_000, rid="agg:t")]))
        self.assertEqual((f["tokens"]["total"], f["tokens"]["out"]), (5_000_000, None))


class Counting(Case):
    def test_window_cuts_everything(self):
        ev = [prompt("2025-12-31T14:59:00Z", sid="old"), usage("2025-12-31T14:59:00Z", "old", sid="old"),   # 23:59 on Dec 31 in Tokyo
              prompt("2025-12-31T15:01:00Z", sid="new"), usage("2025-12-31T15:02:00Z", "new", sid="new"),   # 00:01 on Jan 1
              prompt("2026-02-01T14:58:00Z", sid="end"), prompt("2026-02-01T15:01:00Z", sid="late")]
        co = [commit("2025-12-31T14:30:00+00:00", "a"), commit("2025-12-31T10:30:00-05:00", "b"), commit("2026-02-01T23:30:00+09:00", "c"),
              commit("2026-02-02T00:30:00+09:00", "d")]
        f = self.sound(make(ev, co, "2026-01-01", "2026-02-01", "Asia/Tokyo"))
        self.assertEqual((f["tokens"]["total"], f["together"]["prompts"], f["together"]["sessions"]), (1150, 2, 2))
        self.assertEqual((f["span"]["first"], f["span"]["last"], f["span"]["active_days"]), ("2026-01-01", "2026-02-01", 2))
        self.assertEqual([m["m"] for m in f["tokens"]["by_month"]], ["2026-01"])
        self.assertAlmostEqual(f["time"]["hours"], (11 + 7) / 60, 2)     # padding stops at both edges
        self.assertEqual((f["code"]["commits"], f["code"]["busiest_day"]["date"]), (2, "2026-02-01"))

    def test_padding_never_makes_a_day(self):
        f = make([prompt("2026-03-02T23:58:00Z")])
        self.assertEqual((f["span"]["active_days"], f["span"]["first"], f["span"]["last"]), (1, "2026-03-02", "2026-03-02"))

    def test_the_token_total_and_what_of_it_was_logged(self):
        ev = [e for d in range(2, 12) for e in day(d, 9)]
        ev += [usage(f"2026-03-{d:02d}T10:00:00Z", f"r{d}", sid=f"s{d}", sub=True) for d in range(2, 8)]   # days 8 to 11 lost their usage
        ev.append(usage("2026-03-02T11:00:00Z", "cut", out=1, part=True))
        f = self.sound(make(ev))
        logged = 6 * 1150 + 1101
        self.assertEqual((f["tokens"]["observed"], f["tokens"]["out"]), (logged, 301))
        # 4 lost days of 9 prompts, at what a prompt took on the 6 days before; and the answer that broke off after 1 token was as long as the others, 50
        filled = round(4 * 9 * logged / (6 * 9)) + 50 - 1
        self.assertEqual((f["tokens"]["how"], f["tokens"]["total"]), ({"logged": logged, "filled": filled, "account": 0}, logged + filled))
        self.assertIn("4 days have prompts but no token counts", f["have"]["tokens"]["why"])
        self.assertIn("at the rate of the nearest days", f["have"]["tokens"]["why"])

    def test_one_model_has_one_name(self):
        """However a provider spells it. And there is no money in the facts: no film of this skill says what anything cost."""
        ev = [usage("2026-03-02T10:00:00Z", f"r{i}", model=m) for i, m in enumerate(("us.anthropic.claude-sonnet-4-5-20250929-v1:0", "claude-sonnet-4-5@20250929", "anthropic/claude-sonnet-4-5[1m]", "gpt-7"))]
        f = self.sound(make(ev))
        self.assertEqual([(m["name"], m["tokens"]) for m in f["tokens"]["models"]], [("Sonnet 4.5", 3 * 1150), ("GPT-7", 1150)])
        self.assertNotRegex(json.dumps(f), r"usd|cost|\$")

    def test_code_follows_the_medium_tier(self):
        d = "2026-03-02T10:00:00+00:00"
        co = [commit(d, "a", ai=["claude"]), commit(d, "b", files=((50, 0, "generated"), (7, 0, "docs"))), commit(d, "c", bulk=True),
              commit(d, "d", merge=True), commit(d, "e", rw_dup_of="a"), commit(d, "f", bucket="unreachable"), commit(d, "g", aid="agent:claude"),
              commit(d, "h", aid="other"), commit(d, "i", aid="agent:claude", proj="theirs"), commit(d, "j", aid="other", proj="theirs")]
        c = self.sound(make([], co))["code"]
        self.assertEqual((c["commits"], c["lines_added"], c["lines_deleted"], c["files_created"], c["ai_commits"], c["projects"]), (4, 207, 20, 3, 1, 1))
        self.assertEqual(c["languages"], [{"name": "Python", "lines": 200}])
        f = self.sound(make([], co[7:]))
        self.assertIn("other names", f["have"]["code"]["why"])

    def test_header_files_are_no_language_of_their_own(self):
        def langs(*rows):
            co = dict(commit("2026-03-02T10:00:00+00:00"), files=[[f"h{n}", "x", "source", lang, a, 0, 1] for n, (lang, a) in enumerate(rows)])
            return [(x["name"], x["lines"]) for x in self.sound(make([], [co]))["code"]["languages"]]
        self.assertEqual(langs(("C/C++", 30)), [("C", 30)])                 # what collect_git calls a .h file: its slash once stopped the whole count
        self.assertEqual(langs(("C++", 100), ("C", 5), ("C/C++", 30)), [("C++", 130), ("C", 5)])
        self.assertEqual(langs(("Objective-C", 40), ("C/C++", 30)), [("Objective-C", 70)])

    def test_working_side_by_side(self):
        two = [tool(at("2026-03-02T10:00:00", m), sid=s) for s in "ab" for m in range(0, 21, 5)]
        self.assertEqual(make(two)["together"]["peak"], 2)
        brief = [tool(at("2026-03-02T10:00:00", m), sid=s) for s in "ab" for m in range(0, 11, 5)]
        self.assertEqual(make(brief)["together"]["peak"], 1)

    def crew(self, helpers, minutes=30, **thread):
        """A main session and `helpers`: {id: (first minute, seconds it lives)}, each with an event every 20 seconds."""
        T0, ev = "2026-03-02T10:00:00", day(2, src="codex")
        def lane(sid, start, seconds, **k):
            return [tool(at(T0, start + s / 60), src="codex", sid=sid, **k) for s in range(0, seconds + 1, 20 if seconds >= 20 else max(1, seconds))]
        ev += lane("s2", 0, minutes * 60)
        for sid, (start, seconds) in helpers.items():
            ev += lane(sid, start, seconds, sub=True) + [dict(k="session", src="codex", sid=sid, psid="s2", sub=True, **thread)]
        return self.sound(make(ev))

    def test_a_thread_that_only_reviews_is_not_an_agent(self):
        """Codex starts one for nearly every step that needs approval. It does no work of its own."""
        alone, team = self.crew({}), {"h1": (2, 1200), "h2": (3, 1200)}
        f = self.crew(team, tsrc="subagent")
        self.assertEqual((f["together"]["subagents"], f["together"]["peak"]), (2, 3))
        f = self.crew(team, tsrc="guardian_review")
        for k in ("subagents", "peak", "peak_date", "longest_run_h", "sessions"):
            self.assertEqual(f["together"][k], alone["together"][k], k)
        self.assertEqual(f["time"]["agent_hours"], alone["time"]["agent_hours"])

    def test_the_clock_is_only_judged_with_enough_to_go_by(self):
        typed = lambda n, quiet: [datetime(2026, 3, 1 + i // 24, i % 24, 30, tzinfo=timezone.utc).timestamp() for i in range(n) if (i % 24 - quiet) % 24 >= 6]
        for quiet, ok in ((20, False), (21, True), (3, True), (7, True), (8, False)):
            c = T.clock_check(typed(480, quiet), timezone.utc)
            self.assertEqual((c["quiet_from"], c["plausible"], bool(c["suggest"])), (quiet, ok, not ok))
        self.assertIsNone(T.clock_check(typed(240, 12), timezone.utc)["plausible"])   # 180 prompts
        self.assertEqual(T.clock_check(typed(480, 14), timezone.utc)["suggest"], ["UTC-11", "UTC+13"])
        self.assertIsNone(T.clock_check([], timezone.utc)["plausible"])

    def test_a_burst_of_one_second_helpers_is_no_crowd(self):
        f = self.crew({f"h{i}": (5 + i / 60, 1) for i in range(50)})
        self.assertEqual((f["together"]["peak"], f["together"]["subagents"]), (1, 50))

    def test_agents_within_a_day(self):
        """Who used a tool inside the fullest 24 hours: a number of its own, never to be mixed up with who worked at the same moment."""
        ev = day(2) + [tool(at("2026-03-02T10:00:00", 10 * i), sid="s2") for i in range(3)]
        for i, start in enumerate((60, 300, 600, 23 * 60, 25 * 60)):   # the last one starts too late for the others
            ev += [tool(at("2026-03-02T10:00:00", start + m), sid=f"h{i}", sub=True) for m in (0, 1)] + [dict(k="session", src="claude-code", sid=f"h{i}", psid="s2" if i < 4 else f"h{i - 1}", sub=True)]
        ev += [dict(tool(at("2026-03-02T11:00:00")), sid="idle", sub=True, what="msg", tool=None)]   # said something, did nothing
        ev += [tool(at("2026-03-02T11:00:00", i), src="codex", sid="judge", sub=True) for i in range(3)] + [dict(k="session", src="codex", sid="judge", sub=True, tsrc="guardian_review")]
        t = self.sound(make(ev))["together"]
        self.assertEqual((t["agents_24h"]["n"], t["peak"]), (5, 1))
        self.assertLessEqual(("2026-03-01", "2026-03-02"), (t["agents_24h"]["from"], t["agents_24h"]["to"]))
        self.assertEqual(t["squad"], {"n": 5, "date": "2026-03-02"})   # a helper of a helper belongs to the same session
        alone = self.sound(make(day(2) + [tool("2026-03-02T10:00:00Z", sid="s2")]))["together"]
        self.assertEqual((alone["agents_24h"]["n"], alone["squad"]), (1, None))

    def test_projects_pushed_on_the_same_day(self):
        """Every other day two of them, then five days in a row; days off lie between, and the row is not to be read off the string."""
        ev, at_ = [], lambda d, h, i: at(f"2026-03-{d:02d}T{h:02d}:00:00", 7 * i + i * i % 5 + d % 3)
        both, one = (2, 4, 6, 10, 11, 12, 13, 14, 20, 21), (3, 7)
        for d in both + one:
            for h, name in ((9, "/w/alpha"), (15, "/w/beta/.claude/worktrees/x")) if d in both else ((9, "/w/alpha"),):
                ev += [prompt(at_(d, h, i), sid=f"{name}{d}", proj=name) for i in range(6)]
        ev += [prompt(at_(d, 19, i), sid=f"look{d}", proj="/w/gamma") for d in (2, 3) for i in range(3)]          # looked into on two days: no project of theirs yet
        ev += [prompt(at_(d, 21, 0), sid=f"b{d}", proj="/w/beta") for d in one]                                    # one line is not pushing it forward
        f = self.sound(make(ev)); j = f["juggle"]
        self.assertEqual({k: j[k] for k in ("days", "active_days", "days_2plus", "longest_run", "longest_run_at")},
                         {"days": "212212222222", "active_days": 12, "days_2plus": 10, "longest_run": 5, "longest_run_at": 5})
        self.assertEqual(j["day_max"]["n"], 2)
        for name in ("alpha", "beta", "/w"):
            self.assertNotIn(name, json.dumps(f))
        self.assertEqual(self.sound(make(day(2)))["have"]["juggle"]["state"], "none")

    def test_agents_among_themselves(self):
        T0, n = "2026-03-02T10:00:00", iter(range(999))
        call = lambda name, k=1, sid="s2", **more: [dict(tool(at(T0, next(n)), sid=sid, **more), tool=name) for _ in range(k)]
        ev = day(2) + call("SendMessage", 3) + call("advisor", 4) + call("advisor", 1, sid="h", sub=True)
        ev += call("SubagentHandback", 6, sid="h", sub=True) + call("Sleep", 2) + call("ScheduleWakeup") + call("AskUserQuestion", 3) + call("Workflow", 2) + call("Bash", 9)
        ev += [dict(k="session", src="claude-code", sid=f"w{i}", psid="s2", sub=True, wf="w", start=at(T0)) for i in range(7)] + [dict(prompt(at(T0, 5)), src="codex", sid="j", trig="guardian_review", auto=True)]
        ev += [dict(k="session", src="claude-code", sid="h", psid="s2", sub=True, start=at(T0))]
        self.assertEqual(self.sound(make(ev))["team"], {"talk": 3 + (1 + 6) + 7, "reviews": 1, "advice": 5, "advice_by_subagents": 1, "handbacks": 6, "naps": 2, "alarms": 1,
                                                        "questions": 3, "workflows": {"calls": 2, "agents": 7}})
        self.assertEqual(self.sound(make(day(2)))["have"]["team"]["state"], "none")

    def talk(self, *events, **window):
        """What the agents said to each other, next to a session that runs a command and says nothing to anybody."""
        return self.sound(make(day(2) + [tool("2026-03-02T09:00:00Z", sid="s2")] + [e for one in events for e in (one if isinstance(one, list) else [one])], **window))["team"]["talk"]

    def helper(self, *did, sid="h", src="claude-code", start="2026-03-02T10:00:00", **session):
        """A subagent of s2 that is given its task at `start` and then does one thing a minute: a tool it calls, "say" for an answer without one, or an event of its own."""
        ev, end = [prompt(at(start), src, sid, auto=True, sub=True)], at(start, len(did))
        for i, what in enumerate(did, 1):
            t = at(start, i)
            say = [dict(k="act", src=src, sid=sid, ts=t, who="agent", what="msg", chars=9, sub=True), usage(t, f"{sid}{i}", src, sid, sub=True)]
            ev += say if what == "say" else [dict(tool(t, src, sid, sub=True), **what)] if isinstance(what, dict) else say + self.call(what, t, src, sid, sub=True)
        return ev + [dict(dict(k="session", src=src, sid=sid, psid="s2", sub=True, start=at(start), end=end), **session)]

    def call(self, name, ts, src="claude-code", sid="s2", err=None, **k):
        """A tool call and what came back from it: two records of one thing."""
        return [dict(tool(ts, src, sid, **k), tool=name), dict(k="act", src=src, sid=sid, ts=at(ts.rstrip("Z"), .1), who="tool", what="tool_result", tool=name, auto=True, **k, **({"err": err} if err else {}))]

    def test_a_task_and_its_report_are_two(self):
        t = "2026-03-02T09:59:00Z"
        self.assertEqual(self.talk(), 0)
        self.assertIsNone(self.sound(make(day(2) + self.helper("say")))["team"]["talk"])                             # no tool call at all: nothing is known, like the rest of the block
        self.assertEqual(self.talk(self.call("Agent", t), self.helper("Bash", "SubagentHandback"), dict(prompt("2026-03-02T10:03:00Z", sid="s2", auto=True), who="agent", via="peer")), 2)
        self.assertEqual(self.talk(self.helper("Bash", "SubagentHandback", "Bash", "SubagentHandback")), 3)          # woken up again, it reports again
        self.assertEqual(self.talk(self.call("Workflow", t), *(self.helper("Bash", "StructuredOutput", sid=f"w{i}", wf="w") for i in range(4))), 8)   # one call, four agents

    def test_a_report_without_a_tool_for_it_is_the_last_word(self):
        for did, n in ((["Bash", "say"], 2), (["say"], 2), (["Bash", "say", "Bash", "say"], 2), (["say", "Bash"], 1), ([], 1),
                       (["Bash", dict(what="msg", tool=None, model="<synthetic>", chars=40)], 1),                      # what it ended with is an error the client wrote
                       (["Bash", dict(what="prompt", tool=None, via="subagent")], 1),                                  # stopped before it could answer
                       (["Bash", dict(tool="StructuredOutput"), dict(what="tool_result", tool="StructuredOutput", err=True)], 1)):
            with self.subTest(did):
                self.assertEqual(self.talk(self.helper(*did)), n)
        broken = [dict(e, stop="aborted") if e["k"] == "usage" else e for e in self.helper("say", src="pi")]
        self.assertEqual((self.talk(self.helper("bash", "say", src="pi")), self.talk(broken)), (2, 1))
        self.assertEqual(self.talk(self.helper("task", "say", src="opencode")), 2)
        self.assertEqual(self.talk(self.helper("say", src="hermes")), 0)                                                # there it can be the same session, carried on
        self.assertEqual(self.talk(self.helper("say", src="pi", copied=True)), 0)                                       # the person went on from an earlier point

    def test_messages_between_agents(self):
        t = lambda m: at("2026-03-02T11:00:00", m)
        self.assertEqual(self.talk(self.call("SendMessage", t(0)), self.call("SendMessage", t(1), sid="h", sub=True), self.call("mcp__ccd_session_mgmt__send_message", t(2)),
                                   dict(prompt(t(3), sid="s3", auto=True), who="agent", via="peer")), 3)
        self.assertEqual(self.talk(self.call("SendMessage", t(0), err=True), self.call("SendMessage", t(1))), 1)        # one did not arrive
        to_thread = dict(tool(t(5), "codex", "c"), tool="mcp:codex_app/send_message_to_thread")
        self.assertEqual(self.talk(to_thread, dict(to_thread, ts=t(6), err=True)), 1)
        for name in ("mcp__slack__send_message", "mcp:mail/send_message", "SendUserFile", "ListAgents", "TaskStop", "TaskOutput", "TaskCreate", "advisor", "Agent", "Workflow", "mcp__ccd_session_mgmt__list_sessions",
                     "mcp__ccd_session_mgmt__archive_session", "mcp__ccd_session__start_session", "collab:wait", "collab", "subagent", "subagent:interrupted", "mcp:codex_app/wait_threads",
                     "mcp:codex_app/read_thread", "subagent_wait"):
            with self.subTest(name):
                self.assertEqual(self.talk(self.call(name, t(0)), self.call(name, t(1), src="codex")), 0)

    def test_what_codex_logs_on_both_sides_counts_once(self):
        """The thread that sends a task or hears of a report writes it down, and so does the subagent's own thread."""
        T0 = "2026-03-02T10:00:00"
        of = lambda name, m, sid="s2", **k: dict(tool(at(T0, m), "codex", sid, **k), tool="subagent:" + name)
        end = lambda m, **k: dict(what="turn_end", tool=None, ts=at(T0, m), **k)
        child = self.helper("exec_command", end(2), "exec_command", end(4), end(5, aborted=True), end(6, failed=True), src="codex", tsrc="subagent")
        ev = [of("started", 0), of("completed", 2), of("interacted", 3), of("completed", 4), of("interacted", 4.5), of("interrupted", 5), of("interacted", 1, sid="h", sub=True)]
        self.assertEqual(self.talk(ev, child), 1 + 2 + 3)           # one task, two reports, three messages
        self.assertEqual(self.talk(child), 3)                       # older versions never said "completed"
        self.assertEqual(self.talk([dict(e, tool="subagent", agg=True) for e in ev], child), 3)   # read before the kind was kept: not known which are messages
        judge = self.helper("exec_command", end(2), src="codex", tsrc="guardian_review")
        self.assertEqual((self.talk(judge), self.talk(self.helper(end(2), src="codex", psid=None))), (0, 0))
        self.assertEqual(self.talk(judge, of("interacted", 3, sid="h", sub=True)), 0)

    def test_the_same_record_twice_is_said_once(self):
        ev = self.helper("Bash", "SubagentHandback") + self.call("SendMessage", "2026-03-02T12:00:00Z") + self.helper("say", sid="i")
        self.assertEqual((self.talk(ev), self.talk(ev, ev), self.talk(ev, [dict(e, sid="copy") if e["sid"] == "s2" else e for e in ev])), (5, 5, 5))

    def test_what_was_said_outside_the_window_does_not_count(self):
        def told(*ev):
            return self.talk(*ev, since="2026-03-01", until="2026-03-31")
        self.assertEqual(told(self.helper("Bash", "SubagentHandback", start="2026-02-27T10:00:00"), self.call("SendMessage", "2026-04-01T10:00:00Z")), 0)
        self.assertEqual(told(self.helper("Bash", "SubagentHandback", start="2026-02-28T23:58:30")), 1)      # sent out the day before
        self.assertEqual(told(self.helper("Bash", "say", start="2026-02-28T23:58:30")), 1)
        self.assertEqual(self.talk([dict(e, start=None) if e["k"] == "session" else e for e in self.helper("Bash", "SubagentHandback")]), 1)   # nobody knows when it was sent out
        self.assertEqual(told(self.helper("Bash", "say", "Bash", "say", start="2026-03-31T23:57:30")), 1)    # not done yet when it closes: what it said then was not the end

    def test_what_one_prompt_sets_in_motion(self):
        """Prompts can be known for longer than what the agents did with them: only months with both may be compared."""
        early = [prompt(at(f"2026-01-{d:02d}T10:00:00", 9 * i + i * i % 7 + d * d % 11), sid=f"e{d}") for d in range(2, 12) for i in range(5)]
        late = [e for d in range(2, 6) for e in day(d)] + [tool(at("2026-03-02T10:00:00", i), sid="s2") for i in range(200)]
        t = self.sound(make(early + late))["together"]
        self.assertEqual((t["per_prompt"], t["prompts"]), ({"tool_calls": 10.0, "from": "2026-03", "to": "2026-03"}, 70))
        self.assertIsNone(self.sound(make(early))["together"]["per_prompt"])

    def test_commits_month_by_month(self):
        def grown(days, **k):
            f = self.sound(make([], [commit(f"{d}T10:00:00+00:00", sha=f"{d}{i}") for d, n in days for i in range(n)], **k)); return f, f["growth"]
        f, g = grown([("2026-01-28", 1), ("2026-01-30", 1), ("2026-02-03", 4), ("2026-04-05", 12), ("2026-08-09", 40), ("2026-12-11", 10)], until="2026-12-20")
        self.assertEqual([m["commits"] for m in g["months"]], [2, 4, 0, 12, 0, 0, 0, 40, 0, 0, 0, 10])
        self.assertEqual(sum(m["commits"] for m in g["months"]), f["code"]["commits"])
        self.assertEqual([m["ym"] for m in g["months"] if m["partial"]], ["2026-12"])
        self.assertEqual((g["first"], g["peak"], g["times"]), ({"ym": "2026-02", "n": 4}, {"ym": "2026-08", "n": 40}, 10))   # three days in January are no month
        self.assertEqual(g["recent"], {"days": 90, "n": 10, "share": .15})
        _, g = grown([("2026-01-02", 3), ("2026-01-20", 3), ("2026-02-03", 16)], until="2026-02-28")
        self.assertEqual((g["first"]["n"], g["times"], g["recent"], g["months"][-1]["partial"]), (6, 2.7, None, False))      # all of it is recent: nothing to say
        self.assertEqual((g["weeks"][0], len(g["weeks"]), g["week"]), ({"from": "2025-12-29", "commits": 3}, 6, {"from": "2026-02-02", "n": 16}))   # Mondays
        f, g = grown([("2026-01-02", 3), ("2026-01-20", 5)])                                                                       # one month, but weeks to tell of
        self.assertEqual((f["have"]["growth"]["state"], g["times"], [w["commits"] for w in g["weeks"]], g["week"]["n"]), ("ok", None, [3, 0, 0, 5], 5))
        f, _ = grown([("2026-01-05", 3), ("2026-01-13", 3)])
        self.assertEqual(f["have"]["growth"]["state"], "none")                                                                     # two weeks are no story
        self.assertIsNone(grown([("2026-01-05", 3), ("2026-03-13", 3)])[1]["weeks"])                                                # three months are told by the month
        f = self.sound(make([], [commit("2026-01-31T23:30:00+00:00"), commit("2026-01-05T10:00:00+00:00", "b")], tz="Asia/Tokyo"))
        self.assertEqual([m["commits"] for m in f["growth"]["months"]], [1, 1])   # a month begins where the user lives

    def test_skills_of_ones_own(self):
        def c(day_, sha, *skills, **k):
            return commit(f"{day_}T10:00:00+00:00", sha=sha, skills=[{"id": i, "new": new, **more} for i, new, more in skills], **k)
        log = [c("2025-05-01", "a", ("old", 1, {})), c("2026-01-05", "b", ("tidy", 1, {"also": ["kit:tidy"]}), ("ship", 1, {})), c("2026-01-09", "c", ("tidy", 0, {})), c("2026-02-01", "d", ("old", 0, {})),
               c("2026-01-10", "e", ("tidy", 1, {}), proj="copy"),                                            # the same one in a second project
               c("2026-01-02", "f", ("theirs", 1, {}), aid="other", proj="team"), c("2026-01-20", "g", ("theirs", 1, {}), ("theirs", 0, {})),   # somebody else had it first
               c("2026-01-21", "h", ("found", 0, {})), c("2026-01-22", "i", ("heap", 1, {}), bulk=True)]      # never seen to begin; came with an import
        ev = day(2) + [dict(tool(at("2026-03-02T10:00:00", i)), skill=s) for i, s in enumerate(["tidy"] * 2 + ["kit:tidy", "old", "theirs", "other-kit:tidy"])]
        ev += [prompt(at("2026-03-02T12:00:00", 3 * i + i * i), skill=s) for i, s in enumerate(("ship", "clear", "tidy"))]
        f = self.sound(make(ev, log))
        self.assertEqual(f["skills"], {"made": 2, "revisions": 2, "runs": 6, "top": {"runs": 4, "name": None}, "names": None})
        self.assertEqual(self.sound(make([], log))["skills"]["runs"], None)       # no logs: how often they ran is unknown, not never
        self.assertEqual(self.sound(make(day(2), [commit("2026-01-05T10:00:00+00:00")]))["have"]["skills"]["state"], "none")

    def test_size(self):
        self.assertEqual(make(day(2))["size"], "tiny")
        self.assertEqual(make([p for d in range(1, 10) for p in day(d)])["size"], "light")


def sample(**over):
    """A full, unremarkable facts.json to bend into shape."""
    f = make([e for d in (2, 3, 4, 5, 9, 10) for e in day(d)] + [usage("2026-03-02T10:00:00Z", "r")], [commit("2026-03-02T10:00:00+00:00")])
    for path, v in over.items():
        *head, last = path.split("__")
        cur = f
        for p in head:
            cur = cur[int(p) if p.isdigit() else p]
        cur[last] = v
    return f


AGENT = {"id": "x", "days": 3, "share": .5}
# the least that earns each title, one figure at a time, and what is a little short of it
HOD = lambda a, h, rest: [h if i == a else rest if i == 14 else 0 for i in range(24)]
EARN = {
    "army": (dict(together__subagents=1000), dict(together__subagents=999)),
    "midnight": (dict(rhythm__hod=HOD(4, 3.0, 12.0)), dict(rhythm__hod=HOD(4, 3.0, 12.1)), dict(rhythm__hod=HOD(4, 2.9, 1.0)), dict(rhythm__hod=HOD(5, 3.0, 13.0)), dict(rhythm__hod=HOD(4, 99.9, 900.0))),
    "dawn": (dict(rhythm__hod=HOD(5, 3.0, 12.0)), dict(rhythm__hod=HOD(9, 30.0, 0)), dict(rhythm__hod=HOD(8, 3.0, 12.1))),
    "word": (dict(together__per_prompt={"tool_calls": 20.0, "from": "2026-03", "to": "2026-03"}, together__prompts=10), dict(together__per_prompt={"tool_calls": 19.9, "from": "2026-03", "to": "2026-03"}, together__prompts=10),
             dict(together__per_prompt={"tool_calls": 90.0, "from": "2026-03", "to": "2026-03"}, together__prompts=9)),
    "rain": (dict(span__streak={"n": 14}), dict(span__streak={"n": 13})),
    "everywhere": (dict(juggle__day_max={"n": 4, "date": "2026-03-02"}), dict(juggle__day_max={"n": 3, "date": "2026-03-02"})),
    "golden": (dict(code__launched=3), dict(code__launched=2)),
    "mastermind": (dict(together__longest_run_h=3.0), dict(together__longest_run_h=2.9)),
    "secret": (dict(skills__made=5), dict(skills__made=4)),
}


class Projects(Case):
    A = {"project_key": "p", "label": "Shop", "yours": True, "launch_signs": ["Vercel"]}

    def facts(self, projects, commits=None, **k):
        listing = []
        f = F.build({}, commits or [commit("2026-03-02T10:00:00+00:00", cc="fix")], since="2026-01-01", until="2026-12-31", tz="UTC",
                    projects=projects, listing=listing, **k)
        return self.sound(f)["code"], listing

    def test_one_sign_is_enough_and_siblings_are_one(self):
        c, names = self.facts([self.A, {**self.A, "project_key": "q", "label": "shop-dev", "launch_signs": []}, {**self.A, "project_key": "r", "label": "toy", "launch_signs": []}],
                              [commit("2026-03-02T10:00:00+00:00", sha=s, proj=s, cc="feat") for s in "pqr"])
        self.assertEqual((c["projects"], c["launched"], c["explorations"], c["features"], c["fixes"]), (2, 1, 1, 3, 0))
        self.assertEqual([n[:2] for n in names], [("Shop", True), ("toy", False)])

    def test_only_the_window_and_only_yours(self):
        far = {**self.A, "project_key": "gh:1", "label": "old", "createdAt": "2023-01-01T00:00:00Z", "pushedAt": "2024-01-01T00:00:00Z"}
        near = {**far, "project_key": "gh:2", "label": "new", "pushedAt": "2026-05-01T00:00:00Z"}
        c, _ = self.facts([self.A, far, near, {**self.A, "project_key": "z", "label": "untouched"}, {**self.A, "label": "theirs", "yours": False}])
        self.assertEqual((c["projects"], c["launched"]), (2, 2))

    def test_what_the_user_says_counts(self):
        c, _ = self.facts([{**self.A, "launch_signs": []}], confirmed=["shop", "a thing without a repository"])
        self.assertEqual((c["projects"], c["launched"], c["explorations"]), (2, 2, 0))

    def test_unknown_is_null(self):
        c, _ = self.facts(None, [commit("2026-03-02T10:00:00+00:00")])
        self.assertEqual([c[k] for k in ("projects", "launched", "fixes", "features", "prs")], [1, None, None, None, None])

    def test_pull_requests_of_another_window_are_ignored(self):
        got = {"opened": 9, "merged": 7, "closed": 2, "reviewed": 1, "since": "2026-01-01", "until": "2026-12-31"}
        self.assertEqual(self.facts([self.A], prs=got)[0]["prs"], {"opened": 9, "merged": 7, "reworked": None, "rounds": None})   # "closed" says too little about what came back, and reviews are about other people
        self.assertIsNone(self.facts([self.A], prs={**got, "since": None})[0]["prs"])

    def test_launch_signs(self):
        for names, want in ((["vercel.json"], True), (["src/a.py", "README.md"], False), ([".github/workflows/ci.yml"], False), (["templates/vercel.json"], False),
                            (["scripts/deploy.sh"], True), (["ios/fastlane/Fastfile"], True), (["Dockerfile", "compose.yml"], True)):
            self.assertEqual(bool(launch_signs(names, lambda n: "")), want, names)
        self.assertTrue(launch_signs([".github/workflows/ci.yml"], lambda n: "run: npm publish"))
        self.assertTrue(launch_signs(["package.json"], lambda n: '{"scripts": {"deploy": "x"}}'))


def open_lines(path):
    with open(path, encoding="utf-8") as fh:
        return fh.readlines()


class Words(Case):
    def test_nothing_pours_cold_water(self):
        said = " ".join(t[k] for t in R.TITLES for k in (1, 2, 5, 6)) + " ".join(m for b in R.BEST for m in b[2:]) + " ".join(m for e in R.EQUIVALENTS for m in e[5:7])
        self.assertNotRegex(said, re.compile(r"cache|re-?read|abandon|\bdead\b|closed|archiv|terminal|缓存|重读|墓|归档|已关闭|终端|小窗|烂尾", re.I))
        self.assertNotRegex(json.dumps(sample()), r"cache")

    def test_every_title_is_earned_by_what_it_says(self):
        self.assertEqual([t[0] for t in R.TITLES], list(EARN))
        self.assertEqual([t["id"] for t in R.titles(sample())], ["star"], "the sample has nothing that stands out, so each of these is earned by the one figure alone")
        for id_, (enough, *short) in EARN.items():
            t, star = R.titles(sample(**enough))
            self.assertEqual((t["id"], star["id"]), (id_, "star"))
            self.assertRegex(t["why_en"] + t["why_zh"], r"\d.*\d")
            for k in short:
                self.assertNotIn(id_, [t["id"] for t in R.titles(sample(**k))], (id_, k))

    def test_a_hundred_hours_after_midnight_count_whatever_their_share(self):
        self.assertEqual([t["id"] for t in R.titles(sample(rhythm__hod=HOD(4, 100.0, 900.0)))], ["midnight", "star"])

    def test_the_first_one_earned_is_the_title(self):
        everything = {k: v for enough, *_ in EARN.values() for k, v in enough.items()} | {"rhythm__hod": [3.0] * 24}
        self.assertEqual([t["id"] for t in R.titles(sample(**everything))], [*(i for i in EARN if i not in ("dawn",)), "star"])   # three hours at every hour of the clock: five hours of twenty-four are a fifth, four are not

    def test_the_line_says_what_was_counted(self):
        for over, zh, en in ((dict(together__subagents=1234), "派出子代理 1,234 次", "1,234 subagents deployed"), (dict(together__longest_run_h=4.4), "agent 连干 4.4 小时", "One agent, 4.4 hours nonstop"),
                             (dict(together__per_prompt={"tool_calls": 27.9, "from": "2026-03", "to": "2026-03"}, together__prompts=99), "每句话，agent 干 28 步", "28 tool calls per prompt")):
            t = R.titles(sample(**over))[0]
            self.assertEqual((t["why_zh"], t["why_en"]), (zh, en))
        blank = dict.fromkeys(("date", "commits", "subagents", "tokens", "tool_calls"))
        for day_, days, zh, en in ((dict(tokens=9245620, commits=6, tool_calls=88), 9, "一天 925 万 Token", "9.2 million tokens in one day"), (dict(tokens=99999, commits=6), 9, "一天 6 次提交", "6 commits in one day"),
                                   (dict(tool_calls=14, commits=1), 9, "一天 14 次工具调用", "14 tool calls in one day"), ({}, 2, "写代码 2 天", "2 days of coding"), ({}, 1, "写代码 1 天", "1 day of coding"), ({}, None, "", "")):
            t = R.titles(sample(day={**blank, **day_}, span__active_days=days))[-1]
            self.assertEqual((t["id"], t["why_zh"], t["why_en"]), ("star", zh, en))
        for n, zh, en in ((8412, "8,412", "8,412"), (12345, "1.2 万", "12,345"), (27777902, "2,778 万", "27.8 million"), (99999999, "1 亿", "100 million"), (115500000, "1.16 亿", "115.5 million"), (999960000, "10 亿", "1 billion"), (251.8e9, "2,518 亿", "251.8 billion")):
            self.assertEqual((R.amount(n, True), R.amount(n, False)), (zh, en))

    def test_nobody_goes_without_a_name(self):
        """Whoever they are: few days or many, one agent or several, no commits, no tokens. And it never sounds like a beginner's."""
        for agents in (["claude-code"], ["claude-code", "codex"], ["claude-code", "codex", "pi"], ["zcode"]):
            for days in ((2,), (2, 3), (2, 5, 9, 14, 20, 27), tuple(range(1, 28, 2))):
                for n in (3, 12):
                    ev = [e for i, d in enumerate(days) for e in day(d, n, src=agents[i % len(agents)])]
                    ev += [tool(at(f"2026-03-{d:02d}T10:00:00", 2 * k + 1), src=agents[i % len(agents)], sid=f"s{d}") for i, d in enumerate(days) for k in range(3 * n)]
                    t = self.sound(make(ev, since="2025-01-01"))["titles"][0]
                    self.assertRegex(t["why_en"] + t["why_zh"], r"\d.*\d", (agents, days, n, t))
        looks = "".join(open_lines(os.path.join(HERE, "..", "video", "fair", "looks.js")))
        for id_, *_, en, zh in R.TITLES:       # the fair shows the line for three seconds, and it has a sky for every name but the army's
            self.assertLessEqual((len(re.findall(r"[\u4e00-\u9fff]", zh)), len(en.split())), (7, 6), id_)
            self.assertTrue(id_ == "army" or re.search(rf"\b{id_}: {{", looks), id_)
        said = " ".join(str(t[k]) for t in [*R.TITLES, R.STAR] for k in (1, 2))
        self.assertEqual(said, said.upper()), self.assertNotRegex(said, PRODUCTS)
        self.assertNotRegex(said, r"小白|新手|初|刚|单|独角|LONE|ONLY|FIRST|NEW|ROOKIE|START")

    def test_the_body_and_the_clock_stay_out(self):
        """The film is about the agents. How long somebody sat there, how late, and on which weekday is not for the screen,
        and what is not in the data cannot get there. The hours of the day are kept for the soundtrack, and for two titles that are a compliment: midnight and dawn."""
        f = sample()
        self.assertEqual((set(f["rhythm"]), len(f["rhythm"]["hod"])), ({"hod"}, 24))
        self.assertEqual(set(f["time"]), {"hours", "hours_low", "hours_high", "agent_hours", "hours_told", "hours_all"})
        self.assertNotIn("busiest_day", f["span"])
        self.assertEqual([t[0] for t in R.TITLES if any(u.startswith(("rhythm", "time")) for u in t[3])], ["midnight", "dawn"])
        read = [b[0] for b in R.BEST] + [e[1] for e in R.EQUIVALENTS] + [u for m in R.MOMENTS for u in m[1]]
        self.assertEqual([u for u in read if u.startswith(("rhythm", "time"))], [])
        self.assertNotIn("tokens.total", [e[1] for e in R.EQUIVALENTS]), self.assertNotIn("tokens.out", [e[1] for e in R.EQUIVALENTS])
        said = " ".join(t[k] for t in R.TITLES if t[0] not in ("midnight", "dawn") for k in (1, 2, 5, 6))
        self.assertNotRegex(said, re.compile(r"all-?nighter|weekend|midnight|o'clock|a\.m\.|sitting|通宵|周末|熬夜|凌晨|半夜|久坐|小说|novel|starting month|where it (all )?(began|started)|起步", re.I))

    def test_comparisons_always_make_sense(self):
        limits = {e[0]: e for e in R.EQUIVALENTS}
        scale = [.17, .25, .5, 1, 2, 3, 5, 9, 15, 25, 40, 90, 200, 500, 1000, 3000, 9000, 25000, 60000]
        for h in scale:
            for k in (1, 30, 4000):
                f = copy.deepcopy(BASE)
                f["time"]["hours"], f["tokens"]["out"] = h, int(h * 900 * k)
                f["code"]["lines_added"], f["together"]["prompts"], f["together"]["sessions"] = int(h * k), int(h * 6) + 1, int(h) + 1
                got = R.equivalents(f)
                for e in got:
                    _, path, unit, lo, hi, *_ = limits[e["id"]]
                    self.assertTrue(1.5 <= lo <= e["value"] <= hi <= 1200, e)
                    self.assertAlmostEqual(e["value"], R.get(f, path) / unit, delta=.51 if e["value"] >= 10 else .051)
                    self.assertIn(R.num(e["value"]), e["en"]), self.assertIn(R.num(e["value"]), e["zh"])
                    self.assertRegex(e["zh"], r"[\u4e00-\u9fff]")

    def test_the_formulas(self):
        """The text of `how` is recomputed here by hand, so a wrong unit cannot hide."""
        f, seen = copy.deepcopy(BASE), {}
        for prompts, sessions, lines in ((360, 12, 10_000), (500, 1000, 400_000)):
            f["together"].update(prompts=prompts, sessions=sessions), f["code"].update(lines_added=lines)
            seen.update({(e["id"], prompts): e["value"] for e in R.equivalents(f)})
        want = {("chess", 360): 9, ("go-games", 500): 4, ("coffee-dates", 360): 12, ("buses", 500): 20, ("jumbo-jets", 500): 2.5,
                ("code-pages", 360): 200, ("doors", 360): 21, ("eiffel-towers", 500): 5.1}
        self.assertEqual({k: v for k, v in seen.items() if k in want}, want)

    def test_totals_of_two_records_are_never_divided(self):
        """How long the user's prompts are known for and how long the agents' work is are two different things (docs/METHODS.md, per_prompt)."""
        mine, theirs = {"together.prompts", "together.prompt_chars"}, {"together.tool_calls", "together.subagents", "together.compactions", "code.lines_added", "code.commits", "tokens.total", "tokens.out", "time.agent_hours"}
        for id_, uses in [(t[0], t[3]) for t in R.TITLES] + [(e[0], [e[1]]) for e in R.EQUIVALENTS]:
            self.assertFalse(set(uses) & mine and set(uses) & theirs, id_)

    def test_new_things_worth_a_scene(self):
        f = sample(juggle__days_2plus=6, juggle__active_days=9, together__agents_24h={"n": 14, "from": "2026-03-01", "to": "2026-03-02"}, team__handbacks=8, team__advice=3,
                   growth__times=6.0, growth__months=[{"ym": f"2026-0{i}", "commits": 4 * i, "partial": False} for i in range(1, 7)], growth__peak={"ym": "2026-06", "n": 24}, skills__made=4, skills__runs=60)
        got = {m["id"]: m for m in R.moments(f)}
        self.assertLessEqual({"projects", "crowd", "team", "growth", "skills"}, set(got))
        self.assertIn("24 hours", got["crowd"]["note"]), self.assertIn("subagents included", got["crowd"]["note"])
        self.assertFalse({"projects", "crowd", "team", "growth", "skills"} & {m["id"] for m in R.moments(make(day(2)))})
        week = lambda n: {m["id"]: m["note"] for m in R.moments(make([], [commit(f"2026-03-{d:02d}T10:00:00+00:00", sha=f"{d}{i}") for d, k in ((3, 1), (17, n)) for i in range(k)]))}
        self.assertIn("9 in the best one", week(9)["growth"]), self.assertNotIn("growth", week(4))

    def test_moments(self):
        self.assertTrue(8 <= len(R.MOMENTS) <= 20)
        f = sample()
        self.assertGreaterEqual(len(R.moments(f)), 4)
        self.assertEqual(R.moments(f), sorted(R.moments(f), key=lambda m: (-m["strength"], m["id"])))

    def test_colors_are_distinct_and_stable(self):
        colors = [c for _, c in F.AGENTS.values()] + F.SPARE_COLORS
        self.assertEqual(len(colors), len(set(colors)))
        rgb = [tuple(int(c[i:i + 2], 16) for i in (1, 3, 5)) for c in colors]
        for n, a in enumerate(rgb):
            for b in rgb[:n]:
                self.assertGreater(sum(abs(x - y) for x, y in zip(a, b)), 60, (a, b))


class Private(Case):
    def test_model_names(self):
        good = {"claude-sonnet-4-5-20250929": "Sonnet 4.5", "claude-3-5-haiku-20241022": "Haiku 3.5", "claude-opus-5": "Opus 5",
                "claude-opus-5-5[1m]": "Opus 5.5", "gpt-5.1-codex-max": "GPT-5.1 Codex Max", "gpt-5-2025-08-07": "GPT-5", "o3": "o3",
                "openrouter/deepseek/deepseek-v4-pro": "DeepSeek V4 Pro", "qwen3.7-max": "Qwen 3.7 Max", "kimi-k2.5": "Kimi K2.5",
                "gemini-3-pro-preview": "Gemini 3 Pro", "codex-auto-review": "Codex Auto Review"}
        for raw, want in good.items():
            self.assertEqual(F.model_label(raw), want)
        for raw in ("http://10.0.0.7:8080/v1/sam-private", "C:\\models\\sam", "sam@corp", "/Users/sam/m.gguf", "", None, "unknown", "gemini.corp.example"):
            self.assertRegex(F.model_label(raw), r"^(Other model|Gemini)$")
        f = self.sound(make([usage("2026-03-02T10:00:00Z", "r", model="llama-3-sam-corp.example/Users/sam@host")]))
        self.assertEqual(f["tokens"]["models"][0]["name"], "Other model")

    def test_the_check_itself(self):
        for bad in ("/Users/x", "C:\\x", "a@b.c", "built by Sam today"):
            f = copy.deepcopy(BASE)
            f["moments"].append({"note": bad})
            with self.assertRaises(F.PrivacyError):
                F.check_private(f, ["sam"])
        F.check_private(BASE, ["code", "pi", "light", "ok", "2026"])   # names that are also ordinary words here


class Identity(unittest.TestCase):
    def test_an_ending_is_all_that_is_kept_of_a_file_name(self):
        from vcw.collectors import collect_claude_code, collect_codex, collect_git, collect_opencode, collect_pi, collect_qoder
        for ext in (collect_claude_code.ext_of, collect_codex.ext_of, collect_opencode.ext_of, collect_pi.ext_of, collect_qoder.ext_of, collect_git.kept_ext):
            for path, want in (("/w/a/main.py", "py"), ("src/App.TSX", "tsx"), ("a/b.test.js", "js"), ("merger-with-globex-notes", ""), (".acme-secret-plan", ""), ("/w/.npmrc", ""),
                               ("report.confidential-client-name", ""), ("x.averyveryverylongending", ""), ("two words.for globex", "")):
                self.assertEqual(ext(path) or "", want, (ext.__module__, path))
        self.assertEqual(collect_git.kept_ext("a/Dockerfile"), "dockerfile")

    def test_no_password_stays_in_an_address(self):
        from vcw.collectors.collect_git import normalize_remote
        for url in ("https://github.com/a/b.git", "git@github.com:a/b.git", "ssh://git@github.com:22/a/b", "https://u:TOK@github.com/a/b", "HTTPS://u:TOK@github.com/a/b/", "https://me@corp.com:TOK@github.com/a/b.git",
                    "https://github.com/a/b.git?private_token=TOK", "https://github.com/a/b#TOK"):
            self.assertEqual(normalize_remote(url), "github.com/a/b", url)

    def test_people_called_claude(self):
        ids = {("Claude Dupont", "claude@dupont.fr"): 3, ("Claude", "noreply@anthropic.com"): 2, ("Devin Reyes", "devin@work.example"): 1}
        cls, _, _ = resolve_identities(ids, ["claude@dupont.fr"], ["Claude Dupont"], [], [], None, None, "")
        self.assertEqual([cls(*i) for i in ids], ["self", "agent:claude", "other"])
        cls, _, _ = resolve_identities(ids, ["devin@work.example"], ["Devin"], [], [], None, None, "")
        self.assertEqual(cls("Devin", "devin@work.example"), "self")
        for n, e in (("Claude Opus 5.6 (1M context)", "x@y.z"), ("copilot-swe-agent[bot]", ""), ("aider (gpt-4)", ""), ("Cursor Agent", "cursoragent@cursor.com")):
            self.assertIsNotNone(agent_identity(n, e), n)
        self.assertIsNone(agent_identity("Pi Patel", "pi@patel.example"))


def write(path, rows):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.writelines((r if isinstance(r, str) else json.dumps(r)) + "\n" for r in rows)


def claude_log(home, name, first, tokens_out):
    rows = []
    for i in range(4):
        t = at(first, 10 * i)
        rows += [{"type": "user", "timestamp": t, "sessionId": name, "cwd": "/w/x", "uuid": f"{name}u{i}", "message": {"role": "user", "content": "SECRET-TEXT"}},
                 {"type": "assistant", "timestamp": at(first, 10 * i + 1), "sessionId": name, "uuid": f"{name}a{i}", "requestId": f"{name}q{i}",
                  "message": {"id": f"{name}m{i}", "role": "assistant", "model": "claude-sonnet-5", "stop_reason": "end_turn", "content": [{"type": "text", "text": "ok"}],
                              "usage": {"input_tokens": 10, "output_tokens": tokens_out, "cache_read_input_tokens": 0, "cache_creation_input_tokens": 0}}}]
    rows.append({"type": "system", "subtype": "compact_boundary", "timestamp": at(first, 32), "sessionId": name, "cwd": "/w/x", "uuid": name + "c",
                 "content": "Conversation compacted", "compactMetadata": {"trigger": "auto", "preTokens": 160000, "postTokens": 9000}})
    rows.append({"type": "user", "isCompactSummary": True, "isVisibleInTranscriptOnly": True, "timestamp": at(first, 32), "sessionId": name, "cwd": "/w/x",
                 "uuid": name + "cs", "message": {"role": "user", "content": "SECRET-TEXT"}})   # the same compaction, logged a second time
    write(os.path.join(home, ".claude", "projects", "-w-x", name + ".jsonl"), rows)


def codex_log(home, name, first, end, **meta):
    """A thread that calls a tool every two minutes from `first` to `end` minutes after it."""
    line = lambda m, kind, payload: json.dumps({"timestamp": at(first, m), "type": kind, "payload": payload}, separators=(",", ":"))
    write(os.path.join(home, ".codex", "sessions", "2026", "03", "02", f"rollout-2026-03-02T10-00-00-{name}.jsonl"),
          [line(0, "session_meta", {"id": name, "cwd": "/w/x", "originator": "codex_cli_rs", "source": "cli", "cli_version": "0.90.0", **meta}),
           *(line(m, "event_msg", {"type": "item_completed", "turn_id": f"{name}t", "item": {"type": "CommandExecution", "command": "true"}}) for m in range(0, end + 1, 2))])


def fake_codex(path, asked):
    """An invented codex command for --codex-account: it writes down what it is asked, and answers with more than anybody should keep."""
    days = [{"startDate": "2026-02-01", "tokens": 7_000_000}, {"startDate": "2026-03-02", "tokens": 9_000_000}, {"startDate": "2025-06-01", "tokens": 4}, {"startDate": None, "tokens": 5}, {"startDate": "2026-03-03", "tokens": "many"}]
    got = {"dailyUsageBuckets": days, "summary": {"lifetimeTokens": 16_000_004, "longestRunningTurnSec": 90, "email": "sam@example.com"}, "accountId": "acct-SECRET-TEXT"}
    write(path, [f"#!{sys.executable}", "import json, os, sys", f"log = open({asked!r}, 'a')", "log.write(' '.join(sys.argv[1:]) + chr(10)); log.flush()", "how = os.environ.get('CODEX_IS', '')",
                 "if how == 'old': sys.exit(2)", "say = lambda m: print(m if isinstance(m, str) else json.dumps(m), flush=True)",
                 "for line in sys.stdin:", "    m = json.loads(line); log.write(m['method'] + chr(10)); log.flush()",
                 "    if m['method'] == 'initialize': say('a line that is no answer'); say({'method': 'some/notice', 'params': {}}); say({'id': m['id'], 'result': {}})",
                 "    elif m['method'] == 'account/usage/read' and how == 'signed out': say({'id': m['id'], 'error': {'message': 'sam@example.com is signed out'}})",
                 f"    elif m['method'] == 'account/usage/read': say({{'id': m['id'], 'result': json.loads({json.dumps(got)!r})}})"])
    os.chmod(path, 0o755)


def pi_log(home, name, first, out):
    write(os.path.join(home, ".pi", "agent", "sessions", "--w--", name + ".jsonl"),
          [{"type": "session", "id": name, "cwd": "/w", "version": 3, "timestamp": first},
           {"type": "message", "id": "1", "timestamp": at(first), "message": {"role": "user", "content": "SECRET-TEXT"}},
           {"type": "message", "id": "2", "timestamp": at(first, 1), "message": {
               "role": "assistant", "model": "deepseek-v4-pro", "responseId": name + "r", "content": [],
               "usage": {"input": 0, "output": out, "cacheRead": 0, "cacheWrite": 0, "totalTokens": out}}}])


class EndToEnd(Case):
    @classmethod
    def setUpClass(cls):
        cls.tmp = os.path.realpath(tempfile.mkdtemp(prefix="vcw-e2e-"))
        cls.home, cls.real = os.path.join(cls.tmp, "sam"), os.path.join(cls.tmp, "real")
        claude_log(cls.home, "s1", "2026-03-02T10:00:00", 100)
        claude_log(cls.home, "s0", "2025-03-02T10:00:00", 7)
        # the "real" user: other logs, reached through every override and through links planted in the sample home
        claude_log(cls.real, "leak", "2026-03-03T10:00:00", 999999)
        pi_log(cls.real, "leakpi", "2026-03-03T10:00:00", 999999)
        write(os.path.join(cls.real, ".zsh_history"), [": 1772000000:0;claude"])
        for p in (".gitconfig", "git/config"):   # the second is read through XDG_CONFIG_HOME
            write(os.path.join(cls.real, p), ["[user]", "email = real@example.com"])
        os.symlink(os.path.join(cls.real, ".claude", "projects", "-w-x", "leak.jsonl"),
                   os.path.join(cls.home, ".claude", "projects", "-w-x", "leak.jsonl"))
        os.symlink(os.path.join(cls.real, ".pi"), os.path.join(cls.home, ".pi"))
        cls.env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
        cls.env.update(HOME=cls.real, CLAUDE_CONFIG_DIR=cls.real + "/.claude", PI_CODING_AGENT_DIR=cls.real + "/.pi/agent",
                       HISTFILE=cls.real + "/.zsh_history", XDG_CONFIG_HOME=cls.real, USER="realuser", LOGNAME="realuser")
        cls.has_git = shutil.which("git") is not None
        if cls.has_git:
            for where, mail in ((cls.home, "sam@example.com"), (cls.real, "real@example.com")):
                repo = os.path.join(where, "code", "thing")
                os.makedirs(repo)
                write(os.path.join(where, ".gitconfig"), ["[user]", f"\temail = {mail}", "\tname = Claude Rivers"])
                write(os.path.join(repo, "a.py"), ["x = 1"] * 5)
                env = dict(cls.env, HOME=where, GIT_CONFIG_NOSYSTEM="1", GIT_AUTHOR_DATE="2026-03-02T10:00:00+0000", GIT_COMMITTER_DATE="2026-03-02T10:00:00+0000")
                env.pop("XDG_CONFIG_HOME")
                for args in (["init", "-q", "-b", "main"], ["add", "."], ["commit", "-qm", "feat: x"]):
                    subprocess.run(["git", "-C", repo, *args], env=env, check=True, capture_output=True)
            write(os.path.join(cls.home, "code", "linked", ".git"), [f"gitdir: {cls.real}/code/thing/.git"])

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def run_it(self, *args, work="w", env=None, cwd=None):
        return subprocess.run([sys.executable, RUN, *(["--work", os.path.join(self.tmp, work)] if work else []), *args], capture_output=True,
                              text=True, env=dict(self.env, **(env or {})), cwd=cwd or self.tmp)

    def facts(self, work="w"):
        with open(os.path.join(self.tmp, work, "facts.json"), encoding="utf-8") as f:
            return json.load(f)

    def test_home_is_airtight(self):
        trace = os.path.join(self.tmp, "trace.txt")
        r = self.run_it("--home", self.home, "--year", "2026", "--tz", "UTC", "--yes-scan", work="iso", env={"VCW_TRACE": trace})
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        f = self.sound(self.facts("iso"))
        self.assertEqual((f["tokens"]["out"], [a["id"] for a in f["agents"]]), (400, ["claude-code"]))
        self.assertEqual((f["together"]["prompts"], f["together"]["compactions"]), (4, 1))
        def rows(name):
            with gzip.open(os.path.join(self.tmp, "iso", "data", name, name + ".events.jsonl.gz".replace("events", "commits" if name == "git" else "events")), "rt") as fh:
                return [json.loads(line) for line in fh]
        self.assertEqual((rows("shellhist"), rows("pi")), ([], []))
        self.assertEqual([r for r in rows("claude-code") if "leak" in json.dumps(r)], [])
        if self.has_git:
            self.assertEqual((f["code"]["commits"], f["code"]["lines_added"], len(rows("git"))), (1, 5, 1))
            with open(os.path.join(self.tmp, "iso", "data", "git", "git.meta.json"), encoding="utf-8") as fh:
                self.assertNotIn("real@example.com", fh.read())
        with open(trace, encoding="utf-8") as fh:
            seen = {line.rstrip("\n").split("\t")[1] for line in fh}
        self.assertFalse([p for p in seen if p.startswith(self.real)])
        listed = json.loads(self.run_it("--discover", "--json", "--home", self.home, work=None).stdout)
        self.assertEqual(listed["overrides"], {})
        roots = [x["path"] for x in listed["locations"] if x["tool"] != "git"]
        repos = [os.path.join(self.home, "code"), self.home + "/Documents"]
        for p in sorted(seen):   # all that was opened in the home folder had been announced
            if p.startswith(self.home + os.sep) and not any(p.startswith(q) for q in repos):
                stem = [q.split("*")[0] for q in roots]
                self.assertTrue(any(p.startswith(q) or q.startswith(p) for q in stem) or "/." not in p[len(self.home):], p)
        for word in ("SECRET-TEXT", "realuser", "/w/x"):
            self.assertNotIn(word, json.dumps(f))

    def test_a_link_that_cannot_be_looked_at_is_not_followed(self):
        """The system may fail to say, once, that a file is a link; Python then takes it for a plain file inside the folder."""
        link = os.path.join(self.home, ".claude", "projects", "-w-x", "leak.jsonl")
        code = f"""
import os, sys
real, failed = os.lstat, []
def lstat(p, **k):
    if p == {link!r} and not failed:
        failed.append(p)
        raise PermissionError(1, 'Operation not permitted', p)
    return real(p, **k)
os.lstat = lstat
import vcw
try:
    print('READ', open({link!r}).read(5))
except PermissionError as e:
    print('refused', bool(failed))
"""
        r = subprocess.run([sys.executable, "-c", code], capture_output=True, text=True, env=dict(self.env, VCW_ONLY=self.home, PYTHONPATH=os.path.join(SKILL, "scripts")))
        self.assertEqual(r.stdout.strip(), "refused True", r.stderr)

    def test_consent_and_arguments(self):
        for args, code, text in (
                (["--home", self.home, "--career"], 3, "--yes-scan"), (["--home", self.home, "--yes-scan", "--tz", "UTC"], 2, "ask the user which period"),
                (["--year", "2026", "--career"], 2, "exactly one"), (["--since", "2026-02-30"], 2, "not a date"),
                (["--since", "2026-03-01", "--until", "2026-02-01"], 2, "after it ends"), (["--until", "2026-02-01"], 2, "--since"),
                (["--career", "--sources", "codex,cursr"], 2, "cursr"), (["--career", "--tz", "Mars/Base"], 2, "time zone"),
                (["--career", "--skip-collect", "--tz", "UTC"], 1, "never collected")):
            r = self.run_it(*args, work="args")
            self.assertEqual(r.returncode, code, (args, r.stderr))
            self.assertIn(text, r.stderr)
        self.assertFalse(os.path.exists(os.path.join(self.tmp, "args", "data", "claude-code")))

    def test_the_time_zone_is_the_machines_unless_the_user_says_another(self):
        for tz, want in (("Asia/Kolkata", "Asia/Kolkata"), ("Mars/Base", None), (None, None)):
            env = {k: v for k, v in self.env.items() if k != "TZ"}
            r = subprocess.run([sys.executable, RUN, "--home", self.home, "--discover"], capture_output=True, text=True, env=dict(env, **({"TZ": tz} if tz else {})))
            got = re.search(r"in one time zone: (\S+), which this machine is set to", r.stdout)[1]
            self.assertEqual(got, want or got)
            self.assertNotEqual(got, "Mars/Base")
            F.named_tz(got)
        for said, want in (([], "America/New_York"), (["--tz", "Asia/Tokyo"], "Asia/Tokyo")):
            r = self.run_it("--home", self.home, "--career", "--yes-scan", "--sources", "claude-code", *said, work="tz", env={"TZ": "America/New_York"})
            self.assertEqual((r.returncode, self.facts("tz")["tz"]), (0, want), r.stdout + r.stderr)

    def test_review_threads_however_codex_marks_them(self):
        """The thread's source and the kind of subagent both say it; either one is enough."""
        home, ids = os.path.join(self.tmp, "reviewed"), [f"0000000{i}-0000-7000-8000-000000000000" for i in range(4)]
        for i, meta in enumerate(({}, {"source": {"subagent": {"thread_spawn": {"parent_thread_id": ids[0], "depth": 1}}}},
                                  {"source": {"subagent": {"other": "guardian"}}}, {"source": {"subagent": {"other": "guardian"}}, "thread_source": "guardian_review"})):
            codex_log(home, ids[i], "2026-03-02T10:00:00", 40, **meta)
        r = self.run_it("--home", home, "--year", "2026", "--yes-scan", "--sources", "codex", "--tz", "UTC", work="reviewed")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        f = self.facts("reviewed")["together"]
        self.assertEqual((f["subagents"], f["peak"], f["sessions"]), (1, 2, 1))

    def test_what_agents_say_in_logs_that_are_there_twice(self):
        """One task, a report, two messages and one that failed in Claude Code, each log in a backup as well; a task, two reports and a message in Codex; a task and a report in Pi."""
        home, ids = os.path.join(self.tmp, "talking"), [f"0000000{i}-0000-7000-8000-000000000000" for i in range(3)]
        def claude(sid, sub, *steps):
            rows = [{"type": "user", "timestamp": at("2026-03-02T10:00:00"), "sessionId": "s1", "isSidechain": sub, "cwd": "/w/x", "uuid": sid + "u", "message": {"role": "user", "content": "SECRET-TEXT"}}]
            for i, (name, result) in enumerate(steps, 1):
                rows += [{"type": "assistant", "timestamp": at("2026-03-02T10:00:00", i), "sessionId": "s1", "isSidechain": sub, "uuid": f"{sid}a{i}", "message": {
                              "id": f"{sid}m{i}", "role": "assistant", "model": "claude-sonnet-5", "stop_reason": "tool_use", "content": [{"type": "tool_use", "id": f"{sid}t{i}", "name": name, "input": {"message": "SECRET-TEXT"}}],
                              "usage": {"input_tokens": 10, "output_tokens": 5}}},
                         {"type": "user", "timestamp": at("2026-03-02T10:00:00", i + .5), "sessionId": "s1", "isSidechain": sub, "uuid": f"{sid}r{i}", "toolUseResult": result,
                          "message": {"role": "user", "content": [{"type": "tool_result", "tool_use_id": f"{sid}t{i}", "content": "SECRET-TEXT"}]}}]
            return rows
        item = lambda m, sid, **k: json.dumps({"timestamp": at("2026-03-02T10:00:00", m), "type": "event_msg", "payload": k if "item" not in k else {"type": "item_completed", **k}}, separators=(",", ":"))
        act = lambda m, kind: item(m, 0, item={"type": "SubAgentActivity", "id": f"i{m}", "kind": kind, "agent_thread_id": ids[1], "agent_path": "/root/SECRET-TEXT"})
        send = lambda m, status: item(m, 0, item={"type": "McpToolCall", "id": f"i{m}", "server": "codex_app", "tool": "send_message_to_thread", "status": status, "arguments": {"prompt": "SECRET-TEXT"}})
        for where in (".claude", "backup/.claude"):
            box = os.path.join(home, where, "projects", "-w-x")
            write(os.path.join(box, "s1.jsonl"), claude("s1", False, ("Agent", {"status": "async_launched"}), ("SendMessage", {"success": True}), ("SendMessage", {"success": True}), ("SendMessage", {"success": False})))
            write(os.path.join(box, "s1", "subagents", "agent-a1.jsonl"), claude("a1", True, ("Bash", {}), ("SubagentHandback", None)))
        for i, (meta, rows) in enumerate((({}, [act(1, "started"), act(3, "completed"), act(4, "interacted"), act(6, "completed"), send(7, "failed")]),
                                          ({"source": {"subagent": {"thread_spawn": {"parent_thread_id": ids[0], "depth": 1}}}, "thread_source": "subagent"}, [item(3, 1, type="task_complete"), item(6, 1, type="task_complete"), item(8, 1, type="turn_aborted")]))):
            codex_log(home, ids[i], "2026-03-02T10:00:00", 8, **meta)
            log = os.path.join(home, ".codex", "sessions", "2026", "03", "02", f"rollout-2026-03-02T10-00-00-{ids[i]}.jsonl")
            with open(log, "a", encoding="utf-8") as fh:
                fh.writelines(r + "\n" for r in rows)
            os.makedirs(os.path.join(home, ".codex", "archived_sessions"), exist_ok=True)
            shutil.copy(log, os.path.join(home, ".codex", "archived_sessions"))
        say = lambda i, m, role, **k: {"type": "message", "id": str(i), "timestamp": at("2026-03-02T10:00:00", m), "message": {"role": role, "content": [], **k}}
        reply = lambda i, m: say(i, m, "assistant", model="deepseek-v4-pro", stopReason="stop", responseId=f"r{m}", usage={"input": 1, "output": 5, "totalTokens": 6})
        sends = say(2, 1, "assistant", model="deepseek-v4-pro", stopReason="toolUse", responseId="r0", usage={"input": 1, "output": 5, "totalTokens": 6})
        sends["message"]["content"] = [{"type": "toolCall", "id": "c1", "name": "subagent", "arguments": {"task": "SECRET-TEXT"}}]
        for name, begun, rows, more in (("p1", 0, [say(1, 0, "user"), sends, reply(3, 4)], {}), ("run", 2, [say(1, 2, "user"), reply(2, 3)], {"parentSession": "p1"}),
                                        ("fork", 5, [say(1, 0, "user"), reply(2, 1), say(3, 6, "user"), reply(4, 7)], {"parentSession": "p1"})):   # the person went back to an earlier point: no subagent
            write(os.path.join(home, ".pi", "agent", "sessions", "--w--", name + ".jsonl"), [{"type": "session", "id": name, "cwd": "/w", "version": 3, "timestamp": at("2026-03-02T10:00:00", begun), **more}, *rows])
        for tools, n in (("claude-code", 1 + 1 + 2), ("codex", 1 + 2 + 1), ("pi", 1 + 1), ("claude-code,codex,pi", 10)):
            r = self.run_it("--home", home, "--year", "2026", "--yes-scan", "--sources", tools, "--tz", "UTC", "--root", os.path.join(home, "backup"), work="talking")
            self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
            self.assertEqual(self.facts("talking")["team"]["talk"], n, tools)

    def test_what_codex_keeps_in_its_database_says_which_kind_it_was(self):
        """For a thread whose log is gone. A turn that failed or was stopped brought no report."""
        from vcw.collectors.collect_codex import history_db_backfill
        with tempfile.TemporaryDirectory() as d:
            c = sqlite3.connect(os.path.join(d, "thread_history_1.sqlite"))
            c.execute("create table thread_turns (thread_id, turn_id, started_at, completed_at, duration_ms, status)")
            c.execute("create table thread_items (thread_id, item_type, created_at_ms, item_json)")
            c.executemany("insert into thread_turns values ('t', ?, 1772445600, 1772445660, 9, ?)", [("1", "completed"), ("2", "interrupted"), ("3", "failed")])
            c.executemany("insert into thread_items values ('t', ?, 1772445600000, ?)", [(k, json.dumps(j)) for k, j in (
                ("subAgentActivity", {"kind": "interacted", "agentPath": "SECRET-TEXT"}), ("subAgentActivity", {"kind": "started"}), ("subAgentActivity", {}), ("collabAgentToolCall", {"tool": "wait", "status": "completed"}))])
            c.commit(), c.close()
            out = []
            history_db_backfill(d, {"t": {"thread_source": "subagent"}}, ["t"], out, Counter())
        self.assertEqual([e["tool"] for e in out if e["what"] == "tool_call"], ["subagent:interacted", "subagent:started", "subagent", "collab:wait"])
        self.assertEqual([(e.get("aborted"), e.get("failed")) for e in out if e["what"] == "turn_end"], [(None, None), (True, None), (None, True)])
        self.assertNotIn("SECRET-TEXT", json.dumps(out))

    def test_a_night_in_the_daytime_is_worth_a_question(self):
        """238 prompts between 09:00 and 02:00 in Tokyo, counted there and in New York."""
        home = os.path.join(self.tmp, "owl")
        rows = [{"type": "user", "timestamp": at(f"2026-03-{d:02d}T{h:02d}:{(d * 7 + h * h * 11) % 60:02d}:00+09:00"), "sessionId": "o", "cwd": "/w/x", "uuid": f"{d}-{h}",
                 "message": {"role": "user", "content": "SECRET-TEXT"}} for d in range(1, 15) for h in [0, 1, *range(9, 24)]]
        write(os.path.join(home, ".claude", "projects", "-w-x", "o.jsonl"), rows)
        for tz, asks in (("Asia/Tokyo", False), ("America/New_York", True)):
            r = self.run_it("--home", home, "--year", "2026", "--yes-scan", "--sources", "claude-code", "--tz", tz, work="owl")
            self.assertEqual((r.returncode, "Check the time zone" in r.stdout), (0, asks), r.stdout + r.stderr)
            if asks:   # a guess from when they sleep, so a few hours either way
                self.assertLessEqual(abs(int(re.search(r"around UTC([+-]\d+)", r.stdout)[1]) - 9), 2)
            self.assertEqual(self.facts("owl")["tz"], tz)   # it asks, it does not decide

    def test_failures_stop_the_run(self):
        base = ["--home", self.home, "--career", "--tz", "UTC", "--yes-scan"]
        self.assertEqual(self.run_it(*base, "--sources", "claude-code", work="fail").returncode, 0)
        # a copy of the program whose Pi reader breaks
        broken = os.path.join(self.tmp, "broken")
        shutil.copytree(SKILL, broken, ignore=shutil.ignore_patterns("tests", "video", "__pycache__"))
        write(os.path.join(broken, "scripts", "vcw", "collectors", "collect_pi.py"), ["raise SystemExit('disk on fire')"])
        r = subprocess.run([sys.executable, broken + "/scripts/vcw/run.py", *base, "--sources", "claude-code,pi", "--work", self.tmp + "/fail"],
                           capture_output=True, text=True, env=self.env)
        self.assertEqual(r.returncode, 1)
        self.assertIn("disk on fire", r.stdout)
        self.assertIn("could not read Pi, so nothing was counted", r.stderr)
        self.assertNotIn("counting ...", r.stdout)
        self.assertNotIn("Traceback", r.stdout + r.stderr)
        for name in ("facts.json", "data/stats.json"):
            self.assertFalse(os.path.exists(os.path.join(self.tmp, "fail", name)))
        r = self.run_it("--home", self.home, "--year", "2099", "--tz", "UTC", "--yes-scan", work="fail")
        self.assertEqual((r.returncode, "after it ends" in r.stderr), (2, True))

    def test_no_git_on_this_machine(self):
        r = self.run_it("--home", self.home, "--career", "--tz", "UTC", "--yes-scan", work="nogit", env={"PATH": self.tmp})
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertEqual(self.facts("nogit")["have"]["code"], {"state": "none", "why": "Git is not installed"})

    def test_folder_to_save_in(self):
        """In the downloads if there are any, and never one that is there already: two agents may be asked for a film in the same minute."""
        import datetime as dt
        from vcw import run
        now = dt.datetime(2026, 12, 30, 3, 35)
        with tempfile.TemporaryDirectory() as home:
            self.assertEqual(run.folder(home, now), os.path.join(home, "vibe-coding-wrapped-2026-12-30-0335"))
            down = os.path.join(home, "Downloads", "vibe-coding-wrapped-2026-12-30-0335")
            os.mkdir(os.path.dirname(down))
            self.assertEqual(run.folder(home, now), down)
            os.mkdir(down), os.mkdir(down + "-2")
            self.assertEqual(run.folder(home, now), down + "-3")

    def test_not_inside_a_git_repository(self):
        """What is in `data` would go along with the next `git add .`. Where git does not look, it may be: a folder it ignores, and a home folder that is a repository for the dotfiles."""
        if not self.has_git:
            return
        home, go = os.path.join(self.tmp, "dots"), lambda *a: subprocess.run(["git", *a], env=self.env, check=True, capture_output=True, text=True).stdout
        claude_log(home, "s1", "2026-03-02T10:00:00", 100)
        mine, repo = ["--home", home, "--career", "--yes-scan", "--sources", "claude-code", "--tz", "UTC"], os.path.join(self.tmp, "some repo")
        go("init", "-q", repo), write(os.path.join(repo, ".gitignore"), ["private/"])
        r = self.run_it(*mine, work="some repo/films/mine")
        self.assertEqual((r.returncode, "inside the Git repository" in r.stderr, repo in r.stderr), (1, True, True), r.stdout + r.stderr)
        self.assertFalse(os.path.exists(os.path.join(repo, "films")))
        self.assertEqual(self.run_it(*mine, work="some repo").returncode, 1)
        r = self.run_it(*mine, work="some repo/private/mine")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        go("init", "-q", home)
        r = self.run_it(*mine, work="dots/Downloads/mine")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertNotIn("Downloads/mine/data", go("-C", home, "status", "--short", "-uall"))      # even there nothing private is offered to git

    def test_not_inside_this_skill(self):
        copy = os.path.join(self.tmp, "installed", "vibe-coding-wrapped")
        shutil.copytree(SKILL, copy, ignore=shutil.ignore_patterns("tests", "video", "__pycache__"))
        r = subprocess.run([sys.executable, copy + "/scripts/vcw/run.py", "--home", self.home, "--career", "--tz", "UTC", "--yes-scan", "--work", copy + "/film"], capture_output=True, text=True, env=self.env)
        self.assertEqual((r.returncode, "folder of this skill" in r.stderr, os.path.exists(copy + "/film")), (1, True, False), r.stdout + r.stderr)

    def test_a_period_with_nothing_in_it(self):
        r = self.run_it("--home", self.home, "--year", "2019", "--tz", "UTC", "--yes-scan", work="empty")
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertRegex(r.stderr, r"(?s)nothing .*2019-01-01 to 2019-12-31.*2025-03-02.*another period")       # and from when on there is something
        self.assertNotIn("Title", r.stdout)
        self.assertFalse(os.path.exists(os.path.join(self.tmp, "empty", "facts.json")))
        r = self.run_it("--home", self.home, "--year", "2026", "--tz", "UTC", "--skip-collect", work="empty")        # nothing has to be read again
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)

    def test_the_copy_of_this_skill_is_nobodys_work(self):
        if not self.has_git:
            return
        home = os.path.join(self.tmp, "fresh")
        claude_log(home, "s1", "2026-03-02T10:00:00", 100), write(os.path.join(home, ".gitconfig"), ["[user]", "\temail = new@example.com", "\tname = New Here"])
        def repo(path, mail, *files):
            for name in files:
                write(os.path.join(path, name), ["x"])
            env = dict(self.env, HOME=home, GIT_CONFIG_NOSYSTEM="1", GIT_AUTHOR_DATE="2026-03-02T10:00:00+0000", GIT_COMMITTER_DATE="2026-03-02T10:00:00+0000")
            env.pop("XDG_CONFIG_HOME")
            for args in (["init", "-q", "-b", "main"], ["add", "."], ["-c", f"user.name={mail.split('@')[0]}", "-c", f"user.email={mail}", "commit", "-qm", "feat: x"]):
                subprocess.run(["git", "-C", path, *args], env=env, check=True, capture_output=True)
        why = lambda: self.facts("fresh")["have"]["code"]["why"]
        args = ["--home", home, "--career", "--tz", "UTC", "--yes-scan", "--sources", "claude-code,git"]
        skill = os.path.join(home, ".agents", "skills", "vibe-coding-wrapped")
        repo(skill, "author@example.org", "SKILL.md", "scripts/vcw/run.py")
        r = self.run_it(*args, work="fresh")
        self.assertEqual((r.returncode, why()), (0, "no commits by you in this window"), r.stdout + r.stderr)
        repo(os.path.join(home, "code", "borrowed"), "author@example.org", "a.py")               # any other repository is still said
        self.assertEqual((self.run_it(*args, work="fresh").returncode, why()), (0, "no commits by you in this window, only 1 by other names"))
        write(os.path.join(skill, "mine.py"), ["y"]), repo(skill, "new@example.com")              # whoever works on it has their commits counted
        self.assertEqual((self.run_it(*args, work="fresh").returncode, self.facts("fresh")["code"]["commits"]), (0, 1))

    def test_somebody_elses_folder_is_left_alone(self):
        """The user may name a folder that is in use. Nothing of theirs is replaced or deleted, and a folder of ours is known again."""
        mine = ["--home", self.home, "--year", "2026", "--yes-scan", "--sources", "claude-code", "--tz", "UTC"]
        for n, theirs in enumerate((("data/pi/a.csv", "data/notes.json"), ("facts.json",))):
            for name in theirs:
                write(os.path.join(self.tmp, f"used{n}", name), ["theirs"])
            r = self.run_it(*mine, work=f"used{n}")
            self.assertEqual((r.returncode, "another folder" in r.stderr), (1, True), r.stdout + r.stderr)
            self.assertEqual(sorted(os.path.relpath(os.path.join(d, f), os.path.join(self.tmp, f"used{n}")) for d, _, fs in os.walk(os.path.join(self.tmp, f"used{n}")) for f in fs), sorted(theirs))
        near = {"tmp/draft.txt", "stats.json", "run.log", "film.mov"}       # names a run used to take for its own
        for name in near:
            write(os.path.join(self.tmp, "shared", name), ["theirs"])
        for _ in range(2):
            r = self.run_it(*mine, work="shared")
            self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        for name in near:
            with open(os.path.join(self.tmp, "shared", name), encoding="utf-8") as f:
                self.assertIn("theirs", f.read(), name)
        self.assertEqual(set(os.listdir(os.path.join(self.tmp, "shared"))), {n.split("/")[0] for n in near} | {"data", "facts.json"})   # all that is private is in data
        self.assertFalse(os.path.exists(os.path.join(self.tmp, "shared", "data", ".tmp")))
        os.remove(os.path.join(self.tmp, "shared", "data", ".vcw"))         # counted by a version that left no mark
        self.assertEqual(self.run_it(*mine, "--skip-collect", work="shared").returncode, 0)

    def test_discover_lists_everything(self):
        told = self.run_it("--discover", work=None).stdout
        self.assertRegex(told, r"(?s)^Would be read.*Git.*~")
        d = json.loads(self.run_it("--discover", "--json", work=None).stdout)
        for x in d["locations"]:
            self.assertEqual(x["path"].replace(d["home"], "~", 1) in told, x["exists"] or any(y["exists"] and y["path"].startswith(x["path"]) for y in d["locations"]), x)
        text = "\n".join(x["path"] for x in d["locations"])
        self.assertTrue(d["machine_tz"])
        self.assertIn("vibe-coding-wrapped-", os.path.basename(d["work"]))
        self.assertIn("Where to save it", told)
        for part in ("Application Support/Claude", "state_*.sqlite", ".qoder-cli", "fish_history", "Documents"):
            self.assertIn(part, text)
        self.assertEqual(set(d["overrides"]), {"CLAUDE_CONFIG_DIR", "PI_CODING_AGENT_DIR", "HISTFILE", "XDG_CONFIG_HOME"})
        self.assertEqual({x["tool"] for x in d["locations"]}, set(S.NAMES))
        for x in d["locations"]:
            self.assertTrue({"tool", "path", "exists"} <= set(x))

    def test_sources_roots_and_stale_files(self):
        backup = os.path.join(self.tmp, "backup")
        pi_log(backup, "old", "2026-03-04T10:00:00", 50)
        claude_log(backup, "s9", "2026-03-05T10:00:00", 1)
        # chats with claude.ai or ChatGPT are not a tool: an unpacked export and what the desktop app keeps add no agent, no day and no earlier start
        chat = [json.dumps([{"uuid": "c1", "name": "hello", "created_at": "2024-01-02T10:00:00Z", "chat_messages": [{"sender": "human", "text": "hi", "created_at": "2024-01-02T10:00:00Z"}]}])]
        for d in (backup, os.path.join(backup, "chat-export"), os.path.join(self.home, "Library", "Application Support", "Claude")):
            for name in ("conversations.json", "projects.json", "users.json", "chat.html", os.path.join("IndexedDB", "https_claude.ai_0.indexeddb.leveldb", "000003.log")):
                write(os.path.join(d, name), chat)
        base = ["--home", self.home, "--career", "--tz", "UTC"]
        r = self.run_it(*base, "--yes-scan", "--sources", "claude-code,pi,codex", "--root", "backup", work="roots")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        f = self.sound(self.facts("roots"))
        self.assertEqual({a["id"]: a["tokens"] for a in f["agents"]}, {"claude-code": 12 * 10 + 400 + 28 + 4, "pi": 50})
        self.assertEqual((f["window"]["since"], f["have"]["code"]["state"]), ("2025-03-02", "none"))
        r = self.run_it(*base, "--skip-collect", "--sources", "pi", work="roots")
        self.assertEqual([a["id"] for a in self.facts("roots")["agents"]], ["pi"])
        # a step that fails: readable line, exit 1, and last time's numbers are gone
        bad = os.path.join(self.tmp, "roots", "data", "pi", "pi.backfill.json")
        write(bad, ["not json"])
        r = self.run_it(*base, "--skip-collect", work="roots")
        os.remove(bad)
        self.assertEqual(r.returncode, 1)
        self.assertIn("FAILED: counting failed", r.stderr)
        self.assertFalse(os.path.exists(os.path.join(self.tmp, "roots", "facts.json")))
        shutil.rmtree(os.path.join(self.home, ".hermes"), ignore_errors=True)
        write(os.path.join(self.home, ".zcode", "cli", "db", "db.sqlite"), ["broken"])
        try:
            r = self.run_it(*base, "--yes-scan", "--sources", "zcode,claude-code", work="roots")
            self.assertEqual(r.returncode, 0, r.stdout + r.stderr)   # an unreadable database is an empty one
        finally:
            shutil.rmtree(os.path.join(self.home, ".zcode"))

    def test_own_skills(self):
        """From real repositories and a real log: which are the user's own, how often they ran, and no name in the film's data unless the user ticked it."""
        if not self.has_git:
            self.skipTest("needs git")
        home = os.path.join(self.tmp, "smith"); repo = os.path.join(home, "code", "desk")
        write(os.path.join(home, ".gitconfig"), ["[user]", "\temail = smith@example.com", "\tname = Robin Smith"])
        os.makedirs(repo)
        def save(n, files, who="Robin Smith <smith@example.com>"):
            for name, text in files.items():
                write(os.path.join(repo, name), [text])
            when = f"2026-03-{n:02d}T10:00:00+0000"
            env = dict(self.env, HOME=home, GIT_CONFIG_NOSYSTEM="1", GIT_AUTHOR_DATE=when, GIT_COMMITTER_DATE=when)
            env.pop("XDG_CONFIG_HOME")
            for args in ([["init", "-q", "-b", "main"]] if n == 1 else []) + [["add", "-A", "-f"], ["commit", "-qm", "x", "--author", who]]:
                subprocess.run(["git", "-C", repo, *args], env=env, check=True, capture_output=True)
        save(1, {".claude/skills/tidyroom/SKILL.md": "a", ".claude/skills/tidyroom/notes.md": "a", "README.md": "a"})
        save(2, {".claude/skills/tidyroom/SKILL.md": "b", ".codex/skills/tidyroom/SKILL.md": "b"})
        save(3, {".claude/commands/ops/shipitnow.md": "a"})
        save(4, {".claude/skills/boughtone/SKILL.md": "a", "skills-lock.json": "{}"})
        save(5, {"node_modules/kit/skills/vendored/SKILL.md": "a", "tests/fixtures/fakeone/SKILL.md": "a"})
        save(6, {".claude/skills/theirsnotmine/SKILL.md": "a"}, who="Somebody Else <else@example.com>")
        claude_log(home, "k1", "2026-03-10T10:00:00", 5)
        calls = [{"type": "tool_use", "id": f"t{i}", "name": "Skill", "input": {"skill": s, "args": "SECRET-TEXT"}} for i, s in enumerate(("tidyroom", "tidyroom", "kit:tidyroom", "boughtone"))]
        rows = [{"type": "assistant", "timestamp": "2026-03-10T11:00:00Z", "sessionId": "k2", "uuid": "z", "requestId": "z", "message": {"id": "z", "role": "assistant", "model": "claude-sonnet-5", "content": calls}}]
        rows += [{"type": "user", "timestamp": at("2026-03-10T11:05:00", 7 * i + i * i), "sessionId": "k2", "cwd": "/w/x", "uuid": f"y{i}", "message": {"role": "user", "content": c}, **({"origin": {"kind": "human"}} if i < 2 else {})} for i, c in enumerate(
            ("<command-message>shipitnow</command-message>\n<command-name>/ops:shipitnow</command-name>\n<command-args>SECRET-TEXT</command-args>", "<command-name>/clear</command-name>",
             "<command-message>tidyroom</command-message>\n<command-name>tidyroom</command-name>"))]   # the client loading what the agent called: no second run
        write(os.path.join(home, ".claude", "projects", "-w-x", "k2.jsonl"), rows)
        r = self.run_it("--home", home, "--year", "2026", "--tz", "UTC", "--yes-scan", work="sk1")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertEqual(self.sound(self.facts("sk1"))["skills"], {"made": 2, "revisions": 1, "runs": 3, "top": {"runs": 2, "name": None}, "names": None})
        kept = {}
        for folder, _, files in os.walk(os.path.join(self.tmp, "sk1")):
            for name in files:
                fp = os.path.join(folder, name)
                with (gzip.open if name.endswith(".gz") else open)(fp, "rt", encoding="utf-8") as fh:
                    kept[name] = fh.read()
        for word in ("tidyroom", "shipitnow"):        # their own names wait in the private folder for the user's word, and go nowhere else
            self.assertIn(word, kept["ask.txt"]), self.assertNotIn(word, kept["facts.json"] + kept["stats.json"] + kept["run.log"] + r.stdout, word)
        for word in ("boughtone", "theirsnotmine"):
            self.assertNotIn(word, kept["ask.txt"] + kept["names.json"] + kept["facts.json"] + r.stdout, word)
        self.assertNotIn("SECRET-TEXT", "".join(kept.values()))
        r = self.run_it("--home", home, "--year", "2026", "--tz", "UTC", "--skip-collect", "--show-skill", "tidyroom", work="sk1")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        got = self.sound(self.facts("sk1"))["skills"]
        self.assertEqual((got["top"], got["names"], got["made"]), ({"runs": 2, "name": "tidyroom"}, ["tidyroom"], 2))

    def test_codex_account(self):
        """--codex-account against an invented codex command: only when asked for, only days and tokens, and an earlier answer outlives a failure."""
        if os.name == "nt":
            self.skipTest("needs an executable script")
        fake, asked, home = os.path.join(self.tmp, "cx", "codex"), os.path.join(self.tmp, "cx-asked.txt"), os.path.join(self.tmp, "cxhome")
        fake_codex(fake, asked)
        ids = [f"0199a213-81c0-7800-8aa1-bbab2a03{i:04d}" for i in range(2)]
        for name, cwd in zip(ids, ("/w/x", "/w/y")):
            codex_log(home, name, "2026-03-02T10:00:00", 40, cwd=cwd)
        env = {"HOME": home, "PATH": os.path.dirname(fake) + os.pathsep + os.environ["PATH"], "CODEX_HOME": "", **{k: "" for k in ("CLAUDE_CONFIG_DIR", "PI_CODING_AGENT_DIR", "HISTFILE", "XDG_CONFIG_HOME")}}
        run = lambda *args, **more: self.run_it("--tz", "UTC", "--sources", "codex", "--year", "2026", *args, work="cx-w", env=dict(env, **more))
        how = lambda: (self.facts("cx-w")["tokens"]["how"] or {"account": 0})["account"]
        r = run("--yes-scan")                                                                                   # agreed to the scan, but asked nothing else
        self.assertEqual((r.returncode, os.path.exists(os.path.join(self.tmp, "cx-w"))), (3, False), r.stdout + r.stderr)
        for option in ("--no-codex-account", "--nothing-to-leave-out"):
            self.assertIn(option, r.stderr)
        self.assertEqual(run("--yes-scan", "--no-codex-account", "--codex-account").returncode, 2)
        r = run("--yes-scan", "--no-gh", "--no-codex-account", "--nothing-to-leave-out")
        self.assertEqual((r.returncode, how(), os.path.exists(asked)), (0, 0, False), r.stdout + r.stderr)      # nobody asked, so nobody was started
        r = run("--skip-collect", "--codex-account", CODEX_IS="signed out")
        self.assertEqual((r.returncode, how()), (0, 0), r.stdout + r.stderr)
        self.assertIn("it is counted from the logs here", r.stdout)
        r = run("--skip-collect", "--codex-account")
        f = self.sound(self.facts("cx-w"))
        self.assertEqual((r.returncode, how(), f["tokens"]["total"]), (0, 16_000_000, 16_000_000), r.stdout + r.stderr)
        with open(os.path.join(self.tmp, "cx-w", "data", "codex-account", "usage.json"), encoding="utf-8") as fh:
            kept = json.load(fh)
        self.assertEqual((set(kept), kept["summary"], len(kept["dailyUsageBuckets"])), ({"read_at", "summary", "dailyUsageBuckets"}, {"lifetimeTokens": 16_000_004, "longestRunningTurnSec": 90}, 3))
        with open(asked, encoding="utf-8") as fh:
            self.assertEqual(fh.read().split("\n")[-5:], ["app-server", "initialize", "initialized", "account/usage/read", ""])
        for bad in ("old", "signed out"):
            r = run("--skip-collect", "--codex-account", CODEX_IS=bad)
            self.assertEqual((r.returncode, how()), (0, 16_000_000), r.stdout + r.stderr)
            self.assertIn("its earlier answer is used", r.stdout), self.assertNotIn("example.com", r.stdout + r.stderr)
        r = run("--skip-collect", "--codex-account", "--leave-out", "/w/x")          # the account does not say which project it was, so it is not even asked
        self.assertEqual((r.returncode, how()), (0, 0), r.stdout + r.stderr)
        self.assertIn("so they are not used", r.stdout), self.assertNotIn("asking Codex", r.stdout)
        r = self.run_it("--home", home, "--codex-account", "--year", "2026", "--yes-scan", "--tz", "UTC", work="cx-no")
        self.assertEqual(r.returncode, 2), self.assertIn("real user", r.stderr)

    def test_github(self):
        """--gh against an invented gh command: the only way in for pull requests and for repositories without a local copy."""
        if not self.has_git or os.name == "nt":
            self.skipTest("needs git and an executable script")
        fake, asked = os.path.join(self.tmp, "bin", "gh"), os.path.join(self.tmp, "asked.txt")
        def repo(name, created, pushed, released):
            return {"nameWithOwner": "sam/" + name, "isFork": False, "isEmpty": False, "isArchived": False, "visibility": "PUBLIC", "createdAt": created,
                    "pushedAt": pushed, "homepageUrl": "", "stargazerCount": 0, "releases": {"nodes": [{"isDraft": False}] * released},
                    "deployments": {"totalCount": 0}, "refs": {"nodes": []}, "defaultBranchRef": None}
        repos = [repo("moonbase", "2026-01-05T00:00:00Z", "2026-02-05T00:00:00Z", 1), repo("fossil", "2019-01-05T00:00:00Z", "2019-02-05T00:00:00Z", 1),
                 repo("sketch", "2026-01-05T00:00:00Z", "2026-02-05T00:00:00Z", 0)]
        seen = lambda minute, kind, **more: {"__typename": kind, "at": f"2026-02-01T09:{minute:02}:00Z", **more}
        push = lambda minute, parents=1: {"__typename": "PullRequestCommit", "commit": {"committedDate": f"2026-02-01T09:{minute:02}:00Z", "parents": {"totalCount": parents}}}
        label, review = (lambda m, name: seen(m, "LabeledEvent", label={"name": name})), (lambda m, state: seen(m, "PullRequestReview", state=state))
        pulls = [[push(1)], [push(1), label(5, "needs-fix"), push(9), push(10)],                      # untouched; one round, however many commits
                 [review(5, "CHANGES_REQUESTED"), seen(9, "HeadRefForcePushedEvent"), label(12, "changes requested"), push(20)],   # two rounds
                 [label(5, "needs work")], [label(5, "needs-fix"), push(8, parents=2)], [label(5, "needs-fix"), push(50)],          # nothing new, only the base branch, too late
                 [label(5, "backend"), review(6, "APPROVED"), review(7, "COMMENTED"), push(9)]]                                    # not sent back
        history = json.dumps({"search": {"issueCount": len(pulls), "pageInfo": {"hasNextPage": False, "endCursor": None}, "nodes": [
            {"id": f"pr{i}", "mergedAt": "2026-02-01T09:40:00Z", "timelineItems": {"pageInfo": {"hasNextPage": False, "endCursor": None}, "nodes": ev}} for i, ev in enumerate(pulls)]}})
        write(fake, [f"#!{sys.executable}", "import json, os, sys", "a = ' '.join(sys.argv[1:])", f"open({asked!r}, 'a').write(a + chr(10))",
                     "if os.environ.get('SIGNED_OUT'): sys.exit(4)", "if a == 'api user': print(json.dumps({'login': 'sam', 'id': 1}))",
                     "elif 'timelineItems' in a and os.environ.get('NO_HISTORY'): print(json.dumps({'search': {}}))",
                     f"elif 'timelineItems' in a: print({history!r})",
                     f"elif 'viewer' in a: [print(json.dumps(r)) for r in json.loads({json.dumps(repos)!r})]",
                     "elif 'opened:search' in a: print(json.dumps(dict(opened=12, merged=9, closed=1, reviewed=4, commented=0, issues_opened=0)))",
                     "else: sys.exit(1)"])
        os.chmod(fake, 0o755)
        env = {"HOME": self.home, "PATH": os.path.dirname(fake) + os.pathsep + os.environ["PATH"], "GIT_CONFIG_NOSYSTEM": "1",
               **{k: "" for k in ("CLAUDE_CONFIG_DIR", "PI_CODING_AGENT_DIR", "HISTFILE", "XDG_CONFIG_HOME")}}
        base = ["--tz", "Asia/Tokyo", "--sources", "claude-code,git", "--gh"]
        r = self.run_it(*base[:-1], "--year", "2026", "--yes-scan", "--nothing-to-leave-out", work="gh", env=env)
        self.assertEqual((r.returncode, "--no-gh" in r.stderr, os.path.exists(asked)), (3, True, False), r.stdout + r.stderr)
        r = self.run_it(*base, "--year", "2026", "--yes-scan", "--nothing-to-leave-out", work="gh", env=env)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        f = self.sound(self.facts("gh"))
        self.assertEqual(f["code"]["prs"], {"opened": 12, "merged": 9, "reworked": None, "rounds": None})
        self.assertEqual((f["code"]["projects"], f["code"]["launched"], f["code"]["explorations"]), (3, 1, 2))
        for name in ("moonbase", "sketch", "fossil"):
            self.assertNotIn(name, json.dumps(f) + r.stdout)
        with open(os.path.join(self.tmp, "gh", "data", "ask.txt"), encoding="utf-8") as fh:
            listed = fh.read()
        self.assertIn("moonbase", listed)
        self.assertNotIn("fossil", listed)
        with open(asked, encoding="utf-8") as fh:   # New Year in Tokyo is still the old year in UTC
            calls = fh.read()
        self.assertIn("created:2025-12-31T15:00:00Z..", calls), self.assertNotIn("timelineItems", calls)   # nobody asked for the history
        r = self.run_it(*base, "--gh-rounds", "--year", "2026", "--skip-collect", work="gh", env=env)
        self.assertEqual((r.returncode, self.facts("gh")["code"]["prs"]), (0, {"opened": 12, "merged": 9, "reworked": 2, "rounds": 3}), r.stdout + r.stderr)
        with open(asked, encoding="utf-8") as fh:
            calls = fh.read()
        self.assertIn("timelineItems", calls)
        for private in ("title", "body", "IssueComment", "author{", "files"):   # dates, labels and verdicts, nothing anybody wrote
            self.assertNotIn(private, calls)
        r = self.run_it(*base, "--gh-rounds", "--year", "2026", "--skip-collect", work="gh", env=dict(env, NO_HISTORY="1"))
        self.assertEqual((r.returncode, self.facts("gh")["code"]["prs"]), (0, {"opened": 12, "merged": 9, "reworked": None, "rounds": None}), r.stdout + r.stderr)
        r = self.run_it(*base, "--career", "--skip-collect", work="gh", env=env)
        f = self.facts("gh")
        self.assertEqual((r.returncode, f["code"]["prs"]["opened"], f["code"]["projects"]), (0, 12, 4), r.stdout + r.stderr)
        r = self.run_it(*base, "--year", "2026", "--skip-collect", work="gh", env=dict(env, SIGNED_OUT="1"))
        self.assertEqual((r.returncode, self.facts("gh")["code"]["prs"]), (0, None), r.stdout + r.stderr)
        self.assertIn("GitHub did not answer", r.stdout)
        # a project left out: its pull requests are not counted either, on GitHub or in what an earlier run was told
        r = self.run_it(*base, "--year", "2026", "--skip-collect", "--leave-out", "moonbase", work="gh", env=env)
        self.assertEqual((r.returncode, self.facts("gh")["code"]["projects"]), (0, 2), r.stdout + r.stderr)
        with open(asked, encoding="utf-8") as fh:
            self.assertIn("is:merged created:2025-12-31T15:00:00Z..", (last := fh.read().splitlines()[-1])), self.assertEqual(last.count(" -repo:sam/moonbase"), 3)
        r = self.run_it(*base[:-1], "--year", "2026", "--skip-collect", "--leave-out", "github.com/bigclient", work="gh", env=env)
        self.assertEqual((r.returncode, self.facts("gh")["code"]["prs"]), (0, None), r.stdout + r.stderr)       # those numbers still hold what is now to go
        r = self.run_it(*base, "--year", "2026", "--skip-collect", work="gh", env=env)
        with open(asked, encoding="utf-8") as fh:
            self.assertIn(" -repo:sam/moonbase -user:bigclient", fh.read().splitlines()[-1].replace("-user:bigclient -repo:sam/moonbase", "-repo:sam/moonbase -user:bigclient"))
        self.assertEqual(self.facts("gh")["code"]["prs"]["merged"], 9)
        r = self.run_it(*base, "--year", "2026", "--skip-collect", "--leave-out", "/w/x", work="gh", env=env)    # only sessions ran there: what it is called on GitHub nobody knows
        self.assertEqual((r.returncode, self.facts("gh")["code"]["prs"]), (0, None), r.stdout + r.stderr)
        self.assertIn("Pull requests stay out", r.stdout)
        r = self.run_it(*base, "--year", "2026", "--yes-scan", "--leave-out", "sketch", work="gh2", env=env)
        self.assertEqual((r.returncode, self.facts("gh2")["code"]["projects"]), (0, 2), r.stdout + r.stderr)
        for folder, _, files in os.walk(os.path.join(self.tmp, "gh2", "data")):
            for name in set(files) - {"left-out.json", "prs.json", "names.json"}:   # what was asked for, and what GitHub and the check of the film are to look out for
                with (gzip.open if name.endswith(".gz") else open)(os.path.join(folder, name), "rt", encoding="utf-8") as fh:
                    self.assertNotIn("sketch", fh.read(), name)
        self.assertEqual(self.run_it(*base, "--year", "2026", "--yes-scan", "--home", self.home, work="gh").returncode, 2)
        self.assertEqual(self.run_it(*base[:-1], "--gh-rounds", "--year", "2026", "--skip-collect", work="gh").returncode, 2)

    def test_sample_facts_have_the_current_shape(self):
        made = make(day(2) + day(3))["agents"][0]
        for size in ("light", "some", "much", "full"):
            with self.subTest(size), open(os.path.join(HERE, f"facts-{size}.json"), encoding="utf-8") as fh:
                f = json.load(fh)
                self.assertEqual({k: set(v) for k, v in f.items() if k in F.BLOCKS and isinstance(v, dict)},
                                 {k: set(v) for k, v in F.BLOCKS.items() if isinstance(v, dict)})
                self.assertEqual((f["titles"], f["moments"]), (R.titles(f), R.moments(f)))   # the other tests film it: no title of yesterday's rules
                for a in f["agents"]:
                    self.assertEqual(set(a), set(made))
                    self.assertEqual(a["active"]["bits"].count("1"), a["days"])

    def test_sample_home(self):
        maker = next((p for p in (os.path.join(HERE, "make_sample_home.py"),) if os.path.exists(p)), None)
        if not maker:
            self.skipTest("no make_sample_home.py next to this file")
        out = os.path.join(self.tmp, "sample")
        subprocess.run([sys.executable, maker, "--profile", "light", "--out", out, "--tz", "UTC"], check=True, capture_output=True, env=self.env)
        r = self.run_it("--home", out, "--year", "2026", "--tz", "UTC", "--yes-scan", work="light")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertNotIn("SENTINEL", json.dumps(self.sound(self.facts("light"))))


BASE = sample()

if __name__ == "__main__":
    unittest.main()
