"""python3 tests/test_choices.py

What the user decides: which projects are left out entirely, which names may be shown.
Everything runs on invented logs and repositories in temporary folders.
"""
import gzip
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

from test_facts import F, RUN, Case, at, commit, day, make, write  # noqa: E402
from vcw import codex_account as A, keep as K, leave_out as L  # noqa: E402

HOME = "/Users/kim"


def takes(asked, path, *projects):
    """Whether one thing asked for covers a folder, given the repositories that are known: (names, folders, remotes)."""
    rules = [L.Rule(asked, HOME)]
    L.settle(rules, [{"names": n, "folders": f, "remotes": r} for n, f, r in projects])
    return rules[0].holds(path)


class Matching(unittest.TestCase):
    ACME = (["site"], ["/Users/kim/work/site", "/Users/kim/.codex/worktrees/a1/site", "/Volumes/old/site"], ["github.com/acme/site"])

    def test_a_folder_takes_what_is_in_it(self):
        for path, want in (("/Users/kim/work", True), ("/Users/kim/work/x/y", True), ("/Users/kim/Work/x", True), ("/Users/kim/workshop", False), ("/Users/kim/play", False), (None, False), ("", False)):
            self.assertEqual(takes("~/work", path), want, path)
        self.assertTrue(takes("/Users/kim/work/", "/Users/kim/work/x"))
        self.assertTrue(takes("C:\\Users\\kim\\work", "C:\\Users\\kim\\work\\x"))

    def test_a_folder_takes_every_copy_of_its_repositories(self):
        for path in ("/Volumes/old/site/src", "/Users/kim/.codex/worktrees/a1/site", "/Users/kim/.codex/worktrees/gone/site"):   # the last one was deleted since
            self.assertTrue(takes("~/work", path, self.ACME), path)
        self.assertFalse(takes("~/work", "/Users/kim/play/site", self.ACME))      # another thing of the same name

    def test_a_name(self):
        for path, want in (("/Users/kim/code/acme", True), ("/Users/kim/clients/ACME/api", True), ("/Users/kim/code/acme-dev", True), ("/Users/kim/code/acmeville", False)):
            self.assertEqual(takes("acme", path), want, path)
        self.assertTrue(takes("acme", "/Users/kim/work/site/src", self.ACME))      # the owner on GitHub is called that
        self.assertFalse(takes("kim", "/Users/kim/code/x"))                        # the name of the home folder is in every path
        self.assertFalse(takes("site", "/Users/kim/play/x", self.ACME))

    def test_a_repository_or_an_owner_on_github(self):
        for asked in ("acme/site", "github.com/acme", "https://github.com/acme/site.git", "github.com/ACME/"):
            self.assertTrue(takes(asked, "/Users/kim/work/site", self.ACME), asked)
        for asked in ("acme/sites", "github.com/acm", "github.com/site"):
            self.assertFalse(takes(asked, "/Users/kim/work/site", self.ACME), asked)

    def test_a_repository_in_the_home_folder_does_not_take_everything(self):
        dots = (["dotfiles"], ["/Users/kim"], [])
        self.assertFalse(takes("dotfiles", "/Users/kim/code/x", dots))

    def test_nothing_so_wide_that_it_means_everything(self):
        for asked in ("/", "~", "/Users/kim/", "/Users", " "):
            with self.assertRaises(ValueError, msg=asked):
                L.Rule(asked, HOME)


