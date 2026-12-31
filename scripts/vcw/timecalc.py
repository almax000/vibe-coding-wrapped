"""Time accounting for agentic coding.

Two different clocks are measured, because "hours" means two things once
agents work in parallel and unattended:

* HUMAN presence  - one person, so intervals are unioned across every tool.
  A prompt at time t proves presence in [t - pre, t + post]; consecutive
  prompts closer than `idle` are joined (same idea as WakaTime's keystroke
  timeout, whose default is 15 minutes).
* AGENT activity  - one lane per session (sub-agents are their own lanes).
  Consecutive log events closer than `agent_gap` form a run.  Summing lanes
  gives agent-hours; unioning lanes gives agent wall-clock.

Nothing here extrapolates: a period without log events contributes zero.
"""
from __future__ import annotations

import bisect
import os
import re
from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from statistics import median

PROFILES = {
    # seconds
    "conservative": dict(agent_gap=120, idle=300, pre=30, post=60, tail=5),
    "medium": dict(agent_gap=300, idle=900, pre=120, post=300, tail=15),
    "aggressive": dict(agent_gap=600, idle=1800, pre=300, post=600, tail=30),
}


@dataclass
class Profile:
    agent_gap: float
    idle: float
    pre: float
    post: float
    tail: float


def named_tz(name):
    """IANA name, or a fixed offset written UTC+9, UTC+05:30 or UTC-3.5. Raises ValueError otherwise."""
    m = re.fullmatch(r"UTC(?:([+-])(\d{1,2})(?::(\d\d)|(\.\d+))?)?", name.strip(), re.I)
    if m:
        hours = int(m[2] or 0) + int(m[3] or 0) / 60 + float(m[4] or 0)
        if hours > 14:
            raise ValueError(f"no such time zone: {name}")
        return timezone(timedelta(hours=-hours if m[1] == "-" else hours), name)
    try:
        from zoneinfo import ZoneInfo
        return ZoneInfo(name)
    except Exception:
        raise ValueError(f"no such time zone: {name}") from None


