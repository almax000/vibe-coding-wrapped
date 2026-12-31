"""python3 tests/test_beyond.py     what no log tells by itself: tools the user can only tell about, hours day by day, the account's own total, projects at once, the one day. All invented."""
import json
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_facts import Case, commit, day, make, prompt, usage  # noqa: E402

from vcw import beyond as B, facts as F  # noqa: E402

YEAR = dict(since="2026-01-01", until="2026-12-31")


def of(f, name):
    return next(t for t in f["tools"] if t["name"] == name)


class Told(Case):
    def test_what_one_can_say(self):
        for said, want in (("Cursor 2025-03..2025-08 170d 1180h", ("Cursor", "2025-03-01", "2025-08-31", 170, 1180)), ("Claude Code 2025-07-07", ("Claude Code", "2025-07-07", None, None, None)),
                           ("GitHub Copilot 2024-02 .. 2024-02-10, 5 days, 12.5 hours", ("GitHub Copilot", "2024-02-01", "2024-02-10", 5, 12.5)), ("Trae 2025-01..2025-02 40h", ("Trae", "2025-01-01", "2025-02-28", None, 40))):
            name, t = B.parse_told(said)
            self.assertEqual((name, t["from"], t["to"], t["days"], t["hours"]), want, said)

    def test_what_makes_no_sense_is_refused(self):
        for said in ("Cursor", "2025-03", "Cursor 2025-13", "Cursor 2025-02-30", "Cursor 2025-08..2025-03", "Cursor 2025-03 100h", "Cursor 2025-03..2025-03 40d", "Cursor 2025-03-01..2025-03-02 49h",
                     "Cursor 2025-03..2025-04 2d 60h", "~/work/x 2025-03..2025-04", "Cursor 2025-03..2025-04 lots"):
            with self.assertRaises(ValueError, msg=said):
                B.parse_told(said)

    def test_a_tool_without_logs_comes_from_what_the_user_says(self):
        ev = [e for d in (2, 3, 4) for e in day(d)]
        f = self.sound(make(ev, told=dict([B.parse_told("Cursor 2026-01-11..2026-01-20 6d 30h")])))
        c, a = f["tools"]
        self.assertEqual((c["id"], c["name"], c["first"], c["last"], c["days"], c["about"], c["how"], c["hours"], c["hours_how"], c["active"]), ("cursor", "Cursor", "2026-01-11", "2026-01-20", 6, True, "told", 30, "told", None))
        self.assertEqual((a["name"], a["hours_how"]), ("Claude Code", "typed"))
        self.assertEqual((f["time"]["hours_told"], f["time"]["hours_all"]), (30, round(f["time"]["hours"] + 30)))
        self.assertEqual(f["origin"], {"tool": "Cursor", "ym": "2026-01", "days": 53})        # 11 January to 4 March, both of them included
        self.assertEqual([x["name"] for x in f["agents"]], ["Claude Code"])                    # what is only told about is not among the agents that were counted

    def test_only_what_lies_in_the_window(self):
        told = dict([B.parse_told("Cursor 2025-12-22..2026-01-10 10d 40h"), B.parse_told("Trae 2025-01..2025-02 40h")])
        f = self.sound(make(day(2), told=told))
        self.assertEqual([t["name"] for t in f["tools"]], ["Cursor", "Claude Code"])
        c = of(f, "Cursor")
        self.assertEqual((c["first"], c["last"], c["days"], c["hours"]), ("2026-01-01", "2026-01-10", 5, 20))

    def test_an_earlier_beginning_and_more_hours_for_a_tool_with_logs(self):
        ev = day(2) + day(3)
        plain = of(self.sound(make(ev)), "Claude Code")
        f = self.sound(make(ev, told=dict([B.parse_told("claude code 2026-02-01")])))
        a = of(f, "Claude Code")
        self.assertEqual((a["first"], a["hours"], a["hours_how"], a["days"]), ("2026-02-01", plain["hours"], "typed", 2))
        self.assertEqual((len(f["tools"]), f["origin"]["days"], f["time"]["hours_told"]), (1, 31, 0))
        a = of(self.sound(make(ev, told=dict([B.parse_told("Claude Code 2026-02-01..2026-02-10 25h")]))), "Claude Code")
        self.assertEqual((a["first"], a["last"], a["hours"], a["hours_how"]), ("2026-02-01", "2026-03-03", plain["hours"] + 25, "told"))
        self.assertEqual(of(self.sound(make(ev, told=dict([B.parse_told("Claude Code 2026-06")]))), "Claude Code")["first"], "2026-03-02")   # it cannot have come after its first log

    def test_a_beginning_without_an_end_is_not_enough(self):
        ask = {}
        f = self.sound(make(day(2), told=dict([B.parse_told("Cursor 2025-03")]), since=None, ask=ask))
        self.assertEqual(([t["name"] for t in f["tools"]], ask["endless"]), (["Claude Code"], ["Cursor"]))

    def test_nothing_but_what_the_user_says(self):
        f = self.sound(make([], told=dict([B.parse_told("Cursor 2026-01..2026-02 50h")])))
        self.assertEqual((f["time"]["hours"], f["time"]["hours_all"], f["have"]["time"]["state"], f["have"]["tools"]["state"]), (None, 50, "partial", "partial"))

    def test_a_name_that_is_a_person_or_a_path_never_gets_in(self):
        f = make(day(2), told=dict([B.parse_told("Sam 2026-01..2026-02 50h")]))
        with self.assertRaises(F.PrivacyError):
            F.check_private(f, ["sam"])