class Keep(unittest.TestCase):
    """Two readings of one tool's log, event by event."""
    def merged(self, old, new):
        with tempfile.TemporaryDirectory() as d:
            for name, events in (("old", old), ("new", new)):
                os.makedirs(os.path.join(d, name))
                with gzip.open(os.path.join(d, name, "x.events.jsonl.gz"), "wt", encoding="utf-8") as f:
                    f.writelines(json.dumps(e) + "\n" for e in events)
            n = K.run(os.path.join(d, "old"), os.path.join(d, "new"))[0]
            return n, sorted((e.get("sid") or "", e.get("rid") or e["ts"]) for _, e in L.rows(os.path.join(d, "new", "x.events.jsonl.gz")))

    def e(self, sid, ts, rid=None, src="claude-code", **more):
        return {"k": "usage" if rid else "act", "src": src, "sid": sid, "ts": ts, **({"rid": rid} if rid else {"what": "prompt"}), **more}

    def test_a_session_that_is_gone_or_shorter_comes_back(self):
        e = self.e
        old = [e("a", "1"), e("a", "2", "r1"), e("b", "3"), e("b", "4", "r2"), e("c", "5")]
        new = [e("b", "3", src="claude-code-history"), e("c", "5"), e("c", "6")]                 # of b only the list of prompts is left; c has gone on
        self.assertEqual(self.merged(old, new), (1, [("a", "1"), ("a", "r1"), ("b", "3"), ("b", "r2"), ("c", "5"), ("c", "6")]))

    def test_a_resumed_session_carries_a_copy_of_the_one_before(self):
        e = self.e
        self.assertEqual(self.merged([e("a", "1"), e("a", "2", "r1"), e("a", "3", "r2")], [e("b", "1"), e("b", "2", "r1"), e("b", "9", "r9")])[1],
                         [("a", "r2"), ("b", "1"), ("b", "r1"), ("b", "r9")])

    def test_events_without_a_session(self):
        s = lambda ts: {"k": "act", "src": "shellhist", "ts": ts, "what": "start", "tool": "codex"}
        self.assertEqual(self.merged([s("1"), s("2"), s("2")], [s("2"), s("3")])[1], [("", "1"), ("", "2"), ("", "2"), ("", "3")])

    def test_the_account_of_codex(self):
        said = lambda total, *days: {"summary": {"lifetimeTokens": total}, "dailyUsageBuckets": [{"startDate": f"2026-05-{d:02d}", "tokens": n} for d, n in days]}
        days = lambda got: [(d["startDate"][-2:], d["tokens"]) for d in got["dailyUsageBuckets"]]
        self.assertEqual(days(A.longer(said(9, (3, 4), (4, 1)), said(7, (1, 2), (3, 3)))), [("01", 2), ("03", 4), ("04", 1)])    # it only looks back so far
        self.assertEqual(days(A.longer(said(5, (3, 4)), said(7, (1, 2)))), [("03", 4)])                                         # another account
        self.assertEqual(days(A.longer(said(5, (3, 4)), None)), [("03", 4)])


def talk(home, sid, cwd, first, out, parent=None, extra=()):
    """One session of Claude Code; with a parent it is the log of a subagent."""
    side = {"isSidechain": True, "agentId": sid} if parent else {}
    rows, who = [], parent or sid
    for i in range(4):
        t = at(first, 10 * i + i * i)
        rows += [] if parent else [{"type": "user", "timestamp": t, "sessionId": who, "cwd": cwd, "uuid": f"{sid}u{i}", "message": {"role": "user", "content": "SECRET-TEXT"}}]
        rows += [{"type": "assistant", "timestamp": at(first, 10 * i + i * i + 1), "sessionId": who, "cwd": cwd, "uuid": f"{sid}a{i}", "requestId": f"{sid}q{i}", **side,
                  "message": {"id": f"{sid}m{i}", "role": "assistant", "model": "claude-sonnet-5", "stop_reason": "end_turn", "content": [{"type": "text", "text": "ok"}],
                              "usage": {"input_tokens": 0, "output_tokens": out, "cache_read_input_tokens": 0, "cache_creation_input_tokens": 0}}}]
    folder = os.path.join(home, ".claude", "projects", "".join(c if c.isalnum() else "-" for c in cwd))
    write(os.path.join(folder, who, "subagents", f"agent-{sid}.jsonl") if parent else os.path.join(folder, sid + ".jsonl"), rows + list(extra))


def gemini(home, folder, mark=False):
    """A session of Gemini CLI, which logs only a fingerprint of the folder; newer versions keep the folder itself next to it."""
    key = hashlib.sha256(folder.encode()).hexdigest()
    base = os.path.join(home, ".gemini", "tmp", key[:9])
    if mark:
        write(os.path.join(base, ".project_root"), [folder])
    rows = [{"id": f"{key[:5]}{i}", "timestamp": at("2026-03-04T09:00:00", 7 * i + i * i + int(key[:2], 16)), "type": "user", "content": "SECRET-TEXT"} for i in range(3)]
    write(os.path.join(base, "chats", "session-1.json"), [{"sessionId": key[:8], "projectHash": key, "startTime": at("2026-03-04T09:00:00"), "lastUpdated": at("2026-03-04T15:00:00"), "messages": rows}])


