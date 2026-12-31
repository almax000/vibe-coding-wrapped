"""How many sessions the person holds at once: invented prompts only.  Run: python3 tests/test_sessions.py"""
import datetime as dt
import os
import random
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "scripts"))
from vcw import timecalc as T  # noqa: E402
from vcw.analyze import Acc, juggle_block, remove_metronomic  # noqa: E402
from vcw.collectors.collect_codex import mark_injected  # noqa: E402
from vcw.facts import juggled  # noqa: E402

TZ = dt.timezone(dt.timedelta(hours=2))
DAY = 24 * 60


def at(minutes):  # minutes after 09:00 local on an invented day
    return dt.datetime(2001, 1, 1, 9, tzinfo=TZ).timestamp() + minutes * 60


def seq(*prompts):
    """('a', 0, 5) = session a, typed into at minutes 0 and 5"""
    return sorted((at(m), name) for name, *minutes in prompts for m in minutes)


def juggle(*prompts):
    return T.juggle(seq(*prompts), TZ)


def block(*events, tz=TZ):
    acc = Acc(tz, None)
    for minute, sid, extra in events:
        acc.feed({"k": "act", "who": "human", "what": "prompt", "src": "toolx", "sid": sid, "ts": at(minute), **extra})
    remove_metronomic(acc)
    return juggle_block(acc)


class Windows(unittest.TestCase):
    def test_the_window_includes_both_ends(self):
        r = juggle(("a", 0), ("b", 15), ("c", 60))
        self.assertEqual((r["convs_15m"]["n"], r["convs_1h"]["n"]), (2, 3))

    def test_the_window_forgets_what_fell_out(self):
        r = juggle(("a", 0), ("b", 16), ("c", 61))  # neighbours are 16 and 45 minutes apart, the ends 61
        self.assertEqual((r["convs_15m"]["n"], r["convs_1h"]["n"]), (1, 2))

    def test_a_session_counts_once_per_window(self):
        self.assertEqual(juggle(("a", 0, 2, 4), ("b", 3))["convs_15m"]["n"], 2)

    def test_from_and_to_across_midnight(self):  # typed at 23:50 and 00:10: the hour ends at the last prompt
        self.assertEqual(juggle(("a", 14 * 60 + 50), ("b", 15 * 60 + 10))["convs_1h"],
                         {"n": 2, "day": "2001-01-01", "from": "2001-01-01T23:10+02:00", "to": "2001-01-02T00:10+02:00"})

    def test_a_tie_goes_to_the_window_with_more_prompts_then_the_earlier(self):
        r = juggle(("a", 0, DAY, DAY + 1, 2 * DAY, 2 * DAY + 1), ("b", 5, DAY + 5, 2 * DAY + 5))  # 2, 3 and 3 prompts
        self.assertEqual(r["convs_1h"]["day"], "2001-01-02")

    def test_day_maximum_and_ten_or_more(self):
        ten = [(f"c{i}", DAY + i * 45) for i in range(10)]
        nine = [(f"c{i}", 3 * DAY + i * 45) for i in range(9)]
        r = juggle(("a", 0), *ten, *nine)
        self.assertEqual((r["convs_day_max"], r["days_10plus"]), ({"n": 10, "day": "2001-01-02"}, 1))

    def test_nothing_typed(self):
        r = juggle()
        self.assertEqual((r["convs_1h"], r["open_at_once"], r["switches"], r["switches_median_day"]),
                         ({"n": 0, "day": None}, {"n": 0, "day": None}, 0, 0))