class Stayed(Case):
    """How long a tool was there: calendar days from the first to the last, both included."""
    def test_the_days_between_belong_to_it(self):
        for first, last, used, want in (("2026-01-10", "2026-01-20", 2, 11), ("2026-03-05", "2026-03-05", 1, 1), ("2024-02-28", "2024-03-01", 2, 3), ("2025-03-01", "2025-08-31", 170, 184)):
            self.assertEqual(B.stayed(first, last, used), want, (first, last))

    def test_a_visit_now_and_then_is_no_company(self):
        self.assertEqual([B.stayed("2026-01-01", "2026-04-10", n) for n in (9, 10)], [9, 100])         # used on a tenth of the days, or on less

    def test_it_is_in_the_facts(self):
        ev = day(2) + day(12) + day(3, src="codex")
        f = self.sound(make(ev, told=dict([B.parse_told("Cursor 2026-01-10..2026-01-20 2d"), B.parse_told("Trae 2026-01..2026-02 40h")])))
        self.assertEqual({t["name"]: t["stayed"] for t in f["tools"]}, {"Trae": 59, "Cursor": 11, "Claude Code": 11, "Codex": 1})
        self.assertEqual((f["origin"]["days"], f["tools"][-1]["last"]), (71, "2026-03-03"))                      # 1 January to 12 March, counted the same way

    def test_days_nobody_counted_are_not_held_against_it(self):
        """Logs are thrown away after a month. Whoever says that it began a year earlier has not used it on three days of that year only."""
        ev = [e for d in (2, 3, 4) for e in day(d)]
        self.assertEqual(of(self.sound(make(ev, told=dict([B.parse_told("Claude Code 2026-01-01")]))), "Claude Code")["stayed"], 63)
        self.assertEqual(of(self.sound(make(ev, [commit("2026-01-15T10:00:00+00:00", "a", ai=["claude"])])), "Claude Code")["stayed"], 49)
        self.assertEqual(of(self.sound(make(ev, told=dict([B.parse_told("Claude Code 2026-01-01..2026-01-02 2d")]))), "Claude Code")["stayed"], 5)   # these days are known


class Tools(Case):
    def test_hours_are_what_the_agents_have(self):
        ev = [e for d in range(2, 20) for e in day(d, 9)] + [e for d in range(8, 20) for e in day(d, 6, src="codex")]
        f = self.sound(make(ev, tz="Asia/Tokyo"))
        self.assertEqual({t["id"]: t["hours"] for t in f["tools"]}, {a["id"]: round(a["hours"]) for a in f["agents"]})

    def test_a_tool_that_keeps_no_prompts_counts_while_it_runs(self):
        ev = day(2) + [dict(k="act", src="zcode", sid="z", ts=f"2026-03-02T1{h}:{m:02d}:00Z", who="agent", what="tool_call", tool="Bash") for h in range(3) for m in range(0, 60, 5)]
        z = of(self.sound(make(ev)), "ZCode")
        self.assertEqual((z["hours"], z["hours_how"]), (3, "running"))

    def test_the_first_sign_may_be_a_commit(self):
        co = [commit("2026-01-15T10:00:00+00:00", "a", ai=["claude"]), commit("2026-01-10T10:00:00+00:00", "b", aid="other", ai=["claude"]), commit("2026-01-12T10:00:00+00:00", "c", ai=["cursor"])]
        f = self.sound(make(day(2), co))
        self.assertEqual([(t["name"], t["first"]) for t in f["tools"]], [("Claude Code", "2026-01-15")])     # not somebody else's, and a hand in a commit makes no tool of its own
        self.assertEqual(f["origin"], {"tool": "Claude Code", "ym": "2026-01", "days": 47})
        self.assertEqual(self.sound(make(day(2)))["origin"]["days"], None)                                    # it began with the first log: span has the days


