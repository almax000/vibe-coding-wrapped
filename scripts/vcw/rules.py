"""The fun part, as data: comparisons, titles, and what deserves a scene.

A rule names the fact paths it reads. If any of them is null the rule is skipped, so a rule can never
speak about something unknown. Its function gets the size (0 tiny .. 3 heavy) and those values.
"""
from __future__ import annotations

import math
import re

SIZES = ("tiny", "light", "regular", "heavy")


def get(facts, path):
    cur = facts
    for part in path.split("."):
        if isinstance(cur, list):
            cur = cur[int(part)] if part.isdigit() and int(part) < len(cur) else None
        else:
            cur = cur.get(part) if isinstance(cur, dict) else None
        if cur is None:
            return None
    return cur


def values(facts, uses):
    got = [get(facts, u) for u in uses]
    return None if any(v is None or v == [] for v in got) else got


def num(v):
    return f"{v:,}" if isinstance(v, int) else f"{v:,.1f}".removesuffix(".0") if isinstance(v, float) else str(v)


# ---------------------------------------------------------------- comparisons
# id, path, units of the fact per one item, smallest and largest count that still makes sense, en, zh, how.
# Starting at 1.5 keeps "0.01 working years" (and the word "1 films") out; the top end keeps out the unimaginable.
EQUIVALENTS = [
    ("code-pages", "code.lines_added", 50, 1.5, 500, "{} pages of code if you printed it", "打印出来有 {} 页代码", "lines added ÷ 50"),
    ("doors", "code.lines_added", 2 / .004233, 1.5, 60, "a printout as tall as {} doors", "打印成一长条，有 {} 扇门那么高", "lines added × 4.233 mm ÷ 2 m"),
    ("giraffes", "code.lines_added", 5.5 / .004233, 1.5, 60, "a printout as tall as {} giraffes", "打印成一长条，有 {} 头长颈鹿那么高", "lines added × 4.233 mm ÷ 5.5 m"),
    ("eiffel-towers", "code.lines_added", 330 / .004233, 1.5, 100, "a printout as tall as {} Eiffel Towers", "打印成一长条，有 {} 座埃菲尔铁塔那么高", "lines added × 4.233 mm ÷ 330 m"),
    ("everests", "code.lines_added", 8849 / .004233, 1.5, 50, "a printout as tall as {} Mount Everests", "打印成一长条，有 {} 座珠峰那么高", "lines added × 4.233 mm ÷ 8,849 m"),
    ("tic-tac-toe", "together.prompts", 9, 1.5, 20, "{} games of tic-tac-toe, one move per prompt", "一句话走一步，能下 {} 盘井字棋", "prompts ÷ 9"),
    ("chess", "together.prompts", 40, 1.5, 300, "{} games of chess, one move per prompt", "一句话走一步，能下 {} 盘国际象棋", "prompts ÷ 40"),
    ("go-games", "together.prompts", 125, 1.5, 1000, "{} games of Go, one stone per prompt", "一句话落一子，能下 {} 盘围棋", "prompts ÷ 125"),
    ("coffee-dates", "together.sessions", 1, 2, 60, "{} coffee dates, if every session were one", "如果每次会话都是一次咖啡约会，你们约了 {} 次", "sessions"),
    ("buses", "together.sessions", 50, 1.5, 40, "{} full buses, if every session took a seat", "如果每次会话占一个座位，能坐满 {} 辆大巴", "sessions ÷ 50"),
    ("jumbo-jets", "together.sessions", 400, 1.5, 300, "{} full jumbo jets, if every session took a seat", "如果每次会话占一个座位，能坐满 {} 架大型客机", "sessions ÷ 400"),
]


def equivalents(facts):
    out, per = [], {}
    for id_, path, unit, lo, hi, en, zh, how in EQUIVALENTS:
        v = values(facts, [path])
        if not v:
            continue
        x = v[0] / unit
        x = round(x) if x >= 10 else round(x, 1)
        if lo <= x <= hi:
            x = int(x) if x == int(x) else x
            # a count around a dozen is the easiest to picture
            out.append((abs(math.log10(x / 12)), {"id": id_, "value": x, "en": en.format(num(x)), "zh": zh.format(num(x)),
                                                  "uses": [path], "how": how}))
    picked = []
    for _, e in sorted(out, key=lambda r: (r[0], r[1]["id"])):
        per[e["uses"][0]] = per.get(e["uses"][0], 0) + 1
        if per[e["uses"][0]] <= 3:
            picked.append(e)
    return picked


def attempt(fn, *args):
    """A rule that trips over odd numbers is a rule that does not match; it must never cost anyone their facts.json."""
    try:
        return fn(*args)
    except (ArithmeticError, TypeError, ValueError, LookupError):
        return None