def machine_tz():
    """The machine's zone as a name for named_tz: TZ, then the /etc/localtime link, then today's offset."""
    link = os.path.realpath("/etc/localtime")
    for name in (os.environ.get("TZ", "").lstrip(":"), link.split("zoneinfo/")[-1] if "zoneinfo/" in link else ""):
        try:
            if name:
                named_tz(name)
                return name
        except ValueError:
            pass
    mins = int(datetime.now().astimezone().utcoffset().total_seconds() // 60)
    return "UTC%s%02d:%02d" % ("-" if mins < 0 else "+", abs(mins) // 60, abs(mins) % 60)


def merge(intervals):
    """Union of [a, b) intervals -> sorted disjoint list."""
    out = []
    for a, b in sorted(intervals):
        if out and a <= out[-1][1]:
            if b > out[-1][1]:
                out[-1][1] = b
        else:
            out.append([a, b])
    return out


def total(intervals):
    return sum(b - a for a, b in intervals)


def runs(ts, gap, tail):
    """Sorted timestamps -> activity runs (gap-joined), each padded by tail."""
    out = []
    if not ts:
        return out
    start = prev = ts[0]
    for t in ts[1:]:
        if t - prev > gap:
            out.append([start, prev + tail])
            start = t
        prev = t
    out.append([start, prev + tail])
    return out


def longest_work(ts, gap, pause=120, tick=2.0):
    """The run of one lane with the most work in it -> (start, seconds of work), or None. A run ends with a break longer than `gap`, as in `runs`.
    Not all of it is work: a pause of more than `pause` seconds is none (a build, a question to the person, an alarm it sleeps to), and neither are pauses
    of more than half a minute that come like clockwork, as long as at least three of the six before and the six after, to within `tick` seconds:
    then it is woken up by a timer, or looks again and again whether somebody else is done."""
    best = None
    for start, end in runs(ts, gap, 0):
        steps = ts[bisect.bisect_left(ts, start):bisect.bisect_right(ts, end)]
        gaps = [b - a for a, b in zip(steps, steps[1:])]
        waits = [g for g in gaps if g > 30]
        idle = sum(g for i, g in enumerate(waits)
                   if g > pause or sum(abs(g - x) <= tick for x in waits[max(0, i - 6):i] + waits[i + 1:i + 7]) >= 3)
        work = end - start - idle
        if best is None or work > best[1]:
            best = (start, work)
    return best


def presence(prompts, p: Profile):
    """Human presence intervals from sorted prompt timestamps."""
    if not prompts:
        return []
    out = []
    start = prompts[0] - p.pre
    prev = prompts[0]
    for t in prompts[1:]:
        if t - prev > p.idle:
            out.append([start, prev + p.post])
            start = t - p.pre
        prev = t
    out.append([start, prev + p.post])
    return merge(out)


def intersect(a, b):
    """Intersection of two disjoint sorted interval lists."""
    i = j = 0
    out = []
    while i < len(a) and j < len(b):
        lo = max(a[i][0], b[j][0])
        hi = min(a[i][1], b[j][1])
        if lo < hi:
            out.append([lo, hi])
        if a[i][1] < b[j][1]:
            i += 1
        else:
            j += 1
    return out


def subtract(a, b):
    """a minus b, both disjoint sorted."""
    out = []
    j = 0
    for lo, hi in a:
        cur = lo
        while j < len(b) and b[j][1] <= cur:
            j += 1
        k = j
        while k < len(b) and b[k][0] < hi:
            if b[k][0] > cur:
                out.append([cur, b[k][0]])
            cur = max(cur, b[k][1])
            k += 1
        if cur < hi:
            out.append([cur, hi])
    return out


def concurrency(lanes, sustain=(60, 300, 900)):
    """lanes: list of interval lists.
    Returns (peak, peak_time, seconds_at_level, sustained) where sustained[d] is
    the highest level held continuously for at least d seconds (instant peaks
    are easy to fake with a burst of short-lived helpers; sustained ones are not)."""
    ev = []
    for lane in lanes:
        for a, b in lane:
            ev.append((a, 1))
            ev.append((b, -1))
    ev.sort()
    level = peak = 0
    peak_t = None
    at = {}
    prev = None
    since = {}      # level -> time it was reached (and held since)
    best = {}       # level -> (longest continuous seconds at >= level, start)
    for t, d in ev:
        if prev is not None and level > 0 and t > prev:
            at[level] = at.get(level, 0.0) + (t - prev)
        if d > 0:
            level += 1
            since[level] = t
            if level > peak:
                peak, peak_t = level, t
        else:
            dur = t - since.pop(level, t)
            if dur > best.get(level, (0, None))[0]:
                best[level] = (dur, t - dur)
            level -= 1
        prev = t
    sustained = {}
    for d in sustain:
        ok = [(lv, st) for lv, (dur, st) in best.items() if dur >= d]
        sustained[d] = max(ok) if ok else (0, None)
    return peak, peak_t, at, sustained


def drop_bursts(ts, per_second=20):
    """Remove timestamps that arrive more than `per_second` in one second:
    that is an import or migration stamping old records with one time, not work."""
    if len(ts) <= per_second:
        return ts
    out = []
    i, n = 0, len(ts)
    while i < n:
        j = i
        sec = int(ts[i])
        while j < n and int(ts[j]) == sec:
            j += 1
        if j - i <= per_second:
            out.extend(ts[i:j])
        i = j
    return out


def drop_metronomic(ts, tol=2.0, min_gap=120.0, chain=4, look=6):
    """Remove prompts that arrive like clockwork (the same gap, to the second, several times in a row).
    A person does not type every 600.0 s through the night; a scheduler does."""
    ts = sorted(ts)
    n = len(ts)
    bad = set()
    def find(x):
        i = bisect.bisect_left(ts, x - tol)
        return i if i < n and ts[i] <= x + tol else -1
    for i in range(n):
        for j in range(i + 1, min(n, i + 1 + look)):
            g = ts[j] - ts[i]
            if g < min_gap:
                continue
            hit = [i, j]
            for k in range(2, chain + 1):
                q = find(ts[i] + g * k)
                if q < 0:
                    break
                hit.append(q)
            if len(hit) == chain + 1:
                bad.update(hit)
    return [t for i, t in enumerate(ts) if i not in bad], len(bad)


def real_conversations(prompts, min_prompts=3, min_span=300):
    """Sessions with real back-and-forth in them; one-shot questions and scripted runs are not."""
    by = defaultdict(list)
    for t, conv in prompts:
        by[conv].append(t)
    return {conv for conv, ts in by.items() if len(ts) >= min_prompts and max(ts) - min(ts) >= min_span}


def join_restarts(prompts, project, gap=300):
    """Clearing, restarting or resuming can give one line of work a new session id. Where a session's first prompt comes
    within `gap` seconds after another session of the same project saw its last one ever, the two become one.
    prompts: sorted [(ts, session)]; project(session) -> anything hashable, or None when unknown (never joined)."""
    first, last = {}, {}
    for t, sess in prompts:
        first.setdefault(sess, t)
        last[sess] = t
    root, ended = {}, defaultdict(list)  # project -> sessions that nothing has continued yet
    for sess in first:  # in order of first prompt
        root[sess], where = sess, project(sess)
        if where is None:
            continue
        before = [s for s in ended[where] if 0 < first[sess] - last[s] <= gap]
        if before:
            prev = max(before, key=last.get)
            ended[where].remove(prev)
            root[sess] = root[prev]
        ended[where].append(sess)
    return [(t, root[sess]) for t, sess in prompts]


def busiest_window(prompts, window):
    """prompts: sorted [(ts, session)] -> (most distinct sessions inside any `window` seconds, both ends included,
    and the time of that window's last prompt). Of equally full windows the one with the most prompts wins, then the
    earliest."""
    best, best_t, first, inside = (0, 0), None, 0, Counter()
    for i, (t, sess) in enumerate(prompts):
        inside[sess] += 1
        while prompts[first][0] < t - window:
            old = prompts[first][1]
            inside[old] -= 1
            if not inside[old]:
                del inside[old]
            first += 1
        if (len(inside), i - first + 1) > best:
            best, best_t = (len(inside), i - first + 1), t
    return best[0], best_t


def session_switches(prompts, day, gap=3600):
    """Times at which a prompt went to another session than the prompt before it, same local day, under `gap` apart."""
    return [t1 for (t0, a), (t1, b) in zip(prompts, prompts[1:]) if a != b and t1 - t0 < gap and day(t0) == day(t1)]


def juggle(prompts, tz, open_gap=1800):
    """How many sessions one person was holding, from sorted [(ts, session)] of typed prompts."""
    day = lambda t: datetime.fromtimestamp(t, tz).strftime("%Y-%m-%d")
    minute = lambda t: datetime.fromtimestamp(t, tz).isoformat(timespec="minutes")
    by, by_day = defaultdict(list), defaultdict(set)
    for t, sess in prompts:
        by[sess].append(t)
        by_day[day(t)].add(sess)
    # a lone prompt has no length, so it never counts as an open session
    n_open, t_open, _, _ = concurrency([[iv for iv in runs(ts, open_gap, 0) if iv[1] > iv[0]] for ts in by.values()])
    switches = Counter(day(t) for t in session_switches(prompts, day))
    per_day = {d: len(c) for d, c in by_day.items()}

    def window(seconds):
        n, end = busiest_window(prompts, seconds)
        return {"n": n, "day": day(end - seconds), "from": minute(end - seconds), "to": minute(end)} if n else {"n": 0, "day": None}

    def top(counts):  # the earliest day wins a tie
        d, n = min(counts.items(), key=lambda kv: (-kv[1], kv[0]), default=(None, 0))
        return {"n": n, "day": d}
    return {
        "prompts": len(prompts), "conversations": len(by),
        "convs_1h": window(3600), "convs_15m": window(900),
        "open_at_once": {"n": n_open, "day": day(t_open) if n_open else None},
        "convs_day_max": top(per_day), "days_10plus": sum(1 for n in per_day.values() if n >= 10),
        "switches": sum(switches.values()), "switches_top_day": top(switches),
        "switches_median_day": median(switches.values()) if switches else 0,
    }


def peak_hour(prompts, tz, window=3600):
    """The busiest hour, ready to draw: the tool of each session in it, in order of first prompt, and which of them the person
    was in, one entry each time they moved on. prompts: sorted [(ts, (family, session id))]"""
    n, end = busiest_window(prompts, window)
    if not n:
        return None
    minute = lambda t: datetime.fromtimestamp(t, tz).isoformat(timespec="minutes")
    inside = [sess for t, sess in prompts if end - window <= t <= end]
    seat = {sess: i for i, sess in enumerate(dict.fromkeys(inside))}
    turns = [seat[b] for a, b in zip([None] + inside, inside) if a != b]
    return {"from": minute(end - window), "to": minute(end), "prompts": len(inside), "sessions": [fam for fam, _ in seat], "turns": turns}


WORKTREE_RX = re.compile(r"(?:/\.claude/worktrees|/\.codex/worktrees|/\.git/worktrees|/\.worktrees|/worktrees|-worktrees)/.*$")
TEMP_PREFIXES = ("/tmp/", "/private/", "/var/")


def project_folder(path):
    """The folder a prompt belongs to, with any worktree part cut off; None for no folder or a temporary one."""
    if not path:
        return None
    q = WORKTREE_RX.sub("", path.rstrip("/")) or "/"
    return None if (q + "/").startswith(TEMP_PREFIXES) or "/tmp/" in q + "/" else q


def fold_projects(folders):
    """folders: the set of project_folder() values. Returns {folder: project or None}. A folder inside another one belongs to it, unless
    that one is a shelf: a folder that itself holds two or more of them (a home, a folder of projects), which is no project."""
    folders = set(folders)
    holds = defaultdict(set)
    for f in folders:
        holds[f.rsplit("/", 1)[0] or "/"].add(f)
    shelves = {a for a, kids in holds.items() if a in folders and len(kids) >= 2} | {"/"}
    out = {}
    for f in folders:
        best, a = f, f
        while "/" in a.strip("/"):
            a = a.rsplit("/", 1)[0] or "/"
            if a in folders and a not in shelves:
                best = a
        out[f] = None if best in shelves else best
    return out


def multi_project(prompts, tz, min_prompts=50, min_days=5, per_day=3):
    """prompts: sorted (ts, project) for every prompt the person typed, on any day (project may be None).
    How many projects they pushed forward on the same day. Counts and dates, and for asking the user which ones they were on the fullest day: "who"."""
    day = lambda t: datetime.fromtimestamp(t, tz).strftime("%Y-%m-%d")
    active = sorted({day(t) for t, _ in prompts})
    n = Counter(p for _, p in prompts if p)
    days = defaultdict(set)
    for t, p in prompts:
        if p:
            days[p].add(day(t))
    keep = {p for p in n if n[p] >= min_prompts and len(days[p]) >= min_days}
    per = defaultdict(Counter)
    for t, p in prompts:
        if p in keep:
            per[day(t)][p] += 1
    count = {d: sum(1 for v in c.values() if v >= per_day) for d, c in per.items()}
    run = best = 0
    prev = best_at = None
    for i, d in enumerate(active):
        if count.get(d, 0) >= 2:
            near = prev and (datetime.strptime(d, "%Y-%m-%d") - datetime.strptime(prev, "%Y-%m-%d")).days == 1
            run = run + 1 if near else 1
            if run > best:
                best, best_at = run, i - run + 1
            prev = d
        else:
            run, prev = 0, None
    top = max(count.items(), key=lambda kv: (kv[1], kv[0]), default=(None, 0))
    at_least = lambda k: sum(1 for v in count.values() if v >= k)
    return {
        "projects": len(keep), "active_days": len(active), "days_2plus": at_least(2), "days_3plus": at_least(3), "days_5plus": at_least(5),
        # one digit an active day, days off left out: two neighbours need not be two days in a row, so a run is never to be read off it
        "day_counts": "".join(str(min(count.get(d, 0), 9)) for d in active),
        "longest_run_2plus": best, "longest_run_2plus_at": best_at, "day_max": {"n": top[1], "day": top[0]},
        "who": sorted((p for p, v in per.get(top[0], {}).items() if v >= per_day), key=lambda p: (-per[top[0]][p], p)),
        "prompts": {p: {d: c[p] for d, c in sorted(per.items()) if c[p]} for p in sorted(keep)},  # for facts.py, which knows what belongs together
    }


def fullest_window(lanes, window=86400):
    """lanes: sorted event times each -> (most lanes with an event inside any (end - window, end], the earliest such end)."""
    # a lane is inside the window that ends at e if it has an event in (e - window, e]: true from each event until `window` later
    n, end, _, _ = concurrency([runs(ts, window, window) for ts in lanes])
    return n, end


def per_prompt(prompts, calls, share=0.05):
    """Tool calls per prompt, over the months whose agent logs survive. Each argument: {month: count}. Prompts are often known for
    longer than what was done with them, so months with under 5% of the busiest month's calls are left out on both sides."""
    top = max(calls.values(), default=0)
    months = sorted(m for m, n in calls.items() if n and n >= share * top)
    p = sum(prompts.get(m, 0) for m in months)
    return {"tool_calls": round(sum(calls[m] for m in months) / p, 1), "from": months[0], "to": months[-1], "prompts": p} if p else None


def quiet_hours(hours, length=6):
    """24 counts -> the first of the quietest `length` hours in a row, round the clock. Of equally quiet ones those with the
    quietest surroundings win, so an empty night is hit in its middle and not at its edge."""
    around = lambda h, w: sum(hours[(h + i) % 24] for i in range(-w, length + w))
    return min(range(24), key=lambda h: ([around(h, w) for w in range((24 - length) // 2 + 1)], h))


def clock_check(prompts, tz, enough=200):
    """prompts: times of what one person entered. Does their quietest stretch start between 21:00 and 07:00 in this zone?
    None if there is too little to tell. If not, `suggest` holds the whole-hour zones that would put it at 03:00."""
    def start(z):
        hours = Counter(datetime.fromtimestamp(t, z).hour for t in prompts)
        return quiet_hours([hours[h] for h in range(24)])
    if len(prompts) < enough:
        return {"prompts": len(prompts), "quiet_from": None, "plausible": None, "suggest": []}
    h = start(tz)
    ok = h >= 21 or h <= 7
    shift = 3 - start(timezone.utc)   # from UTC, so that daylight saving in the chosen zone cannot blur it
    return {"prompts": len(prompts), "quiet_from": h, "plausible": ok,
            "suggest": [] if ok else [f"UTC{o:+d}" for o in range(-12, 15) if (o - shift) % 24 == 0]}   # one clock can have two names: -11 and +13


def split_by_hour(intervals, tz):
    """Yield (local_date, weekday, hour, seconds) chunks for each interval."""
    for a, b in intervals:
        cur = datetime.fromtimestamp(a, tz)
        end = datetime.fromtimestamp(b, tz)
        while cur < end:
            nxt = (cur.replace(minute=0, second=0, microsecond=0) + timedelta(hours=1))
            # normalise across DST shifts
            nxt = datetime.fromtimestamp(nxt.timestamp(), tz)
            if nxt <= cur:
                nxt = cur + timedelta(hours=1)
            stop = min(nxt, end)
            yield cur.date().isoformat(), cur.weekday(), cur.hour, (stop - cur).total_seconds()
            cur = stop


def longest_streak(days):
    """days: iterable of ISO dates -> (length, start, end)."""
    ds = sorted({datetime.strptime(d, "%Y-%m-%d").date() for d in days})
    best = (0, None, None)
    if not ds:
        return best
    start = prev = ds[0]
    for d in ds[1:]:
        if (d - prev).days != 1:
            if (prev - start).days + 1 > best[0]:
                best = ((prev - start).days + 1, start.isoformat(), prev.isoformat())
            start = d
        prev = d
    if (prev - start).days + 1 > best[0]:
        best = ((prev - start).days + 1, start.isoformat(), prev.isoformat())
    return best


def parse_ts(s):
    """ISO-8601 (Z or offset, any fractional digits) or epoch number -> epoch seconds."""
    if isinstance(s, (int, float)):
        return s / 1000.0 if s > 1e12 else float(s)
    if not s:
        return None
    try:
        s2 = s.strip()
        if s2.endswith("Z"):
            s2 = s2[:-1] + "+00:00"
        if "." in s2:
            head, rest = s2.split(".", 1)
            frac = ""
            i = 0
            while i < len(rest) and rest[i].isdigit():
                frac += rest[i]
                i += 1
            s2 = head + "." + (frac + "000000")[:6] + rest[i:]
        dt = datetime.fromisoformat(s2)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.timestamp()
    except Exception:
        return None