class LongestRun(unittest.TestCase):
    """How long an agent kept at it is a boast, so it has to be work: neither waiting nor being woken up is."""
    H = 3600

    @staticmethod
    def steps(start, hours, each=(7, 19, 4, 26, 11, 15)):
        """Work: a step every few seconds, never the same time apart."""
        out, t, i = [], start, 0
        while t <= start + hours * 3600:
            out.append(t); t += each[i % len(each)] + (i * 7 % 5); i += 1
        return out

    def hours(self, ts):
        run = T.longest_work(sorted(ts), 600)
        return round(run[1] / 3600, 1) if run else None

    def test_steady_work_counts_in_full(self):
        self.assertEqual(self.hours(self.steps(0, 3)), 3.0)

    def test_an_alarm_that_wakes_it_every_five_minutes_is_not_work(self):
        self.assertEqual(self.hours([k * 300 + s for k in range(420) for s in (0, 6, 21)]), 2.5)      # 35 hours by the clock, 21 seconds of each five minutes

    def test_looking_once_a_minute_whether_others_are_done_is_not_work(self):
        self.assertEqual(self.hours([k * 60.4 for k in range(720)]), 0.0)

    def test_a_long_build_neither_counts_nor_ends_it(self):
        self.assertEqual(self.hours(self.steps(0, 1) + self.steps(3600 + 480, 1)), 2.0)

    def test_a_long_break_ends_it(self):
        self.assertEqual(self.hours(self.steps(0, 1) + self.steps(3600 + 1200, 2)), 2.0)

    def test_the_one_with_most_work_wins_not_the_longest_by_the_clock(self):
        start, work = T.longest_work(sorted([k * 300.0 for k in range(100)] + self.steps(100_000, 2)), 600)
        self.assertEqual((start, round(work / 3600, 1)), (100_000, 2.0))

    def test_nothing_at_all(self):
        self.assertIsNone(T.longest_work([], 600))


class PeakHour(unittest.TestCase):
    def test_it_holds_tools_and_turns_only(self):
        p = [(at(-20), ("toolx", "old")), (at(30), ("toolx", "a")), (at(40), ("tooly", "b")), (at(50), ("toolx", "a")), (at(70), ("tooly", "c"))]
        self.assertEqual(T.peak_hour(p, TZ), {  # the hour runs 09:10-10:10, so "old" at 08:40 is outside
            "from": "2001-01-01T09:10+02:00", "to": "2001-01-01T10:10+02:00", "prompts": 4,
            "sessions": ["toolx", "tooly", "tooly"], "turns": [0, 1, 0, 2]})

    def test_staying_is_not_moving(self):
        p = [(at(m), ("toolx", s)) for m, s in enumerate("aabbbacca")]
        self.assertEqual(T.peak_hour(p, TZ)["turns"], [0, 1, 0, 2, 0])

    def test_nothing_typed(self):
        self.assertIsNone(T.peak_hour([], TZ))


class Restarts(unittest.TestCase):
    def join(self, *prompts, project=lambda s: "p"):
        return [s for _, s in T.join_restarts(seq(*prompts), project)]

    def test_a_new_id_right_after_the_last_prompt_is_the_same_session(self):
        self.assertEqual(self.join(("a", 0, 10), ("b", 15), ("c", 16)), ["a", "a", "a", "a"])

    def test_not_after_five_minutes_nor_while_the_first_goes_on(self):
        self.assertEqual(self.join(("a", 0, 10), ("b", 15.1)), ["a", "a", "b"])
        self.assertEqual(self.join(("a", 0, 10), ("b", 9)), ["a", "b", "a"])

    def test_one_session_has_one_continuation(self):
        self.assertEqual(self.join(("a", 0), ("b", 1, 9), ("c", 2, 9)), ["a", "a", "c", "a", "c"])

    def test_other_or_unknown_projects_are_never_joined(self):
        self.assertEqual(self.join(("a", 0), ("b", 1), project=lambda s: s), ["a", "b"])
        self.assertEqual(self.join(("a", 0), ("b", 1), project=lambda s: None), ["a", "b"])

    def test_through_the_analyzer(self):
        near = [(m, sid, {"proj": "p"}) for sid, start in (("a", 0), ("b", 12)) for m in (start, start + 1, start + 8)]
        self.assertEqual(block(*near)["conversations"], 1)