# ---------------------------------------------------------------- titles
def amount(n, zh):
    """A big number the way the film writes it (video/fair/words.js, `amount`): 9,245,620 is 925 万, or 9.2 million."""
    steps = [(1e8, " 亿", 2), (1e4, " 万", 1)] if zh else [(1e12, " trillion", 2), (1e9, " billion", 1), (1e6, " million", 1)]
    for i, (one, unit, digits) in enumerate(steps):
        # rounded the way JavaScript rounds, half up; and what rounds up to the next unit is written in that one
        if n >= one or (i + 1 < len(steps) and n >= steps[i + 1][0] and cut(n / steps[i + 1][0], steps[i + 1][2], zh) * steps[i + 1][0] >= one):
            v = cut(n / one, digits, zh)
            return (f"{v:,.0f}" if v == int(v) else f"{v:.{digits}f}".rstrip("0")) + unit
    return f"{round(n):,}"


def cut(v, digits, zh):
    digits = 0 if zh and v >= 10 else digits
    return math.floor(v * 10 ** digits + .5) / 10 ** digits


def clock(a, b):
    """The hours spent between two hours of the clock, if that is a fifth of all of them and more than an evening. A hundred hours will do whatever share they are: whoever codes at all hours has not coded less at night."""
    def fn(hod):
        h = sum(hod[a:b])
        return round(h) if h >= 100 or h >= 3 and h >= .2 * sum(hod) else None
    return fn


def least(n):
    return lambda v: v if v >= n else None


# The names there are, and nobody makes up another one. Each stands for one strength, never for how little somebody has used, nor for how many tools.
# id, en, zh, the figures it reads, when it is earned (the number for the line, or None), the line under it in English and in Chinese. The first one that is earned is the title.
# The line has the user's own figure, not the condition: that is what tells everybody why it is this name. It has to be read in three seconds: six Chinese characters and a number, or five or six short English words.
TITLES = [
    ("army", "ARMY OF ONE", "一人成军", ["together.subagents"], least(1000), "{} subagents deployed", "派出子代理 {} 次"),
    ("midnight", "MIDNIGHT LEGEND", "午夜战神", ["rhythm.hod"], clock(0, 5), "{} hours of coding after midnight", "凌晨编程 {} 小时"),
    ("dawn", "DAWN PATROL", "闻鸡起舞", ["rhythm.hod"], clock(5, 9), "{} hours of early-morning coding", "清晨编程 {} 小时"),
    ("word", "SAY THE WORD", "一呼百应", ["together.per_prompt.tool_calls", "together.prompts"], lambda x, said: round(x) if x >= 20 and said >= 10 else None,
     "{} tool calls per prompt", "每句话，agent 干 {} 步"),
    ("rain", "RAIN OR SHINE", "风雨无阻", ["span.streak.n"], least(14), "{} days in a row", "连续 {} 天写代码"),
    ("everywhere", "EVERYWHERE AT ONCE", "分身有术", ["juggle.day_max.n"], least(4), "{} projects in one day", "一天忙 {} 个项目"),
    ("golden", "GOLDEN TOUCH", "点石成金", ["code.launched"], least(3), "{} projects launched", "上线 {} 个项目"),
    ("mastermind", "MASTERMIND", "运筹帷幄", ["together.longest_run_h"], least(3), "One agent, {} hours nonstop", "agent 连干 {} 小时"),
    ("secret", "SECRET SAUCE", "独门秘籍", ["skills.made"], least(5), "{} homemade skills", "自己写了 {} 个 Skill"),
]
# and for everybody else there is the best day they had: the one the calendar bursts on, right before the name. Every one of them has such a day
STAR = ("star", "OVERNIGHT SENSATION", "一战成名")
BEST = [("day.tokens", 1e5, "{} tokens in one day", "一天 {} Token"), ("day.commits", 2, "{} commits in one day", "一天 {} 次提交"),
        ("day.tool_calls", 10, "{} tool calls in one day", "一天 {} 次工具调用"), ("span.active_days", 1, "{} days of coding", "写代码 {} 天")]


def called(title, name):
    return name.strip().lower() in (title["id"], title["en"].lower(), title["zh"])


def titles(facts, pick=None):
    """Those that were earned, the title first. pick: the one the user wants on the screen; it changes nothing if it was not earned."""
    out = []
    for id_, en, zh, uses, fn, why_en, why_zh in TITLES:
        v = values(facts, uses)
        n = attempt(fn, *v) if v else None
        if n is not None:
            out.append({"id": id_, "en": en, "zh": zh, "why_en": why_en.format(num(n)), "why_zh": why_zh.format(num(n)), "uses": list(uses)})
    path, n, why_en, why_zh = next(((p, get(facts, p), a, b) for p, low, a, b in BEST if (get(facts, p) or 0) >= low), (None, 0, "", ""))
    one = re.sub(r"^1 (\w+(?: \w+)??)s\b", r"1 \1", why_en.format(amount(n, False)))
    out.append(dict(zip(("id", "en", "zh"), STAR), why_en=one, why_zh=why_zh.format(amount(n, True)), uses=[path] if path else []))
    return sorted(out, key=lambda t: not (pick and called(t, pick)))


