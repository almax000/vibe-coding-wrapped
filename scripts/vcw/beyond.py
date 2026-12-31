"""What the logs of one tool do not tell by themselves: every tool with its hours day by day, also one the user can only tell about;
the total of all tokens, with the days whose logs are gone; how many projects were on the go in a month; the one day that stands out.

Nothing here is ever made up. What the user says (--told) is taken as said and marked as told; what is worked out is worked out from
a record of the same tool (estimate.py).
"""
from __future__ import annotations

import os
import re
from calendar import monthrange
from collections import Counter, defaultdict
from datetime import date, timedelta

from .collectors.collect_git import product_key

DAY = r"(\d{4}-\d{2}(?:-\d{2})?)"
TOLD = re.compile(rf"\s*(\w[\w .+-]{{0,23}}?)\s+{DAY}(?:\s*\.\.\s*{DAY})?(?:[\s,]+(\d+)\s*d(?:ays?)?)?(?:[\s,]+(\d+(?:\.\d+)?)\s*h(?:ours?)?)?\s*", re.I)
SIGNED = {"claude": "claude-code"}                         # what collect_git.py calls the hand in a commit, where it is not the name used here
NAMES = {"claude-code": "Claude Code", "codex": "Codex", "pi": "Pi", "opencode": "OpenCode", "gemini": "Gemini CLI", "cursor": "Cursor", "copilot": "GitHub Copilot",
         "aider": "Aider", "devin": "Devin", "jules": "Jules", "windsurf": "Windsurf", "amp": "Amp", "kimi": "Kimi"}   # the tools a commit can name
COLORS = {"cursor": "#ff5fa8", "github copilot": "#ffb199", "copilot": "#ffb199", "windsurf": "#00b8a9", "trae": "#ff4d6d", "kiro": "#e0ff8a"}
SPARE = ["#ff5fa8", "#ffb199", "#00b8a9", "#ff4d6d", "#e0ff8a"]
D = date.fromisoformat


def parse_told(text):
    """'Cursor 2025-03..2025-08 170d 1180h' -> ("Cursor", {"from", "to", "days", "hours"}): days and hours only if they were said. A month stands for all of it."""
    m = TOLD.fullmatch(text)
    if not m:
        raise ValueError(f"{text!r} is not like 'Cursor 2025-03..2025-08 170d 1180h' or 'Codex 2026-04-30'")
    name, a, b, days, hours = m.groups()

    def day(s, last):
        if len(s) == 7:
            s += f"-{monthrange(int(s[:4]), int(s[5:]))[1] if last else 1:02d}"
        return D(s)
    try:
        a, b = day(a, False), b and day(b, True)
    except (ValueError, IndexError):
        raise ValueError(f"{text!r}: there is no such date") from None
    if b and b < a:
        raise ValueError(f"{text!r}: it ends before it begins")
    if hours and not b:
        raise ValueError(f"{text!r}: over which time? Say FROM..TO")
    length = (b - a).days + 1 if b else None
    if days and (not b or not 0 < int(days) <= length) or hours and not 0 < float(hours) <= 24 * (int(days) if days else length):
        raise ValueError(f"{text!r}: that is more than fits between those days")
    return name, {"from": a.isoformat(), "to": b and b.isoformat(), "days": int(days) if days else None, "hours": float(hours) if hours else None}


def clip(told, since, until):
    """What of it lies in the window; days and hours in proportion. None if nothing does."""
    a, b = max(told["from"], since or told["from"]), min(told["to"] or told["from"], until)
    if a > b:
        return None
    part = ((D(b) - D(a)).days + 1) / ((D(told["to"] or told["from"]) - D(told["from"])).days + 1)
    return {**told, "from": a, "to": b if told["to"] else None, "days": told["days"] and max(1, round(told["days"] * part)), "hours": told["hours"] and told["hours"] * part}


def bits(days):
    a, b = D(min(days)), D(max(days))
    return {"from": a.isoformat(), "bits": "".join("01"[(a + timedelta(i)).isoformat() in days] for i in range((b - a).days + 1))}


def signed_first(rows):
    """{tool: the first day it had a hand in a commit of the user's}. rows: (day, commit) of those that count."""
    first = {}
    for day, c in rows:
        for a in c.get("ai") or ():
            a = SIGNED.get(a, a)
            first[a] = min(day, first.get(a, day))
    return first