class OpenAtOnce(unittest.TestCase):
    def test_a_gap_of_thirty_minutes_keeps_it_open(self):
        self.assertEqual(juggle(("a", 0, 30), ("b", 10, 20))["open_at_once"]["n"], 2)

    def test_a_longer_gap_closes_it(self):  # a is open 0-5 and 40-45, b 10-35
        self.assertEqual(juggle(("a", 0, 5, 40, 45), ("b", 10, 20, 35))["open_at_once"]["n"], 1)

    def test_one_ending_as_another_starts_is_not_two(self):
        self.assertEqual(juggle(("a", 0, 10), ("b", 10, 20))["open_at_once"]["n"], 1)

    def test_a_lone_prompt_opens_nothing(self):
        self.assertEqual(juggle(("a", 0, 10), ("b", 5))["open_at_once"]["n"], 1)


class Switches(unittest.TestCase):
    def test_every_change_of_session(self):  # a b b a c: three changes
        self.assertEqual(juggle(("a", 0, 3), ("b", 1, 2), ("c", 4))["switches"], 3)

    def test_the_gap_must_be_under_an_hour(self):
        self.assertEqual(juggle(("a", 0), ("b", 59))["switches"], 1)
        self.assertEqual(juggle(("a", 0), ("b", 60))["switches"], 0)

    def test_not_across_midnight(self):  # 23:50 and 00:10 local
        self.assertEqual(juggle(("a", 14 * 60 + 50), ("b", 15 * 60 + 10))["switches"], 0)

    def test_top_day_and_median_skip_days_without_a_switch(self):
        r = juggle(("a", 0, DAY, DAY + 2, 2 * DAY, 3 * DAY, 3 * DAY + 2, 3 * DAY + 4),
                   ("b", 1, DAY + 1, DAY + 3, 3 * DAY + 1, 3 * DAY + 3, 3 * DAY + 5))  # 1, 3, 0 and 5 switches
        self.assertEqual((r["switches"], r["switches_top_day"], r["switches_median_day"]), (9, {"n": 5, "day": "2001-01-04"}, 3))


class Prompts(unittest.TestCase):
    def test_a_real_session_has_three_prompts_over_five_minutes(self):
        p = seq(("real", 0, 1, 5), ("short", 0, 1, 4), ("few", 0, 9))
        self.assertEqual(T.real_conversations(p), {"real"})

    A = [(m, "a", {}) for m in (0, 3, 6)]                   # a real session, for the others to stand beside

    def held(self, *more):
        r = block(*self.A, *more)
        return r["prompts"], r["conversations"], r["switches"]

    def test_a_session_of_two_words_is_not_held(self):
        self.assertEqual(self.held((1.5, "b", {})), (3, 1, 0))
        self.assertEqual(self.held(*((m, "b", {}) for m in (1, 4, 7))), (6, 2, 5))

    def test_a_prompt_mirrored_in_the_history_file_counts_once(self):
        self.assertEqual(self.held((1 / 60, "a", {"src": "toolx-history"})), (3, 1, 0))

    def test_the_same_second_in_another_tool_is_another_prompt(self):
        self.assertEqual(self.held(*((m, "a", {"src": "tooly"}) for m in (0, 3, 6)))[:2], (6, 2))

    def test_what_the_person_did_not_type_is_not_theirs(self):
        for extra in ({"sub": True}, {"auto": True}, {"who": "agent"}, {"inj": "heartbeat"}):
            self.assertEqual(self.held(*((m, "b", extra) for m in (1, 4, 7))), (3, 1, 0), extra)
        self.assertEqual(block(*self.A, (1, "b", {"inj": "heartbeat"}))["prompts_injected"], 1)

    def test_an_answer_to_an_agents_question_counts_and_typed_only_leaves_it_out(self):
        # a is typed into at minutes 0, 3 and 11; b at 1, 16 and 20, and answered through the ask step at 7
        r = block((0, "a", {}), (1, "b", {}), (3, "a", {}), (7, "b", {"trig": "send_user_message_async_question"}), (11, "a", {}), (16, "b", {}), (20, "b", {}))
        self.assertEqual((r["prompts"], r["prompts_injected"], r["prompts_answering"]), (7, 0, 1))
        self.assertEqual((r["conversations"], r["switches"]), (2, 5))                           # a b a b a b b
        self.assertEqual((r["typed_only"]["conversations"], r["typed_only"]["switches"]), (2, 3))  # a b a a b b

    def test_only_an_opening_tag_marks_a_message_as_injected(self):
        for text, want in (("<codex_delegation>\nx", "codex_delegation"), ("  <heartbeat>x", "heartbeat"), ("why <heartbeat>?", None),
                           ("<heartbeats>", None), ("<command-message>x", None), ("hello", None), (None, None)):
            self.assertEqual(mark_injected({}, text).get("inj"), want, text)

    def test_clockwork_prompts_are_ignored(self):
        self.assertEqual(self.held(*((10 * i + 2, "timer", {}) for i in range(1, 7))), (3, 1, 0))

    def test_prompts_without_a_session_are_counted_apart(self):
        r = block(*self.A, (1, None, {}))
        self.assertEqual((r["prompts"], r["conversations"], r["prompts_without_session"]), (3, 1, 1))


