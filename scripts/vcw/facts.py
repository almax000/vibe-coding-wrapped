"""stats.json plus the commit list -> facts.json, the only file a film may read. Shape: docs/DATA.md.

    python3 -m vcw.facts --stats stats.json --data DIR --kind year --since 2026-01-01 --until 2026-12-31 --tz Asia/Tokyo --out facts.json
"""
from __future__ import annotations

import argparse
import getpass
import gzip
import json
import os
import re
import sys
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta, timezone

from . import beyond, rules
from .roots import atomic_open
from .collectors.collect_git import product_key
from .leave_out import flat, on_github
from .timecalc import longest_streak, machine_tz, named_tz

HERE = os.path.dirname(os.path.abspath(__file__))
AGENTS = {"claude-code": ("Claude Code", "#ff7038"), "codex": ("Codex", "#eef1ff"), "pi": ("Pi", "#b6ff5c"),
          "opencode": ("OpenCode", "#4fb6ff"), "gemini": ("Gemini CLI", "#5a6cff"), "hermes": ("Hermes", "#ffd23f"),
          "zcode": ("ZCode", "#a884ff"), "qoder": ("Qoder", "#4dffc3")}
SPARE_COLORS = ["#ff4fd8", "#ff4d6d", "#00b8a9", "#ff2e2e", "#e0ff8a", "#ffb199"]
NO_PROMPTS = {"zcode", "qoder"}  # these keep no record of when the person typed
NO_CLOCK = {"qoder"}             # its records carry no time of their own, only the date of the file
BLOCKS = {
    "span": {"first": None, "last": None, "days": None, "active_days": None, "streak": None},
    "origin": {"tool": None, "ym": None, "days": None},
    "agents": [],
    "tools": [],
    "time": {"hours": None, "hours_low": None, "hours_high": None, "agent_hours": None, "hours_told": None, "hours_all": None},
    "rhythm": {"hod": []},  # for two of the titles, and for the tune of the circus
    "together": {"hour": None, "switches": None, "switches_day": None, "peak": None, "peak_date": None, "sessions": None, "subagents": None,
                 "longest_run_h": None, "prompts": None, "prompt_chars": None, "tool_calls": None, "compactions": None, "agents_24h": None, "squad": None, "per_prompt": None},
    "juggle": {"days": None, "active_days": None, "days_2plus": None, "longest_run": None, "longest_run_at": None, "day_max": None, "names": None},
    "team": {"talk": None, "reviews": None, "advice": None, "advice_by_subagents": None, "handbacks": None, "naps": None, "alarms": None,
             "questions": None, "workflows": None},
    "tokens": {"total": None, "observed": None, "how": None, "out": None, "requests": None, "models": [], "models_used": None, "busiest_day": None, "by_month": []},
    "code": {"commits": None, "lines_added": None, "lines_deleted": None, "files_created": None, "ai_commits": None,
             "ai_share": None, "languages": [], "projects": None, "launched": None, "explorations": None, "parallel": None, "fixes": None, "features": None,
             "prs": None, "active_days": None, "busiest_day": None},
    "day": {"date": None, "commits": None, "subagents": None, "tokens": None, "tool_calls": None},
    "growth": {"months": [], "first": None, "peak": None, "times": None, "recent": None, "weeks": None, "week": None},
    "skills": {"made": None, "revisions": None, "runs": None, "top": None, "names": None},
}


class PrivacyError(Exception):
    pass


def normalize(model):
    """One spelling for one model: lower case, no provider in front and no suffix like [1m] behind."""
    m = (model or "").strip().lower()
    if "/" in m:
        m = m.rsplit("/", 1)[1]
    m = re.sub(r"\[[^\]]*\]$", "", m)
    # Bedrock (us.anthropic.claude-x-20250929-v1:0) and Vertex (claude-x@20250929) spell the same models differently
    m = re.sub(r"^(?:(?:us|eu|apac|jp|global)\.)?anthropic\.", "", m)
    m = re.sub(r"-v\d+(:\d+)?$", "", m) if m.startswith("claude-") else m
    return re.sub(r"@(\d{8})$", r"-\1", m)


def h1(x):
    """Hours: one decimal, or two below an hour so that a short visit is not rounded away."""
    return None if x is None else round(x, 1 if x >= 1 else 2)


def day_bits(days):
    """Sorted dates -> {"from": the first, "bits": "1101..."}, one character a day up to the last. Whoever draws two agents can see them overlap."""
    a, on = date.fromisoformat(days[0]), set(days)
    return {"from": days[0], "bits": "".join("01"[(a + timedelta(n)).isoformat() in on] for n in range((date.fromisoformat(days[-1]) - a).days + 1))}


def names(ids):
    return " and ".join(AGENTS.get(i, ("Another agent",))[0] for i in sorted(ids))


# ---------------------------------------------------------------- model names
# Labels are built from known words only. A custom provider can put a host, a path or a person in a model id.
VENDORS = {"deepseek": "DeepSeek", "gemini": "Gemini", "glm": "GLM", "kimi": "Kimi", "qwen": "Qwen", "grok": "Grok",
           "minimax": "MiniMax", "mimo": "MiMo", "llama": "Llama", "mistral": "Mistral", "devstral": "Devstral",
           "codestral": "Codestral", "step": "Step", "gemma": "Gemma", "muse": "Muse", "doubao": "Doubao", "hunyuan": "Hunyuan"}
VARIANTS = {"codex", "mini", "nano", "pro", "max", "plus", "turbo", "spark", "sol", "terra", "luna", "astra", "flash", "flashx",
            "lite", "coder", "code", "chat", "reasoner", "large", "medium", "small", "air", "highspeed", "thinking", "instruct"}