def gaps(rows, logged, known):
    """What the commits say is missing here: ({tool: {"n", "from", "to"}} of tools that had a hand in commits and left no log, {"n", "of"}: days with a commit
    of the user's and no log of any agent, out of all since the first log). The second is None unless it is a lot: then it was probably another computer.
    rows: (day, commit) of those that count; logged: days with a log; known: tools that left one, or that the user told about."""
    silent, days = {}, {d for d, _ in rows if logged and d >= min(logged)}
    for day, c in rows:
        for a in {SIGNED.get(a, a) for a in c.get("ai") or ()} & NAMES.keys() - known:
            t = silent.setdefault(a, {"n": 0, "from": day, "to": day})
            t.update({"n": t["n"] + 1, "from": min(t["from"], day), "to": max(t["to"], day)})
    n = len(days - set(logged))
    return {a: t for a, t in silent.items() if t["n"] >= 3}, {"n": n, "of": len(days)} if n >= 10 and n >= len(days) / 5 else None


def tools(agents, per_source, *, told=None, account=None, signed=None, since=None, until=None):
    """Every tool, in the order in which they came: [{id, name, color, first, last, days, stayed, about, how, active, hours, hours_how}].

    hours: whole hours of this window. hours_how says of what: "typed" (the user was at it, as in agents[].hours), "running" (the tool keeps
    no record of when the user typed: the time it was at work), "told" (some or all of it is what the user says).
    days: those on which it was used. stayed: how long it was there, see stayed().
    first: the first day there is any sign of it: a log, its account, a commit it had a hand in, or what the user says.
    account: {day: tokens} from the vendor of Codex, whose days then stand for Codex. Returns the list, and the names that were told but cannot be used."""
    rows, lost = [], []
    told = {n.lower(): (n, t) for n, t in (told or {}).items()}
    for a in agents:
        src, on = per_source.get(a["id"]) or {}, a["active"]
        days, how = {(D(on["from"]) + timedelta(i)).isoformat() for i, b in enumerate(on["bits"]) if b == "1"}, "logs"
        last = max(days)
        if a["id"] == "codex" and any(account.values() if account else ()):
            days, how = {d for d, n in account.items() if n}, "account"
        _, said = told.pop(a["name"].lower(), None) or told.pop(a["id"], None) or (None, None)
        said = said and clip(said, since, until)
        typed = bool(a["hours"])
        hours = a["hours"] if typed else src.get("agent_wall_h") or 0
        if said and said["hours"]:
            hours += said["hours"]
        first = min(filter(None, (min(days), (signed or {}).get(a["id"]), said and said["from"])))
        last, n = max(last, *days, *([said["to"]] if said and said["to"] else [])), len(days) + (said and said["days"] or 0)
        counted = first == min(days) or bool(said and said["days"] and first == said["from"])          # else nobody knows on how many days it was used before the first log
        rows.append({"id": a["id"], "name": a["name"], "color": a["color"], "first": first, "last": last,
                     "days": n, "stayed": stayed(first, last, n if counted else None), "about": bool(said and said["days"]), "how": how, "active": bits(days),
                     "hours": max(1, round(hours)), "hours_how": "told" if said and said["hours"] else "typed" if typed else "running"})
    spare = iter([c for c in SPARE if c not in {r["color"] for r in rows}] * 9)
    for name, t in told.values():
        t = clip(t, since, until)
        if not t:
            continue
        if not t["to"]:                                    # a beginning and no end, of something that left no trace here
            lost.append(name)
            continue
        key = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-") or "tool"
        rows.append({"id": key, "name": name, "color": COLORS.get(name.lower()) or next(spare), "first": t["from"], "last": t["to"], "days": t["days"], "stayed": stayed(t["from"], t["to"], t["days"]), "about": True, "how": "told",
                     "active": None, "hours": round(t["hours"]) if t["hours"] else None, "hours_how": "told"})
    rows.sort(key=lambda r: (r["first"], r["id"]))
    return rows, lost


def stretch(first, last):
    """Calendar days from one to the other, both of them included."""
    return (D(last) - D(first)).days + 1


def stayed(first, last, used=None):
    """How long a tool was there, in days: from its first to its last, the ones between them included, whether it was used on them or not.
    used: on how many of them it was, if that is known. On less than a tenth of them, it dropped in now and then, and only those days count."""
    n = stretch(first, last)
    return used if used and used * 10 < n else n