# ---------------------------------------------------------------- what deserves a scene
def up(x, lo, hi, a=.5, b=.95):
    """Nothing below lo; from a at lo to b at hi. Bounds may be given per size."""
    return None if x < lo else round(a + (b - a) * min(1, (x - lo) / ((hi - lo) or 1)), 3)


def lead_note(a):
    return {1: "one agent did everything: a duet"}.get(len(a), f"{len(a)} agents: a cast, with one lead")


MOMENTS = [
    ("lead", ["agents"], lambda s, a: (.88 if len(a) == 1 else .8, lead_note(a))),
    ("cast", ["agents"], lambda s, a: len(a) >= 2 and (up(len(a), 2, 6, .55, .85), f"all {len(a)} agents side by side, then who stayed the longest, with the answer kept back")),
    ("streak", ["span.streak.n"], lambda s, n: n >= 3 and (up(n, 3, (5, 14, 45, 150)[s], .45, .9), f"{n} days without a gap")),
    ("sessions", ["together.hour"], lambda s, h: h["sessions"] >= 2 and (up(h["sessions"], 2, (3, 5, 8, 14)[s], .3, .5),
        f"{h['sessions']} sessions the user kept going within one hour ({h['date']}, {h['from']} to {h['to']})): a detail, not a headline")),
    ("together", ["together.peak"], lambda s, p: p >= 2 and (up(p, 2, 12, .55, .96), f"{p} agents working at once, subagents included: always say so")),
    ("crowd", ["together.agents_24h", "together.peak"], lambda s, d, p: d["n"] >= 3 and d["n"] > p and (up(d["n"], 3, (10, 20, 80, 300)[s], .5, .95),
        f"{d['n']} agents did something within 24 hours, subagents included: say both, and never that they worked at once")),
    ("projects", ["juggle.days_2plus", "juggle.active_days"], lambda s, n, d: (up(n, 2, (4, 10, 80, 200)[s], .5, .9), f"{n} of {d} active days with more than one project pushed forward")),
    ("team", ["team"], lambda s, t: sum((t[k] or 0) >= 2 for k in ("handbacks", "advice", "reviews")) >= 2 and (
        up((t["handbacks"] or 0) + (t["advice"] or 0) + (t["reviews"] or 0), 4, (20, 60, 600, 5000)[s], .5, .86), "agents dealing with each other: reports, advice, approvals")),
    ("growth", ["growth"], lambda s, g: (g["times"] or 0) >= 1.5 and g["peak"]["n"] >= 10 and (up(g["times"], 1.5, 10, .5, .92), f"commits month by month: the best month has {g['times']} times the first one of this film; name both months")
        if len(g["months"]) >= 3 else g["week"] and g["week"]["n"] >= 5 and (up(g["week"]["n"], 5, 50, .5, .8), f"commits week by week, {g['week']['n']} in the best one: too few months to go by the month")),
    ("skills", ["skills.made"], lambda s, n: n >= 1 and (up(n, 1, (3, 6, 15, 50)[s], .5, .88), "skills the user wrote for their agents: ask them whether the number is right")),
    ("helpers", ["together.subagents"], lambda s, n: n >= 3 and (up(n, 3, (20, 80, 800, 6000)[s], .4, .8), "the subagents that agents sent out")),
    ("long-run", ["together.longest_run_h"], lambda s, h: h >= .5 and (up(h, .5, 10, .4, .8), "one agent that would not stop")),
    ("tokens", ["tokens.total"], lambda s, n: n > 0 and (.6 + .07 * s, "the volume of words that went by")),
    ("models", ["tokens.models_used"], lambda s, n: n >= 3 and (up(n, 3, 15, .4, .75), f"{n} models came and went")),
    ("code", ["code.commits", "code.lines_added"], lambda s, c, n: c >= 1 and (up(n, 0, (1000, 8000, 80000, 500000)[s], .55, .88), "what was built")),
    ("launched", ["code.launched"], lambda s, n: n >= 2 and (up(n, 2, (3, 5, 12, 40)[s], .66, .92), f"{n} projects out in the world: the total, and nothing about any one of them")),
    ("fun-counts", ["together.prompt_chars", "together.tool_calls"],
     lambda s, c, t: c > 0 and (.62, "a quick run of odd counts: pull requests, fixes, subagents, characters typed")),
]


def moments(facts):
    size, out = SIZES.index(facts["size"]), []
    for id_, uses, fn in MOMENTS:
        v = values(facts, uses)
        hit = v and attempt(fn, size, *v)
        if hit:
            out.append({"id": id_, "strength": round(hit[0], 2), "uses": uses, "note": hit[1]})
    return sorted(out, key=lambda m: (-m["strength"], m["id"]))