def model_label(raw):
    m = normalize(raw)
    c = re.search(r"(opus|sonnet|haiku|fable|mythos)", m) if m.startswith("claude-") else None
    if c:
        after = re.match(r"-(\d{1,2})(?!\d)(?:[-.](\d{1,2})(?!\d))?", m[c.end():])
        before = re.match(r"claude-(\d)(?:[-.](\d))?-$", m[:c.start()])
        v = after or before
        return c[1].capitalize() + (" " + ".".join(x for x in v.groups() if x) if v else "")
    if m == "codex-auto-review":
        return "Codex Auto Review"
    g = re.match(r"(gpt-\d{1,2}(?:\.\d{1,2})?o?|o\d)(?=-|$)", m)
    if g:
        head, rest = g[1].replace("gpt", "GPT"), m[g.end():]
    else:
        g = re.match(r"([a-z]+)-?", m)
        if not g or g[1] not in VENDORS:
            return "Other model"
        head, rest = VENDORS[g[1]], m[g.end():]
    words = [head]
    for w in rest.strip("-").split("-"):
        if re.fullmatch(r"[vkmr]?\d{1,2}(\.\d{1,2})?[a-z]?", w):
            words.append(w.upper() if w[0].isalpha() else w)
        elif w in VARIANTS:
            words.append(w.capitalize())
        else:
            break
    return " ".join(words)


# ---------------------------------------------------------------- blocks
def by_month(day_values, key, fmt):
    m = Counter()
    for d, v in day_values.items():
        m[d[:7]] += v
    return [{"m": k, key: fmt(v)} for k, v in sorted(m.items())]


def as_one(same):
    """What a name is filed under: product_key, and what the user says is one thing (["A=B", ...]) under the first of the names."""
    alias = {}
    for pair in same or ():
        a, *rest = (product_key(x.strip()) for x in pair.split("="))
        alias.update((b, a) for b in rest)
    return lambda name: alias.get(product_key(name), product_key(name))


def projects_in_window(records, touched, since, until, confirmed=(), gone=(), same=()):
    """[(name, launched, signs)], one per product. Local projects count when the user committed to them in the window, their
    GitHub repositories without a local copy when they were alive in it. Anything the user names counts as launched, unless it is one they left out (gone) and no other here is called that.
    confirmed: "NAME", or "NAME=2" for a repository that holds two products that are out in the world; same: "A=B" for two names of one product."""
    found, key_of = {}, as_one(same)
    for p in records:
        if not p.get("yours"):
            continue
        if p["project_key"].startswith("gh:"):
            if (p.get("createdAt") or "")[:10] > until or (since and (p.get("pushedAt") or "9999")[:10] < since):
                continue
        elif p["project_key"] not in touched:
            continue
        key = key_of(p["label"]) if p.get("label") else p["project_key"]
        name, signs = found.get(key, (p.get("label"), set()))
        found[key] = (name, signs | set(p.get("launch_signs") or []))
    more = []
    for said in confirmed:
        n, holds = re.fullmatch(r"(.*?)(?:\s*=\s*(\d{1,2}))?", said).groups()
        if key_of(n) in gone and key_of(n) not in found:
            continue
        name, signs = found.get(key_of(n), (n, set()))
        found[key_of(n)] = (name, signs | {"the user says so"})
        more += [(f"{name or n}, no. {i}", {"the user says so"}) for i in range(2, int(holds or 1) + 1)]
    return sorted(((n or "unnamed", bool(s), sorted(s)) for n, s in [*found.values(), *more]), key=lambda r: (not r[1], r[0].lower()))


def counted(commits, tz, since=None, until=None):
    """(moment, day in --tz, commit, whether it counts as the user's) for the medium tier of collect_git.py (its in_tier) inside the window."""
    mine, everyone = Counter(), Counter()
    for c in commits:  # ownership of a project is judged on its whole history, not on the window
        everyone[c.get("proj")] += 1
        mine[c.get("proj")] += c.get("aid") == "self"
    for c in commits:
        if c.get("bucket") not in ("default", "branch", "archive") or c.get("merge") or c.get("rw_dup_of"):
            continue
        try:
            when = datetime.fromisoformat(c["ad"].replace("Z", "+00:00")).astimezone(tz)
        except (KeyError, ValueError, OverflowError, AttributeError):
            continue
        day = when.date().isoformat()
        if (since and day < since) or (until and day > until):
            continue
        who, proj = c.get("aid") or "", c.get("proj")
        yield when, day, c, who == "self" or (who.startswith("agent:") and mine[proj] / everyone[proj] >= .5)


def printable(name):
    return re.sub(r"[/\\@]", " ", name).strip()


def ticked(names, yes):
    """Of these names the ones the user said yes to."""
    yes = {y.lower() for y in yes or ()}
    return [n for n in names if n.lower() in yes]


def stage(who, repos, projects):
    """What the user calls the projects of these folders: as in the list of projects, or the name of the folder."""
    label = {p["project_key"]: p.get("label") or p.get("name") for p in projects or []}
    known = {flat(f): label.get(r.get("project_key")) for r in repos or [] for f in r.get("folders") or []}
    names = [printable(known.get(flat(f)) or f.rsplit("/", 1)[-1]) for f in who or [] if "/" in f]
    return list(dict.fromkeys(n for n in names if n))