@unittest.skipUnless(shutil.which("git"), "needs git")
class Run(Case):
    @classmethod
    def setUpClass(cls):
        cls.tmp = os.path.realpath(tempfile.mkdtemp(prefix="vcw-choice-"))
        cls.home = home = os.path.join(cls.tmp, "kim")
        cls.env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")} | {"HOME": home}
        write(os.path.join(home, ".gitconfig"), ["[user]", "\temail = kim@example.com", "\tname = Kim Lee"])
        def repo(path, files, n=1, remote=None, day_=2):
            os.makedirs(path)
            env = dict(cls.env, GIT_CONFIG_NOSYSTEM="1", GIT_AUTHOR_DATE=f"2026-03-{day_:02d}T10:00:00+0000", GIT_COMMITTER_DATE=f"2026-03-{day_:02d}T10:00:00+0000")
            go = lambda *a: subprocess.run(["git", "-C", path, *a], env=env, check=True, capture_output=True)
            go("init", "-q", "-b", "main")
            for i in range(n):
                for name in files:
                    write(os.path.join(path, name), [f"{path}{i}"])
                go("add", "-A", "-f"), go("commit", "-qm", f"feat: {i}")
            if remote:
                go("remote", "add", "origin", remote)
        repo(home + "/code/moonbase", ["a.py", ".claude/skills/tidyroom/SKILL.md", ".claude/skills/sam2048/SKILL.md", ".claude/commands/shipitnow.md"], 3)
        repo(home + "/code/garden", ["b.py"], 2)
        repo(home + "/work/clientthing", ["c.py", ".claude/skills/clientsecret/SKILL.md"], 5, "https://github.com/bigclient/clientthing.git")
        subprocess.run(["git", "clone", "-q", home + "/work/clientthing", home + "/attic/oldcopy"], env=cls.env, check=True, capture_output=True)   # another copy, elsewhere
        talk(home, "m1", home + "/code/moonbase", "2026-03-02T10:00:00", 1000)
        talk(home, "g1", home + "/code/garden", "2026-03-02T10:03:00", 1000)
        talk(home, "c1", home + "/work/clientthing/src", "2026-03-02T10:06:00", 70000)
        talk(home, "c1sub", home + "/elsewhere/tree", "2026-03-02T10:07:00", 70000, parent="c1")            # sent out by it: works for it, wherever it runs
        talk(home, "c2", home + "/attic/oldcopy", "2026-03-03T10:07:00", 70000)
        gemini(home, home + "/work/clientthing"), gemini(home, home + "/code/garden", mark=True), gemini(home, home + "/nobody/knows")
        write(os.path.join(home, ".claude", "stats-cache.json"), [{
            "version": 1, "lastComputedDate": "2026-03-01", "firstSessionDate": "2026-02-01T00:00:00Z", "totalSessions": 9, "totalMessages": 99,
            "modelUsage": {"claude-sonnet-5": {"inputTokens": 0, "outputTokens": 5000000, "cacheReadInputTokens": 0, "cacheCreationInputTokens": 0}},
            "dailyModelTokens": [{"date": "2026-02-10", "tokensByModel": {"claude-sonnet-5": 5000000}}], "dailyActivity": [{"date": "2026-02-10", "messageCount": 9, "sessionCount": 1, "toolCallCount": 3}]}])

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def go(self, work, *args, code=0):
        r = subprocess.run([sys.executable, RUN, "--work", os.path.join(self.tmp, work), "--home", self.home, "--year", "2026", "--tz", "UTC", *args], capture_output=True, text=True, env=self.env)
        self.assertEqual(r.returncode, code, r.stdout + r.stderr)
        return r.stdout + r.stderr

    def facts(self, work):
        with open(os.path.join(self.tmp, work, "facts.json"), encoding="utf-8") as f:
            return self.sound(json.load(f))

    def kept(self, work, but=("left-out.json", "names.json")):
        """Every word below WORK, but the note of what was asked for and the list of what the check of the film looks out for."""
        text = ""
        for folder, _, files in os.walk(os.path.join(self.tmp, work)):
            for name in files:
                if name not in but:
                    fp = os.path.join(folder, name)
                    with (gzip.open if name.endswith(".gz") else open)(fp, "rt", encoding="utf-8") as fh:
                        text += fh.read()
        return text

    def test_what_is_gone_from_the_machine_stays_counted(self):
        home, plain = os.path.join(self.tmp, "sam", "kim"), lambda f: {k: v for k, v in f.items() if k != "made_at"}
        shutil.copytree(self.home, home, symlinks=True)
        go = lambda *a, **k: self.go("again", "--home", home, *a, **k)              # the last --home counts
        said = go("--yes-scan")
        first = plain(self.facts("again"))
        self.assertNotIn("kept", said)
        self.assertNotIn("kept", go("--yes-scan"))                                   # nothing is gone, so nothing is added
        self.assertEqual(plain(self.facts("again")), first)
        shutil.rmtree(home + "/code/moonbase"), os.rename(home + "/code/garden", home + "/code/orchard")      # one is gone, one has only moved
        for name in ("m1.jsonl", "g1.jsonl"):
            os.remove(next(os.path.join(d, name) for d, _, files in os.walk(home + "/.claude/projects") if name in files))
        os.remove(home + "/.claude/stats-cache.json")
        said = go("--yes-scan")
        self.assertIn("2 sessions from an earlier run, no longer on this machine: kept", said)
        self.assertIn("1 project from an earlier run", said)
        self.assertEqual(plain(self.facts("again")), first)
        talk(home, "m2", self.home + "/code/moonbase", "2026-03-05T10:00:00", 1000)
        go("--yes-scan")
        self.assertEqual((self.facts("again")["tokens"]["out"], self.facts("again")["code"]["commits"]), (first["tokens"]["out"] + 4000, 10))      # and what is new comes on top
        go("--yes-scan", "--leave-out", "moonbase")
        self.assertEqual((self.facts("again")["code"]["commits"], self.facts("again")["code"]["projects"]), (7, 2))      # it can still be left out
        self.assertNotIn("moonbase", self.kept("again"))
        self.assertFalse([x for x in os.listdir(os.path.join(self.tmp, "again", "data")) if x.startswith(".") and x not in (".vcw", ".gitignore")])

    def test_what_the_user_told_is_said_back_as_they_said_it(self):
        self.go("all2", "--yes-scan", "--told", "Cursor 2026-01-05..2026-02-03 20d 90h")
        said = self.go("all2", "--skip-collect", "--told", "Claude Code 2026-01-20")
        self.assertIn("Told     Cursor: 2026-01-05 to 2026-02-03, 20 days, 90 h\n", said)
        self.assertIn("Told     Claude Code: since 2026-01-20\n", said)
        f = self.facts("all2")
        self.assertIn(f"so the film says {f['time']['hours_all']:,} h in all", said)
        self.assertEqual((f["origin"]["tool"], f["time"]["hours_told"]), ("Cursor", 90))

    def test_a_project_left_out_leaves_no_trace(self):
        self.go("all", "--yes-scan")
        f = self.facts("all")
        self.assertEqual((f["code"]["commits"], f["code"]["projects"], f["skills"]["made"]), (10, 3, 4))
        self.assertGreater(f["tokens"]["out"], 5_000_000)
        def gone(work):
            f = self.facts(work)
            self.assertEqual((f["code"]["commits"], f["code"]["projects"], f["skills"]["made"]), (5, 2, 3))
            self.assertEqual(f["tokens"]["out"], 8000)                             # its sessions, the subagent, the copy, and the totals nobody can take apart
            self.assertIn("left out", f["have"]["tokens"]["why"])
            self.assertEqual((f["together"]["sessions"], f["together"]["subagents"]), (4, 0))
            self.assertEqual({a["id"]: a["days"] for a in f["agents"]}, {"claude-code": 1, "gemini": 1})
            for word in ("clientthing", "oldcopy", "bigclient", "clientsecret", hashlib.sha256((self.home + "/work/clientthing").encode()).hexdigest()):
                self.assertNotIn(word, self.kept(work), word)
        said = self.go("before", "--yes-scan", "--leave-out", self.home + "/work")
        gone("before")
        self.assertIn("1 session of Gemini CLI", said)                             # nobody can tell which folder that one was in
        self.go("after", "--yes-scan")
        self.go("after", "--skip-collect", "--leave-out", "clientthing")
        gone("after")
        self.go("after", "--skip-collect")                                         # remembered
        gone("after")
        self.go("after", "--yes-scan")
        gone("after")

    def test_a_name_that_fits_nothing_stops_the_run(self):
        said = self.go("typo", "--yes-scan", "--leave-out", "cleintthing", code=1)
        self.assertIn('"cleintthing"', said)
        self.assertFalse(os.path.exists(os.path.join(self.tmp, "typo", "facts.json")))
        self.go("typo", "--skip-collect")                                          # it was not remembered: the user may be sure that there is nothing
        self.assertEqual(self.facts("typo")["code"]["projects"], 3)
        self.go("typo", "--skip-collect", "--leave-out", "~", code=2)

    def words(self, work):
        return json.dumps(self.facts(work), ensure_ascii=False)

    def ask(self, work):
        with open(os.path.join(self.tmp, work, "data", "ask.txt"), encoding="utf-8") as f:
            return f.read()

    def test_only_what_was_ticked_can_be_shown(self):
        said = self.go("tick", "--yes-scan")
        self.assertIn("ask.txt", said)
        f, asked = self.facts("tick"), self.ask("tick")
        self.assertEqual((f["skills"]["made"], f["skills"]["names"], f["juggle"]["names"]), (4, None, None))
        for word in ("tidyroom", "sam2048", "shipitnow", "clientsecret", "moonbase", "garden"):
            self.assertIn(word, asked), self.assertNotIn(word, self.words("tick"), word), self.assertNotIn(word, said, word)
        self.go("tick", "--skip-collect", "--show-skill", "tidyroom", "--show-skill", "SAM2048")
        f = self.facts("tick")
        self.assertEqual((sorted(f["skills"]["names"]), f["skills"]["made"]), (["sam2048", "tidyroom"], 4))
        for word in ("shipitnow", "clientsecret", "moonbase", "garden"):
            self.assertNotIn(word, self.words("tick"), word)
        with open(os.path.join(self.tmp, "tick", "data", "names.json"), encoding="utf-8") as fh:    # for the check of the film
            names = json.load(fh)
        self.assertEqual((sorted(names["shown"]), {"shipitnow", "clientsecret", "moonbase", "garden"} - set(names["hidden"])), (["sam2048", "tidyroom"], set()))
        said = self.go("tick", "--skip-collect", "--show-skill", "tidyrom")         # a yes is not remembered, and a slip shows nothing
        self.assertIn('"tidyrom"', said)
        self.assertIsNone(self.facts("tick")["skills"]["names"])

    def test_a_project_left_out_does_not_come_back_as_launched(self):
        rec = [{"yours": True, "project_key": "/h/garden", "label": "garden"}]
        names = lambda **k: [(n, up) for n, up, _ in F.projects_in_window(rec, {"/h/garden"}, None, "2026-12-31", **k)]
        self.assertEqual(names(confirmed=["ClientThing"], gone={"clientthing"}), [("garden", False)])
        self.assertEqual(names(confirmed=["garden"], gone={"garden"}), [("garden", True)])
        self.assertEqual(names(confirmed=["a web app"]), [("a web app", True), ("garden", False)])

    def test_the_title_is_one_they_have_earned(self):
        won = lambda: [t["id"] for t in self.facts("name")["titles"]]
        said = self.go("name", "--yes-scan", "--launched", "a web app=3")
        first = won()
        self.assertEqual(first, ["golden", "star"])
        self.assertEqual(said.count("  also   "), len(first) - 1)
        for name in ("一战成名", "overnight sensation"):
            self.go("name", "--skip-collect", "--title", name)
            self.assertEqual(won(), ["star", *first[:-1]])
        self.assertIn('"ARMY OF ONE" is not among those they have earned', self.go("name", "--skip-collect", "--title", "ARMY OF ONE"))
        self.assertEqual(won(), first)

    def test_a_skill_that_is_not_theirs(self):
        self.go("mine", "--yes-scan", "--not-mine", "shipitnow", "--not-mine", "shipitnever", "--show-skill", "tidyroom")
        with open(os.path.join(self.tmp, "mine", "data", "names.json"), encoding="utf-8") as f:
            self.assertEqual(json.load(f)["strangers"], ["shipitnever"])
        self.assertEqual((self.facts("mine")["skills"]["made"], self.facts("mine")["skills"]["names"]), (3, ["tidyroom"]))
        self.go("mine", "--skip-collect")                                           # what is true stays true
        self.assertEqual((self.facts("mine")["skills"]["made"], self.facts("mine")["skills"]["names"]), (3, None))