class Facts(unittest.TestCase):
    """What the film gets of it: numbers, times and the name of the tool, and nothing else."""

    def test_the_hour(self):
        got = juggled(block(*((m, "a", {}) for m in (0, 10, 20)), *((m, "b", {"src": "tooly"}) for m in (5, 15, 25))))
        self.assertEqual(got, {"hour": {"sessions": 2, "date": "2001-01-01", "from": "08:25", "to": "09:25", "switches": 5,
                                        "crew": ["toolx", "tooly"], "turns": [0, 1, 0, 1, 0, 1]},
                               "switches": 5, "switches_day": {"n": 5, "date": "2001-01-01"}})

    def test_the_number_and_the_picture_are_the_same_hour(self):
        for seed in range(40):
            rng = random.Random(seed)
            r = block(*((rng.uniform(0, 900), rng.choice("abcdefg"), {"src": rng.choice(["toolx", "tooly"])}) for _ in range(rng.randrange(8, 120))))
            f, top = juggled(r), r["convs_1h"]
            if not top["n"]:
                continue
            h = f["hour"]
            self.assertEqual((h["sessions"], h["date"], h["from"], h["to"]), (top["n"], top["day"], top["from"][11:16], top["to"][11:16]))
            self.assertEqual((len(h["crew"]), set(h["turns"]), len(h["turns"]) - 1), (h["sessions"], set(range(h["sessions"])), h["switches"]))
            self.assertTrue(all(a != b for a, b in zip(h["turns"], h["turns"][1:])))
            self.assertGreaterEqual(f["switches"], h["switches"])

    def test_an_hour_over_midnight(self):
        f = juggled(block(*((14 * 60 + 30 + m, s, {}) for m, s in ((0, "a"), (4, "b"), (11, "a"), (15, "b"), (22, "a"), (24, "b"), (39, "a"), (45, "b")))))
        self.assertEqual((f["hour"]["date"], f["hour"]["from"], f["hour"]["to"], f["hour"]["switches"], f["switches"]), ("2001-01-01", "23:15", "00:15", 7, 7))

    def test_the_clock_is_that_of_the_zone_the_user_gave(self):
        same = [(14 * 60 + m, "ab"[i % 2], {}) for i, m in enumerate((0, 4, 11, 15, 22, 25))]       # 23:00 to 23:25 in TZ
        for hours, day, start in ((2, "2001-01-01", "22:25"), (9, "2001-01-02", "05:25"), (-5, "2001-01-01", "15:25")):
            f = juggled(block(*same, tz=dt.timezone(dt.timedelta(hours=hours))))
            self.assertEqual((f["hour"]["date"], f["hour"]["from"], f["hour"]["sessions"], f["switches_day"]["date"]), (day, start, 2, day))

    def test_nothing_typed(self):
        self.assertEqual(juggled(block()), {"switches": 0})
        self.assertEqual(juggled({}), {"switches": 0})


if __name__ == "__main__":
    unittest.main()