def skills_block(commits, tz, since, until, runs, not_mine=()):
    """Skills and custom commands the user wrote, told apart by name: over all the history that was read, the file first appears in a
    commit that counts as theirs, not in an import and not next to an installer's lock file. Renamed ones count under the first name.
    runs: how often each was called in the window, by fingerprint; None when no log can tell. not_mine: names the user says are not theirs.
    Returns (the block without any name, [{"name", "day", "runs", "made" in the window}], the most used first)."""
    not_mine = {n.lower() for n in not_mine}
    first, edits = {}, Counter()
    rows = sorted(((when, i, day, c, own) for i, (when, day, c, own) in enumerate(counted(commits, tz)) if c.get("skills")), key=lambda r: r[:2])
    for _, _, day, c, own in rows:
        for s in c["skills"]:
            if s["new"]:
                first.setdefault(s["id"], {"day": day, "own": own and not c.get("bulk"), "calls": set(), "name": s.get("name")})
    mine = {k: v for k, v in first.items() if v["own"] and v["day"] <= until and (v["name"] or "").lower() not in not_mine}
    for _, _, day, c, own in rows:
        for s in c["skills"]:
            if s["id"] in mine:
                mine[s["id"]]["calls"] |= {s["id"], *s.get("also", ())}
                edits[s["id"]] += own and not s["new"] and (since or "") <= day <= until
    made = sorted((v["day"], k) for k, v in mine.items() if v["day"] >= (since or ""))
    if not made:
        return None, [{"name": printable(v["name"]), "day": v["day"], "runs": None, "made": False} for v in mine.values() if v["name"]]
    ran = {k: sum(runs.get(x, 0) for x in v["calls"]) for k, v in mine.items()} if runs is not None else {}
    best = max(ran, key=lambda k: (ran[k], k), default=None)
    rows = [{"name": printable(v["name"]), "day": v["day"], "runs": ran.get(k), "made": v["day"] >= (since or "")} for k, v in mine.items() if v["name"]]
    rows.sort(key=lambda r: (not r["made"], -(r["runs"] or 0), r["day"], r["name"]))
    return {"made": len(made), "revisions": sum(edits.values()), "runs": sum(ran.values()) if ran else None,
            "top": {"runs": ran[best], "name": printable(mine[best]["name"] or "") or None} if best and ran[best] else None, "names": None}, rows


def code_block(commits, tz, since, until):
    """The user's commits in the window. Lines and files leave out generated files and bulk commits (imports, mass renames), which still
    count as commits."""
    out, days, langs, kinds, created, projects, others = Counter(), Counter(), Counter(), Counter(), set(), set(), 0
    for _, day, c, own in counted(commits, tz, since, until):
        proj = c.get("proj")
        if not own:
            others += 1
            continue
        out["commits"] += 1
        out["ai"] += bool(c.get("ai"))
        days[day] += 1
        projects.add(proj)
        if c.get("cc"):
            kinds[c["cc"]] += 1
        for path, _ext, cls, lang, added, deleted, new in [] if c.get("bulk") else c.get("files") or []:
            if cls == "generated":
                continue
            out["added"] += added or 0
            out["deleted"] += deleted or 0
            if new:
                created.add((proj, path))
            if lang and cls in ("source", "test"):
                langs[lang] += added or 0
    if not out["commits"]:
        return None, days, others, projects
    heads = langs.pop("C/C++", 0)  # what collect_git calls a .h file; no language of its own, so it goes to the one it is here for
    if heads:
        langs[max(("C", "C++", "Objective-C"), key=lambda k: langs[k])] += heads
    best = max(days.items(), key=lambda kv: (kv[1], kv[0]))
    return {"commits": out["commits"], "lines_added": out["added"], "lines_deleted": out["deleted"], "files_created": len(created),
            "ai_commits": out["ai"], "ai_share": round(out["ai"] / out["commits"], 4),
            "languages": [{"name": k, "lines": v} for k, v in langs.most_common() if v],
            "projects": len(projects), "launched": None, "explorations": None, "parallel": None,
            # only the commits that say what they are ("fix: ...", "feat: ..."); unknown when this person does not write them that way
            "fixes": sum(kinds[k] for k in ("fix", "bugfix", "hotfix")) if kinds else None,
            "features": sum(kinds[k] for k in ("feat", "feature")) if kinds else None, "prs": None,
            "active_days": len(days), "busiest_day": {"date": best[0], "commits": best[1]}}, days, others, projects