class Gaps(Case):
    """The user is asked about what is missing only if something is."""
    def ask(self, commits, events=None, **more):
        ask, listing = {}, []
        f = self.sound(make(day(2) + day(3) if events is None else events, commits, ask=ask, listing=listing, **more))
        return F.questions(ask, listing, f["tools"])

    def signed(self, who, days, sha="x"):
        return [commit(f"2026-03-{d:02d}T10:00:00+00:00", f"{sha}{d}", ai=[who]) for d in days]

    def test_a_tool_that_is_named_in_commits_and_left_no_log(self):
        text = self.ask(self.signed("cursor", (2, 3, 4)) + self.signed("claude", (2, 3), "y"))
        self.assertIn("Cursor  3 commits, 2026-03-02 to 2026-03-04", text)
        self.assertNotIn("Claude Code  2 commits", text)                                       # that one has logs
        for few_or_known in (self.ask(self.signed("cursor", (2, 3))), self.ask(self.signed("cursor", (2, 3, 4)), told=dict([B.parse_told("Cursor 2026-03-01..2026-03-05 3d")])),
                             self.ask(self.signed("other-llm", (2, 3, 4)))):
            self.assertNotIn("ANOTHER TOOL", few_or_known)

    def test_many_days_with_commits_and_no_log(self):
        text = self.ask([commit(f"2026-03-{d:02d}T10:00:00+00:00", f"c{d}") for d in range(1, 20)])
        self.assertIn("On 16 of the 18 days", text)                                             # the first of March was before the first log
        self.assertNotIn("ANOTHER COMPUTER", self.ask([commit(f"2026-03-{d:02d}T10:00:00+00:00", f"c{d}") for d in range(2, 12)]))
        self.assertNotIn("ANOTHER COMPUTER", self.ask([commit(f"2026-03-{d:02d}T10:00:00+00:00", f"c{d}") for d in range(2, 28)], []))     # no log at all: that is another matter


class Account(Case):
    USAGE = {"summary": {"lifetimeTokens": 900}, "dailyUsageBuckets": [{"startDate": "2025-12-30", "tokens": 500}, {"startDate": "2026-02-01", "tokens": 7_000}, {"startDate": "2026-02-02", "tokens": 0}, {"startDate": "2026-03-09", "tokens": 9_000}]}

    def test_the_account_stands_for_all_of_codex(self):
        ev = [e for d in range(2, 12) for e in day(d, 9, src="codex")] + [usage(f"2026-03-{d:02d}T10:00:00Z", f"r{d}", src="codex", sid=f"s{d}", model="gpt-5.5") for d in range(2, 8)] + [usage("2026-03-02T10:00:00Z", "c")]
        f = self.sound(make(ev, account=self.USAGE))
        self.assertEqual((f["tokens"]["how"], f["tokens"]["total"], f["tokens"]["observed"]), ({"logged": 1150, "filled": 0, "account": 16_000}, 17_150, 7 * 1150))      # not on top of its logs, and not on top of what is filled in for it
        c = of(f, "Codex")
        self.assertEqual((c["first"], c["last"], c["days"], c["how"]), ("2026-02-01", "2026-03-11", 2, "account"))
        self.assertGreater(make(ev)["tokens"]["how"]["filled"], 0)

    def test_an_empty_answer_changes_nothing(self):
        ev = day(2, src="codex") + [usage("2026-03-02T10:00:00Z", "r", src="codex", model="gpt-5.5")]
        for said in (None, {}, {"dailyUsageBuckets": None}, {"dailyUsageBuckets": []}, {"dailyUsageBuckets": [{"startDate": "2026-03-02", "tokens": 0}]}):
            f = self.sound(make(ev, account=said))
            self.assertEqual((f["tokens"]["total"], of(f, "Codex")["how"]), (1150, "logs"), said)