def origin(rows, first, last):
    """Where it all began, if that was before the first log that is left: {tool, ym, days from then on, the first and the last included}."""
    if not rows or not last or rows[0]["first"] >= first:
        return None
    return {"tool": rows[0]["name"], "ym": rows[0]["first"][:7], "days": stretch(rows[0]["first"], last)}


def account_days(usage, since, until):
    """{day: tokens} out of what Codex says about its own account (codex_account.py). Its days are UTC days: good for a total, not for one day of the user's."""
    return {b["startDate"][:10]: b["tokens"] for b in (usage or {}).get("dailyUsageBuckets") or [] if (since or "") <= b["startDate"][:10] <= until}


def token_total(stats, account=None):
    """(all tokens as fully as they can be known, {"logged", "filled", "account"}). On top of what was logged: the days with prompts and no log, and
    answers whose log broke off, as estimate.py works them out. Where the vendor's own total is known, it stands for everything of that tool."""
    est, by = stats.get("estimates") or {}, (stats.get("tokens") or {}).get("by_source") or {}
    logged = {f: v.get("total") or 0 for f, v in by.items()}
    filled = Counter({f: v["tokens"] for f, v in ((est.get("gap_fill") or {}).get("by_family") or {}).items()})
    for key, v in (stats.get("partial_output") or {}).items():
        filled[key.split("|")[0]] += v["imputed_extra_out"]
    theirs = sum(account.values()) if account else 0
    if theirs:
        logged.pop("codex", None), filled.pop("codex", None)
    how = {"logged": sum(logged.values()), "filled": sum(filled.values()), "account": theirs}
    return sum(how.values()), how


def at_once(prompts, repos, projects, name_of, least=3):
    """In how many projects the user was at work in one month, on average over all months: {n, mean, months, from, least}, or None.
    prompts: {folder: {day: prompts}} of the folders that are projects (timecalc.multi_project). A project counts in a month if it got `least` prompts
    on some day of it. Folders of one product are one project: they are in the same repository, or in one that name_of calls the same, or share its name,
    also as its beginning (site, site-app), if that is five letters or more: a shorter one says too little."""
    home, flat = os.path.expanduser("~"), lambda s: re.sub(r"[^a-z0-9]", "", s.lower())
    full = lambda p: os.path.normpath(home + p[1:] if p.startswith("~") else p)
    base = lambda p: flat(product_key(os.path.basename(full(p))))
    mine = {p["project_key"]: name_of(p) for p in projects or [] if p.get("yours")}
    at = {full(f): mine[r["project_key"]] for r in repos or [] if r.get("project_key") in mine for f in [*(r.get("folders") or []), r.get("path")] if f}
    named = {flat(product_key(p[k])): mine[p["project_key"]] for k in ("name", "label") for p in projects or [] if p.get("yours") and p.get(k)}
    for f, k in at.items():
        named.setdefault(base(f), k)
    named.pop("", None)

    def product(folder):
        b = base(folder)
        near = (k for n, k in named.items() if len(n) >= 5 and (b.startswith(n) or len(b) >= 5 and n.startswith(b)))
        return at.get(full(folder)) or named.get(b) or next(near, "folder:" + b)
    per, months = defaultdict(Counter), defaultdict(set)
    for folder, days in (prompts or {}).items():
        k = product(folder)
        for day, n in days.items():
            per[day][k] += n
    for day, c in per.items():
        months[day[:7]] |= {k for k, n in c.items() if n >= least}
    v = [len(months[m]) for m in sorted(months)]
    if not v or max(v) < 2:
        return None
    mean = round(sum(v) / len(v), 2)
    return {"n": round(mean), "mean": mean, "months": v, "from": min(months), "least": least}


def one_day(**counts):
    """The day that stands out: the one on which these counts, each against its own best day, come to the most together. {date, and each count on that day}"""
    top = {k: max(v.values(), default=0) for k, v in counts.items()}
    days = set().union(*counts.values())
    if not days or not any(top.values()):
        return None
    best = max(days, key=lambda d: (sum(v.get(d, 0) / top[k] for k, v in counts.items() if top[k]), d))
    return {"date": best, **{k: v.get(best, 0) for k, v in counts.items()}}