def growth_block(days, until):
    """Commits month by month, empty months too, and how far the best month is above the first. A first month whose commits lie
    within two weeks is no month to measure from: the next one with a commit is. Fewer than three months are told by the week
    as well, Monday to Sunday. None if there are neither two months nor three weeks."""
    n, w = Counter(), Counter()
    for d, k in days.items():
        n[d[:7]] += k
        day = date.fromisoformat(d)
        w[day - timedelta(day.weekday())] += k
    first, last = min(n), max(n)
    y, m = map(int, first.split("-"))
    months = []
    while (ym := f"{y:04d}-{m:02d}") <= last:
        months.append(ym)
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    weeks = [min(w) + timedelta(7 * i) for i in range((max(w) - min(w)).days // 7 + 1)] if len(months) < 3 else []
    if len(n) < 2 and len(weeks) < 3:
        return None
    best = min(w, key=lambda d: (-w[d], d))
    began = [date.fromisoformat(d) for d in days if d[:7] == first]
    base = first if len(n) < 2 or (max(began) - min(began)).days >= 14 else next(ym for ym in months[1:] if n[ym])
    peak, end = min(n, key=lambda ym: (-n[ym], ym)), date.fromisoformat(until)
    x = n[peak] / n[base]
    late = sum(k for d, k in days.items() if (end - date.fromisoformat(d)).days < 90)
    return {"months": [{"ym": ym, "commits": n[ym], "partial": ym == until[:7] and (end + timedelta(1)).day != 1} for ym in months],
            "first": {"ym": base, "n": n[base]}, "peak": {"ym": peak, "n": n[peak]},
            "times": None if peak <= base else int(x) if x >= 10 else round(x, 1),  # never rounded up to more than it was
            # with a history of under half a year "lately" is most of it, and says nothing
            "recent": {"days": 90, "n": late, "share": round(late / sum(n.values()), 2)} if (end - min(began)).days >= 180 else None,
            "weeks": [{"from": d.isoformat(), "commits": w[d]} for d in weeks] if len(weeks) >= 3 else None,
            "week": {"from": best.isoformat(), "n": w[best]} if len(weeks) >= 3 else None}


def token_block(stats, agents, account=None):
    """(tokens, its state). total is as full as it can be known (beyond.token_total); everything else is what was logged."""
    t = stats.get("tokens") or {}
    g = t.get("grand") or {}
    total = g.get("total") or 0
    silent = {a for a in agents if not ((t.get("by_source") or {}).get(a) or {}).get("total")}
    full, how = beyond.token_total(stats, account)
    if not total:
        why = f"{names(silent)} logged no token counts here" if silent else "no agent activity in this window"
        if not how["account"]:
            return None, ("none", why)
        return ({"total": full, "observed": 0, "how": how, "out": None, "requests": 0, "models": [], "models_used": 0, "busiest_day": None, "by_month": []},
                ("partial", why + "; the total is what Codex says about its account"))
    models = Counter()
    for raw, v in (t.get("by_model") or {}).items():
        if v.get("total"):
            models[model_label(raw)] += v["total"]
    rows = [{"name": k, "tokens": n, "share": round(n / total, 4)} for k, n in sorted(models.items(), key=lambda kv: (-kv[1], kv[0]))]
    logged = [(d["day"], d["tokens"]) for d in t.get("top_days_observed") or [] if d["tokens"]]
    logged = logged or [(d, v["total"]) for d, v in (t.get("by_day") or {}).items()]
    best = max(logged, key=lambda kv: (kv[1], kv[0]), default=None)
    tokens = {"total": max(full, 0), "observed": total, "how": how, "out": g.get("out", 0), "requests": g.get("requests", 0), "models": rows, "models_used": len(rows),
              "busiest_day": {"date": best[0], "tokens": best[1]} if best else None,
              "by_month": by_month({d: v["total"] for d, v in (t.get("by_day") or {}).items()}, "tokens", int)}
    whys = [f"{names(silent)} logged no token counts"] if silent else []
    split = stats.get("imputed_split_tokens") or {}
    guess = sum(split.values()) / total
    if sum(v for k, v in split.items() if k.endswith("|none")) / total > .05:
        tokens["out"] = None
        whys.append(f"{max(1, round(guess * 100))}% of tokens survive only as a total, so there is no input and output split")
    elif guess > .05:
        whys.append(f"{round(guess * 100)}% of tokens survive only as a total; their input and output split follows the rest")
    # days with prompts and no usage: the tool has usually deleted those logs already
    side, gap = stats.get("aggregate_sidecars") or {}, set()
    for key, v in (stats.get("family_day") or {}).items():
        fam, day = key.split("|")
        s = side.get(fam) or {}
        covered = (s.get("first") or "9999")[:10] <= day <= (s.get("cutoff") or "0000")
        if v.get("prompts") and not any(v.get(x) for x in ("in", "out", "cr", "cw5m", "cw1h")) and not covered and fam not in silent:
            gap.add(day)
    if len(gap) >= 3:
        whys.append(f"{len(gap)} days have prompts but no token counts, usually because the tool had already deleted those logs" + ("; the total has them at the rate of the nearest days that were logged" if how["filled"] else ""))
    return tokens, ("partial", "; ".join(whys)) if whys else ("ok", None)


def build(stats, commits=None, *, kind="career", since=None, until=None, tz=None, git_note=None, projects=None, confirmed=(), prs=None,
          listing=None, left_out=None, repos=None, not_mine=(), show=None, ask=None, same=(), told=None, account=None, title=None):
    """commits: the records of git.commits.jsonl.gz, or None when Git was not read (git_note says why).
    projects: git.projects.json; confirmed: names of projects the user called launched; prs: from github.py;
    listing: a list that receives (name, launched, signs) for the user's eyes, never for facts.json; left_out: left-out.json;
    repos: git.repos.json. show: what the user said yes to, {"skills": [name], "projects": [name]}: nothing else of the kind
    gets into the result. ask: a dict that receives what they can be asked about, with the names.
    same: names of one product, "A=B"; told: {tool: what the user says about it} (beyond.parse_told); account: what Codex says about its account
    (codex_account.py). It does not say which project the tokens went to, so it is of no use once a project is left out."""
    show, ask = show or {}, {} if ask is None else ask
    ask.update(skills=[], older=[], strangers=[], stage=None, endless=[], silent={}, elsewhere=None)
    tzname = tz or stats.get("timezone") or machine_tz()
    zone = named_tz(tzname)
    until = until or datetime.now(zone).date().isoformat()
    T = (stats.get("time") or {}).get("aggressive") or {}
    low = (stats.get("time") or {}).get("conservative") or {}
    counts, tok = stats.get("counts") or {}, stats.get("tokens") or {}
    real = {f: d for f, d in ((stats.get("days") or {}).get("by_source") or {}).items() if d and f != "shellhist"}
    prompts = {f: n for f, n in (counts.get("human_prompts") or {}).items() if f in real}
    nprompts, per = sum(prompts.values()), T.get("per_source") or {}
    days = sorted(set().union(*real.values())) if real else []
    F = {k: json.loads(json.dumps(v)) for k, v in BLOCKS.items()}
    have = {k: ("none", "no agent activity in this window") for k in BLOCKS}

    # ---- code
    if commits is None:
        have["code"] = ("none", git_note or "Git was not scanned")
        commit_days = {}
    else:
        block, commit_days, others, touched = code_block(commits, zone, since, until)
        if block:
            rows = projects_in_window(projects or [], touched, since, until, confirmed, {product_key(flat(x).rsplit("/", 1)[-1]) for x in (left_out or {}).get("asked", {})}, same)
            if rows:
                block.update(projects=len(rows), launched=sum(r[1] for r in rows), explorations=sum(not r[1] for r in rows))
                if listing is not None:
                    listing.extend(rows)
            if prs and (prs.get("since"), prs.get("until")) == (since, until) and on_github(left_out) == (prs.get("without", []), True):
                block["prs"] = {k: prs.get(k) for k in ("opened", "merged", "reworked", "rounds")}   # not how many were closed: it reads as "only so few came back"; not the reviews: those are of other people's work
            key_of = as_one(same)
            block["parallel"] = beyond.at_once((stats.get("multi_project") or {}).get("prompts"), repos, projects, lambda p: key_of(p["label"]) if p.get("label") else p["project_key"])
            F["code"] = block
            have["code"] = ("partial", git_note) if git_note else ("ok", None)
            grown = growth_block(commit_days, until)
            F["growth"], have["growth"] = grown or F["growth"], have["code"] if grown else ("none", "all commits lie within a month, and within two weeks of it")
        else:
            have["code"] = ("none", f"no commits by you in this window, only {others} by other names" if others else "no commits by you in this window")

        crafted, rows = skills_block(commits, zone, since, until, stats.get("skill_runs") if "claude-code" in real else None, not_mine)
        theirs = {(s.get("name") or "").lower() for c in commits for s in c.get("skills") or ()}
        ask["older"], ask["strangers"] = [r["name"] for r in rows], [n for n in not_mine if n.lower() not in theirs]
        if crafted:
            best = (crafted["top"] or {}).get("name")            # an older one is worth a question only if it is the one they used most
            ask["skills"], ask["older"] = [r for r in rows if r["made"] or r["name"] == best], [r["name"] for r in rows if not r["made"] and r["name"] != best]
            crafted["names"] = ticked([r["name"] for r in ask["skills"] if r["made"]], show.get("skills")) or None
            if crafted["top"]:
                crafted["top"]["name"] = next(iter(ticked([crafted["top"]["name"] or ""], show.get("skills"))), None)
        F["skills"] = crafted or F["skills"]
        have["skills"] = have["code"] if crafted and have["code"][0] != "none" else ("none", "no skill or custom command of yours was found in the repositories")
    if have["code"][0] == "none":
        have["growth"] = have["code"]
    if commits is None:
        have["skills"] = have["code"]

    # ---- agents
    rows, spare = [], iter(SPARE_COLORS * 9)
    for f in sorted(real):
        p = per.get(f) or {}
        hours = p.get("human_h", 0.0) if prompts.get(f) else None if f in NO_PROMPTS else 0.0
        name, color = AGENTS.get(f) or ("Another agent", next(spare))
        rows.append({"id": f, "name": name, "color": color, "lead": False, "hours": hours, "share": None, "days": len(real[f]),
                     "first": real[f][0], "last": real[f][-1], "active": day_bits(real[f]), "tokens": ((tok.get("by_source") or {}).get(f) or {}).get("total") or None,
                     "_work": p.get("agent_hours_sum", 0)})
    rows.sort(key=lambda r: (-(r["hours"] or 0), -r["_work"], -(r["tokens"] or 0), r["id"]))
    summed = sum(r["hours"] or 0 for r in rows)
    for i, r in enumerate(rows):
        r.pop("_work")
        r["lead"] = i == 0
        r["share"] = round(r["hours"] / summed, 4) if summed and r["hours"] is not None else None
        r["hours"] = h1(r["hours"])
    F["agents"] = rows
    whole = any(a["id"] == "codex" for a in rows) and not (left_out or {}).get("asked")
    account = beyond.account_days(account, since, until) if whole else {}
    theirs = [(day, c) for _, day, c, own in counted(commits or (), zone, since, until) if own]
    signed = beyond.signed_first(theirs)
    spoken = {n.lower() for n in told or {}}
    ask["silent"], ask["elsewhere"] = beyond.gaps(theirs, days, set(real) | {a for a, n in beyond.NAMES.items() if spoken & {a, n.lower()}})
    F["tools"], ask["endless"] = beyond.tools(rows, per, told=told, account=account, signed=signed, since=since, until=until)
    mute = {f for f in real if f in NO_PROMPTS and not prompts.get(f)}
    quiet = f"{names(mute)} keep{'s' * (len(mute) == 1)} no record of when you typed" if mute else None
    if rows:
        have["agents"] = ("partial", quiet + f", so {'its' if len(mute) == 1 else 'their'} hours are unknown") if mute else ("ok", None)

    # ---- time and rhythm
    hours = T.get("human_hours") or 0
    work = sum((per.get(f) or {}).get("agent_hours_sum", 0) for f in real if f not in NO_CLOCK)
    if nprompts and hours:
        F["time"].update(hours=h1(hours), hours_low=h1(low.get("human_hours") or 0), hours_high=h1(hours), agent_hours=h1(work))
        have["time"] = have["rhythm"] = ("partial", quiet) if mute else ("ok", None)
        F["rhythm"] = {"hod": [round(x, 2) for x in T.get("hour_of_day_human_h") or [0] * 24]}
    elif rows:
        why = quiet or "no prompts typed by you were logged in this window"
        have["time"], have["rhythm"] = ("partial" if work else "none", why), ("none", why)
        F["time"]["agent_hours"] = h1(work) if work else None
    said = sum(t["hours"] - round(next((a["hours"] or 0 for a in rows if a["id"] == t["id"]), 0)) for t in F["tools"] if t["hours_how"] == "told" and t["hours"])
    if said or F["time"]["hours"]:
        F["time"].update(hours_told=said, hours_all=round((F["time"]["hours"] or 0) + said))
        if have["time"][0] == "none":
            have["time"] = ("partial", "these are only the hours the user told about")
    if F["tools"]:
        have["tools"] = have["agents"] if rows else ("partial", "only what the user told about")

    # ---- span: only days with a logged event; padding around prompts must not invent a day
    basis = days or sorted(commit_days)
    if basis:
        n, a, b = longest_streak(basis)
        F["span"] = {"first": basis[0], "last": basis[-1], "active_days": len(basis),
                     "days": (date.fromisoformat(basis[-1]) - date.fromisoformat(basis[0])).days + 1,
                     "streak": {"n": n, "from": a, "to": b}}
        have["span"] = ("ok", None) if days else ("partial", "no agent logs, so these are the days with a commit")
        began = beyond.origin(F["tools"], basis[0], basis[-1])
        F["origin"], have["origin"] = began or F["origin"], ("ok", None) if began else ("none", "it began with the first day in span")

    # shell history outlives agent logs: starts before a tool's first log mean older logs are gone
    lost = {}
    for tool, seen in ((stats.get("days") or {}).get("shell_starts") or {}).items():
        f = "claude-code" if tool == "claude" else tool
        early = [d for d in seen if d < real[f][0]] if f in real else seen if f in AGENTS else []
        if len(early) >= 3:
            lost[f] = len(early)
    if lost:
        f = max(lost, key=lambda k: (lost[k], k))
        why = f"your shell history shows {names([f])} started on {lost[f]} days that have no logs left, so the real total is higher"
        for k in ("span", "time") if real else ():
            if have[k][0] != "none":
                have[k] = ("partial", "; ".join(w for w in (have[k][1], why) if w))

    # ---- together
    if rows:
        clocked = set(real) - NO_CLOCK
        F["together"]["sessions"] = counts.get("sessions") or 0
        F["together"]["prompts"] = nprompts if set(real) - mute else None
        F["together"]["prompt_chars"] = counts.get("human_prompt_chars") or 0 if set(real) - mute else None
        if set(real) - mute:
            F["together"].update(juggled(stats.get("juggle") or {}))
        if clocked:
            run = T.get("longest_agent_run") or {}
            held = (T.get("sustained_concurrency_all") or {}).get("900") or {}
            one = max(1, held.get("n") or 0) if run else None
            F["together"].update(peak=one, peak_date=((held.get("at") or run.get("start")) or "")[:10] or None,
                                 subagents=counts.get("subagent_lanes") or 0, longest_run_h=h1(run.get("hours")),
                                 tool_calls=counts.get("tool_calls") or 0, compactions=counts.get("compactions") or 0)
            crowd, pp = stats.get("crowd") or {}, stats.get("per_prompt")
            day24, most = crowd.get("agents_24h"), crowd.get("session_max")
            F["together"].update(agents_24h={"n": day24["n"], "from": day24["from"][:10], "to": day24["to"][:10]} if day24 else None,
                                 squad={"n": most["n"], "date": most["day"]} if most else None,
                                 per_prompt={k: pp[k] for k in ("tool_calls", "from", "to")} if pp and pp["tool_calls"] else None)
            if counts.get("tool_calls"):
                F["team"] = {k: (stats.get("teamwork") or {}).get(k) for k in F["team"]}
                have["team"] = ("partial", quiet) if mute else ("ok", None)
            else:
                have["team"] = ("none", "nothing the agents did was logged")
        mp = stats.get("multi_project") or {}
        if (mp.get("days_2plus") or 0) >= 2:
            F["juggle"] = {"days": mp["day_counts"], "active_days": mp["active_days"], "days_2plus": mp["days_2plus"], "longest_run": mp["longest_run_2plus"],
                           "longest_run_at": mp["longest_run_2plus_at"], "day_max": {"n": mp["day_max"]["n"], "date": mp["day_max"]["day"]}, "names": None}
            ask["stage"] = {"date": mp["day_max"]["day"], "names": stage(mp.get("who"), repos, projects)}
            F["juggle"]["names"] = ticked(ask["stage"]["names"], show.get("projects")) or None
            have["juggle"] = ("partial", quiet) if mute else ("ok", None)
        else:
            have["juggle"] = ("none", "there were no two days on which you pushed several projects forward")
        have["together"] = ("partial", quiet + " or what it ran" if mute & NO_CLOCK else quiet) if mute else \
            ("ok", None) if F["together"]["peak"] else ("partial", "only your prompts were logged, not what the agents did")

    # ---- tokens
    tokens, have["tokens"] = token_block(stats, real, account)
    ask["unknown"] = [n for n in show.get("skills") or () if not ticked([n], [r["name"] for r in ask["skills"]])] + \
        [n for n in show.get("projects") or () if not ticked([n], (ask["stage"] or {}).get("names", []))]
    F["tokens"] = tokens or F["tokens"]
    best = beyond.one_day(commits=commit_days, subagents=stats.get("subagents_by_day") or {}, tokens=tok.get("by_day_observed") or {})
    if best:       # the tool calls have no say in which day it is: they are there for those who have nothing to show for one of the three
        best["tool_calls"] = (stats.get("tool_calls_by_day") or {}).get(best["date"], 0)
    F["day"], have["day"] = best or F["day"], ("ok", None) if best else ("none", "nothing that is counted by the day")
    if (left_out or {}).get("totals"):
        why = "some projects are left out, and with them the totals Claude Code keeps of deleted logs, which do not say what they were for"
        if have["tokens"][0] != "none":
            have["tokens"] = ("partial", "; ".join(w for w in (have["tokens"][1], why) if w))

    scale = hours or work
    active = F["span"]["active_days"] or 0
    size = "tiny" if scale < 5 or active < 4 else "light" if scale < 40 else "heavy" if scale >= 800 else "regular"
    earliest = min([d[0] for d in (days, sorted(commit_days)) if d] or [until])
    out = {"schema": "vcw.facts/2", "made_at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "tz": tzname,
           "window": {"kind": kind, "since": since or earliest, "until": until, "year": int((since or until)[:4]) if kind == "year" else None},
           "size": size, "have": {k: {"state": s, "why": w} for k, (s, w) in have.items()}, **F}
    out["equivalents"] = rules.equivalents(out)
    out["titles"] = rules.titles(out, title)
    out["moments"] = rules.moments(out)
    return out


# ---------------------------------------------------------------- last check before writing
def home_names():
    found = {os.path.basename(os.path.realpath(os.path.expanduser("~")))}
    try:
        found.add(getpass.getuser())
    except Exception:  # no such user in a container
        pass
    return found


def juggled(j):
    """The user's own part in it: the hour in which they kept the most sessions going, and how often they went from one to another."""
    h, n = j.get("peak_hour"), j.get("switches") or 0
    if not h:
        return {"switches": n}
    day, moves = j.get("switches_top_day") or {}, len(h["turns"]) - 1
    return {"hour": {"sessions": len(h["sessions"]), "date": h["from"][:10], "from": h["from"][11:16], "to": h["to"][11:16], "switches": moves,
                     "crew": h["sessions"], "turns": h["turns"]},
            "switches": max(n, moves),  # the day's count ends at midnight, an hour may not
            "switches_day": {"n": day["n"], "date": day["day"]} if day.get("n") else None}


def check_private(facts, users=()):
    """Raise if any text could be a path, an address or the user's name. Everything is built from fixed words, so
    this should never fire; a user called 'code' or 'pi' is not a leak, so words this program itself uses are fine. Nor is a
    name the user ticked, whatever it holds."""
    ticked_at = {("skills", "names"), ("skills", "top", "name"), ("juggle", "names")}
    own = set()
    for f in (os.path.join(HERE, "facts.py"), os.path.join(HERE, "rules.py"), os.path.join(HERE, "collectors", "collect_git.py")):
        with open(f, encoding="utf-8") as fh:
            own |= set(re.findall(r"\w+", fh.read().lower()))
    users = [u.lower() for u in users if u and not u.isdigit() and u.lower() not in own]

    def walk(v, path):
        if isinstance(v, dict):
            for k, x in v.items():
                walk(x, path + (k,))
        elif isinstance(v, list):
            for i, x in enumerate(v):
                walk(x, path + (i,))
        elif isinstance(v, str) and path != ("schema",):
            if path == ("tz",):
                named_tz(v)  # an IANA name has a slash; anything else fails here
                return
            theirs = path in ticked_at or path[:-1] in ticked_at
            if re.search(r"[/\\@]", v) or not theirs and any(re.search(r"(?<!\w)" + re.escape(u) + r"(?!\w)", v.lower()) for u in users):
                raise PrivacyError("facts.json was not written: the text at " + ".".join(map(str, path)) + " looks private")
    walk(facts, ())


def read_git(data, sources):
    """(commits or None, note)."""
    folder = os.path.join(data, "git")
    fp = os.path.join(folder, "git.commits.jsonl.gz")
    if sources is not None and "git" not in sources or not os.path.exists(fp):
        try:
            with open(os.path.join(data, "notes.json"), encoding="utf-8") as f:
                return None, json.load(f).get("git")
        except (OSError, ValueError):
            return None, None
    with gzip.open(fp, "rt", encoding="utf-8") as f:
        commits = [json.loads(line) for line in f if line.strip()]
    try:
        with open(os.path.join(folder, "git.meta.json"), encoding="utf-8") as f:
            bad = len((json.load(f).get("anomalies") or {}).get("phase2_errors") or [])
    except (OSError, ValueError):
        bad = 0
    return commits, f"{bad} Git repositories could not be read" if bad else None


def read_json(path):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


ASK = """For asking the user: what is written here cannot be known from the logs. Show them the names as they stand. "It is right" and "none" are answers,
silence is not: do not go on before every question here has one. Then count again: the same command, with --skip-collect and an option for every answer.
"""


def questions(ask, listing, tools=(), size=6):      # size: as NAMES in video/stock/acts.js
    """ask.txt: what only the user can answer, now that there is something to show them."""
    out = [ASK]
    if tools:
        since = {"logs": "", "account": ", as its account says", "told": ", as the user says"}
        out += ["IS THIS WHERE IT BEGAN?  The first sign there is of each tool. If one of them came earlier: --told \"NAME DATE\"",
                "(The film tells how many days each of them was there, from the first to the last, so a first day that is too late changes who stayed longest.)",
                "(One that left nothing on this computer: --told \"NAME FROM..TO 120d 300h\". Dates like 2025-03 or 2025-03-14; days and hours only if the user knows them.)"]
        out += [f"  {t['name']}  since {t['first']}{since[t['how']]}" for t in tools] + [""]
    if ask["silent"]:
        out += ["DID ANOTHER TOOL WORK FOR THEM?  It is named in commits of theirs and left no logs here. If they remember it: --told \"NAME FROM..TO 120d 300h\""]
        out += [f"  {beyond.NAMES[a]}  {t['n']} commits, {t['from']} to {t['to']}" for a, t in ask["silent"].items()] + [""]
    if ask["elsewhere"]:
        out += [f"WAS THERE ANOTHER COMPUTER?  On {ask['elsewhere']['n']} of the {ask['elsewhere']['of']} days with a commit of theirs no agent has left a log here.",
                "(If so, its session folders can be copied over and read too: --root FOLDER, and this time without --skip-collect.)", ""]
    if listing:
        out.append("IS ANYTHING MISSING?  Projects that show a sign of having reached the world; the rest count as experiments.  --launched NAME, or --launched NAME=2 if it holds two")
        for up, head in ((True, "Out in the world"), (False, "Experiments")):
            out += [f"  {head}"] + [f"    {n}" + (f"  ({', '.join(s)})" if s else "") for n, u, s in listing if u is up]
        out += ["(Two names for one thing: --same \"NAME=OTHER\". If there is one the user wants no trace of: --leave-out NAME. The film shows how many, never which.)", ""]
    named = []
    if ask["skills"]:
        n = sum(r["made"] for r in ask["skills"])
        named += [f"  Skills and commands of the user's own; {n} of them made in this period.  --show-skill NAME",
                  f"  (There is room for {size} names, the most used first. If one is not theirs: --not-mine NAME)"]
        for r in ask["skills"]:
            named.append(f"    {r['name']}  ({'' if r['made'] else 'from before this period, but the most used of all: only a film of your own making shows it; '}{'used ' + str(r['runs']) + ' times' if r['runs'] else 'since ' + r['day']})")
    if ask["stage"] and len(ask["stage"]["names"]) >= 3:      # as many as the act with the plates needs
        named += [f"  The projects worked on on {ask['stage']['date']}, the day with the most of them.  --show-project NAME",
                  f"  (Written on the plates of one act, the first {size} yeses in this order, and nowhere else.)"] + [f"    {n}" for n in ask["stage"]["names"][:9]]
    if named:
        out += ["MAY THESE NAMES BE SHOWN?  Ask only if it is the stock film: the fair shows no names. One yes for each name; one they do not mention is not shown."] + named
    return "\n".join(out) + "\n" if len(out) > 1 else ""


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--stats", required=True), ap.add_argument("--data", required=True), ap.add_argument("--out", required=True)
    ap.add_argument("--kind", default="career", choices=["year", "career", "custom"])
    ap.add_argument("--since"), ap.add_argument("--until"), ap.add_argument("--tz"), ap.add_argument("--sources")
    ap.add_argument("--show-skill", action="append", default=[]), ap.add_argument("--show-project", action="append", default=[])
    ap.add_argument("--title")
    a = ap.parse_args(argv)
    with open(a.stats, encoding="utf-8") as f:
        stats = json.load(f)
    commits, note = read_git(a.data, a.sources.split(",") if a.sources is not None else None)
    listing, ask = [], {}
    kept = lambda *p: read_json(os.path.join(a.data, *p))
    projects, repos, left = kept("git", "git.projects.json") if commits is not None else None, kept("git", "git.repos.json"), kept("left-out.json")
    facts = build(stats, commits, kind=a.kind, since=a.since, until=a.until, tz=a.tz, git_note=note, listing=listing,
                  projects=projects, prs=kept("prs.json"), confirmed=kept("launched.json") or (), left_out=left, repos=repos,
                  not_mine=kept("not-mine.json") or (), show={"skills": a.show_skill, "projects": a.show_project}, ask=ask,
                  same=kept("same.json") or (), told=kept("told.json"), account=kept("codex-account", "usage.json"), title=a.title)
    try:
        check_private(facts, home_names())
    except (PrivacyError, ValueError) as e:
        print(e)
        return 1
    # private, like all of --data: the questions for the user, and what film.mjs looks out for on the screen
    shown = (facts["skills"]["names"] or []) + (facts["juggle"]["names"] or []) + [(facts["skills"]["top"] or {}).get("name")]
    hidden = [r["name"] for r in ask["skills"]] + ask["older"] + (ask["stage"] or {}).get("names", []) + [n for n, *_ in listing] + \
        [p.get(k) for p in projects or [] for k in ("label", "name")] + [os.path.basename(flat(x)) for x in (left or {}).get("asked", {})]
    seen = {n.lower() for n in shown if n}
    with atomic_open(os.path.join(a.data, "ask.txt"), gz=False) as f:
        f.write(questions(ask, listing, facts["tools"]))
    with atomic_open(os.path.join(a.data, "names.json"), gz=False) as f:
        json.dump({"shown": sorted({n for n in shown if n}), "hidden": sorted({n for n in hidden if n and n.lower() not in seen}), "unknown": ask["unknown"], "strangers": ask["strangers"], "endless": ask["endless"]}, f, ensure_ascii=False, indent=1)
    with atomic_open(a.out, gz=False) as f:
        json.dump(facts, f, ensure_ascii=False, indent=1)
        f.write("\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