class Names(Case):
    """Which names a film may use, and where they come from."""

    def test_the_ones_on_the_plates_were_on_stage_that_day(self):
        homes = {"moon": "/Users/sam/code/moonbase", "shop": "/Users/sam/code/x-shop", "toy": "/Users/sam/code/toy", "old": "/Users/sam/code/old"}
        def on(d, who, n=12):
            return [e for w in who for i, e in enumerate(day(d, n, proj=homes[w])) for e in [dict(e, sid=f"{w}{d}", ts=at(e["ts"], "moon shop toy old".split().index(w.replace("_", " ")) * 60 + i))]]
        ev = [e for d in range(2, 9) for e in on(d, ["moon", "shop"])] + [e for d in range(9, 15) for e in on(d, ["old", "toy"])] + on(8, ["toy"])
        projects = [{"project_key": "k", "label": "Shop of Sam", "name": "x-shop", "yours": True}]
        repos = [{"project_key": "k", "folders": [homes["shop"], "/Users/sam/copy"]}]
        def names(*ticked):
            ask = {}
            f = self.sound(make(ev, show={"projects": ticked}, projects=projects, repos=repos, ask=ask))
            return f["juggle"], ask
        j, ask = names()
        self.assertEqual((j["day_max"], j["names"]), ({"n": 3, "date": "2026-03-08"}, None))
        self.assertEqual(sorted(ask["stage"]["names"]), ["Shop of Sam", "moonbase", "toy"])       # not "old": it was not there that day
        self.assertEqual(names("shop of sam", "toy", "old")[0]["names"], sorted(["Shop of Sam", "toy"], key=ask["stage"]["names"].index))
        self.assertEqual(names("shop of sam", "old")[1]["unknown"], ["old"])

    def test_the_most_used_first_and_older_ones_too(self):
        def c(day_, sha, *skills):
            return commit(f"{day_}T10:00:00+00:00", sha=sha, skills=[{"id": i, "new": 1, "name": i} for i in skills])
        log, ask = [c("2025-05-01", "a", "elder"), c("2026-01-05", "b", "rare", "often"), c("2026-01-06", "c", "never")], {}
        ev = day(2) + [dict(prompt_, who="agent", what="tool_call", tool="Skill", skill=s) for s, n in (("elder", 9), ("often", 5), ("rare", 1)) for prompt_ in [dict(day(2)[0], ts=at("2026-03-02T11:00:00", i), sid=s) for i in range(n)]]
        f = self.sound(make(ev, log, ask=ask))
        self.assertEqual((f["skills"]["names"], f["skills"]["top"]), (None, {"runs": 9, "name": None}))
        self.assertEqual([(r["name"], r["runs"], r["made"]) for r in ask["skills"]], [("often", 5, True), ("rare", 1, True), ("never", 0, True), ("elder", 9, False)])
        f = self.sound(make(ev, log, show={"skills": ["never", "elder", "often"]}))
        self.assertEqual((f["skills"]["names"], f["skills"]["top"]), (["often", "never"], {"runs": 9, "name": "elder"}))   # made then, and used then

    def test_a_name_the_user_ticked_may_hold_their_own(self):
        f = make(day(2), [commit("2026-01-05T10:00:00+00:00", skills=[{"id": "x", "new": 1, "name": "sam-notes"}])], show={"skills": ["sam-notes"]})
        F.check_private(f, ["sam"])
        with self.assertRaises(F.PrivacyError):
            F.check_private({**f, "juggle": {**f["juggle"], "days": "sam"}}, ["sam"])


if __name__ == "__main__":
    unittest.main()