class Together(Case):
    def test_projects_at_once(self):
        def work(folder, months):
            return {folder: {f"2026-{m:02d}-{d:02d}": 4 for m in months for d in (3, 4)}}
        prompts = {**work("/w/bakery", (1, 2, 3)), **work("/w/bakery-app", (1, 2, 3)), **work("/w/toy", (2, 3)), **work("/w/elsewhere", (3,)), "/w/rare": {"2026-01-05": 2}}
        repos = [{"project_key": "s", "folders": ["/w/bakery"]}, {"project_key": "t", "path": "/w/toy"}, {"kind": "orphan-worktree"}]
        projects = [{"project_key": "s", "label": "bakery", "yours": True}, {"project_key": "t", "label": "toy", "yours": True}, {"project_key": "u", "label": "elsewhere", "yours": False}]
        got = B.at_once(prompts, repos, projects, lambda p: p["label"])
        self.assertEqual(got, {"n": 2, "mean": 2.0, "months": [1, 2, 3], "from": "2026-01", "least": 3})     # bakery and bakery-app are one; two prompts on a day are not work
        self.assertIsNone(B.at_once(work("/w/bakery", (1,)), repos, projects, lambda p: p["label"]))
        self.assertIsNone(B.at_once({}, None, None, None))

    def test_two_folders_of_one_product_reach_the_least_together(self):
        projects = [{"project_key": "s", "label": "bakery", "yours": True}, {"project_key": "t", "label": "toy", "yours": True}]
        prompts = {"/w/bakery": {"2026-01-03": 2}, "/w/bakery-app": {"2026-01-03": 2}, "/w/toy": {"2026-01-03": 9}}
        self.assertEqual(B.at_once(prompts, [], projects, lambda p: p["label"])["months"], [2])

    def test_a_short_name_joins_nothing_it_only_begins_like(self):
        projects = [{"project_key": "a", "label": "app", "yours": True}]
        prompts = {"/w/app": {"2026-01-03": 9}, "/w/apple-pie": {"2026-01-03": 9}, "/w/app-old": {"2026-01-03": 9}}
        self.assertEqual(B.at_once(prompts, [], projects, lambda p: p["label"])["months"], [2])               # app-old is app put away, apple-pie is something else

    def test_the_one_day(self):
        self.assertEqual(B.one_day(commits={"a": 5, "b": 4}, subagents={"b": 90, "c": 100}, tokens={"b": 7}), {"date": "b", "commits": 4, "subagents": 90, "tokens": 7})
        self.assertEqual(B.one_day(commits={"a": 5}, subagents={}, tokens={}), {"date": "a", "commits": 5, "subagents": 0, "tokens": 0})
        self.assertIsNone(B.one_day(commits={}, subagents={}, tokens={}))

    def test_the_day_adds_up_with_the_totals(self):
        ev = [prompt("2026-03-02T10:00:00Z")] + [dict(k="act", src="claude-code", sid=f"a{i}", ts=f"2026-03-0{2 + i % 3}T11:00:00Z", who="agent", what="tool_call", tool="Bash", sub=True) for i in range(7)]
        with tempfile.TemporaryDirectory():
            f = self.sound(make(ev + [usage("2026-03-02T12:00:00Z", "r")], [commit("2026-03-02T10:00:00+00:00", s) for s in "ab"]))
        self.assertEqual((f["day"], f["together"]["subagents"]), ({"date": "2026-03-02", "commits": 2, "subagents": 3, "tokens": 1150, "tool_calls": 3}, 7))


class Products(Case):
    P = [{"project_key": k, "label": n, "yours": True, "launch_signs": s} for k, n, s in (("p", "Shop", ["Vercel"]), ("q", "till", []), ("r", "toy", []))]

    def test_what_the_user_says_is_one_and_what_holds_two(self):
        co = [commit("2026-03-02T10:00:00+00:00", sha=s, proj=s) for s in "pqr"]
        say = lambda **k: (lambda c: (c["projects"], c["launched"]))(self.sound(F.build({}, co, tz="UTC", projects=self.P, **YEAR, **k))["code"])
        self.assertEqual(say(), (3, 1))
        self.assertEqual(say(same=["Shop=till"]), (2, 1))
        self.assertEqual(say(confirmed=["toy=2"]), (4, 3))
        self.assertEqual(say(same=["Shop = till"], confirmed=["till", "toy=2", "a game"]), (4, 4))


if __name__ == "__main__":
    unittest.main()
