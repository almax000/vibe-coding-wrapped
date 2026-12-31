"""Projects the user wants left out entirely: taken out of the collected data before anything is counted.

    python3 -m vcw.leave_out --data DIR [--fresh claude-code,git]

DIR/left-out.json says what was asked for and remembers what was found. The Git collector uses the same rules earlier, so
that the commits of such a project are not even read; what is taken out here is everything its sessions left in the logs
of the agents. The files are rewritten: to bring a project back, delete left-out.json and collect again. How a project is
recognised is in docs/METHODS.md."""
from __future__ import annotations

import argparse
import glob
import gzip
import hashlib
import json
import os
import re
from collections import Counter, defaultdict

from .analyze import family
from .collectors.collect_git import product_key
from .roots import atomic_open
from .timecalc import WORKTREE_RX

ANY_HOME = re.compile(r"^(/users|/home|[a-z]:/users)/[^/]+", re.I)
HASH = re.compile(r"[0-9a-f]{64}")             # what Gemini CLI writes down instead of a folder
PLACELESS = {"shellhist", "codex-account"}     # days on which a tool was started, or how much an account used: nothing about what for. facts.py does without the second one


def flat(path):
    return path.replace("\\", "/").rstrip("/").lower()


def inside(path, folder):
    return path == folder or path.startswith(folder + "/")


class Rule:
    """One thing to leave out: a folder, github.com/OWNER, OWNER/REPO, or the name of a project, a client, an owner."""

    def __init__(self, asked, home):
        t = asked.strip()
        self.asked, self.home, self.folders, self.raw, self.tails, self.remotes = asked, flat(home), set(), set(), set(), set()
        self.slug = self.name = None
        if re.match(r"~|/|\\|[A-Za-z]:[\\/]", t):
            p = home + t[1:] if re.match(r"~(?=[\\/]|$)", t) else t
            self.take(p), self.take(os.path.realpath(p))
            if not self.folders:
                raise ValueError(f"{asked!r} would leave out everything")
        elif not t:
            raise ValueError("the name of a project to leave out is empty")
        else:
            s = re.sub(r"^(https?://)?(www\.)?github\.com/", "", t, flags=re.I)
            if "/" in s or s != t:
                self.slug = re.sub(r"\.git$", "", s.strip("/").lower())
            else:
                self.name = product_key(t)

    def take(self, path):
        """Everything in this folder, unless that is the home folder or above it."""
        p = flat(path)
        if p and not inside(self.home, p) and not ANY_HOME.fullmatch(p) and p not in ("/users", "/home"):
            self.folders.add(p), self.raw.add(path.rstrip("/\\"))

    def holds(self, path):
        """Whether something that ran in this folder belongs to it."""
        if not path:
            return False
        p = flat(path)
        main = WORKTREE_RX.sub("", p)                      # the project a worktree belongs to, where the path tells
        if any(inside(x, f) for f in self.folders for x in (p, main)):
            return True
        own = p[len(self.home):] if inside(p, self.home) else ANY_HOME.sub("", p)
        if self.name and any(product_key(c) == self.name for c in own.split("/")):
            return True
        return any(product_key(c) in self.tails for c in p[len(main):].split("/") if c)   # .codex/worktrees/a1/site

    def takes(self, project):
        slugs = [r.lower().split("github.com/", 1)[1] for r in project["remotes"] if "github.com/" in r.lower()]
        if self.slug:
            return any(inside(s, self.slug) for s in slugs)
        if self.name and any(product_key(n) == self.name for n in [*project["names"], *(p for s in slugs for p in s.split("/"))]):
            return True
        return any(self.holds(f) for f in project["folders"])

    def add(self, project):
        for f in project["folders"]:
            self.take(f)
            self.tails.add(product_key(os.path.basename(flat(f))))
        self.remotes |= {r.lower() for r in project["remotes"]}


def settle(rules, projects):
    """Which rule takes which project: {index: rule}. A project that is taken brings all its folders along, and those may hold others."""
    took, again = {}, True
    while again:
        again = False
        for i, p in enumerate(projects):
            r = None if i in took else next((r for r in rules if r.takes(p)), None)
            if r:
                r.add(p)
                took[i], again = r, True
    return took


def on_github(note):
    """(the repositories and owners whose pull requests are not to be counted, whether that is all of them). For something that was
    only ever seen as a folder of sessions, nobody can say what it is called there."""
    without, sure = set(), True
    for asked, known in (note or {}).get("asked", {}).items():
        slug = Rule(asked, "/-").slug
        slugs = {r.split("github.com/", 1)[1] for r in known.get("remotes", []) if "github.com/" in r} | ({slug} if slug else set())
        without |= slugs
        sure &= bool(slugs) or any(by.get("projects") for by in known.get("found", {}).values())
    return sorted(without), sure


def load(path, default=None):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


def save(path, value):
    with atomic_open(path, gz=False) as f:
        json.dump(value, f, ensure_ascii=False, indent=1)


def rules_of(note, home):
    """The rules asked for, with what earlier runs already know about them."""
    out = []
    for asked, known in note.items():
        r = Rule(asked, home)
        for f in known.get("folders", []):
            r.take(f)
        r.remotes |= set(known.get("remotes", []))
        r.tails |= set(known.get("tails", []))
        out.append(r)
    return out


def rows(path):
    with gzip.open(path, "rt", encoding="utf-8", errors="replace") as f:
        for line in f:
            try:
                yield line, json.loads(line)
            except ValueError:
                pass


def clean_git(folder, rules, found):
    """Repositories the collector did not know about yet: their commits, and all it wrote down about them."""
    projects, repos = load(os.path.join(folder, "git.projects.json"), []), load(os.path.join(folder, "git.repos.json"), [])
    where = defaultdict(list)
    for r in repos:
        where[r.get("project_key")] += r.get("folders") or []
    known = [{"names": [n for n in (p.get("label"), p.get("name")) if n], "folders": where[p["project_key"]], "remotes": p.get("remotes") or []} for p in projects]
    took = settle(rules, known)
    for i, r in took.items():
        found[r.asked]["projects"] += 1
    gone = {projects[i]["project_key"]: r for i, r in took.items()}
    fp = os.path.join(folder, "git.commits.jsonl.gz")
    if gone and os.path.exists(fp):
        with atomic_open(fp) as out:
            for line, c in rows(fp):
                if c.get("proj") in gone:
                    found[gone[c["proj"]].asked]["commits"] += 1
                else:
                    out.write(line)
    save(os.path.join(folder, "git.projects.json"), [p for p in projects if p["project_key"] not in gone])
    save(os.path.join(folder, "git.repos.json"), [r for r in repos if r.get("project_key") and r["project_key"] not in gone])
    meta = load(os.path.join(folder, "git.meta.json"), {})
    save(os.path.join(folder, "git.meta.json"), {"anomalies": {"phase2_errors": ((meta.get("anomalies") or {}).get("phase2_errors") or [])}})
    for name in ("git.summary.json", "git.tarballs.json"):   # totals over everything
        if os.path.exists(os.path.join(folder, name)):
            os.remove(os.path.join(folder, name))


def sessions(folder):
    """{session: folder}, {session: the one that started it} and every folder that is mentioned, over all the logs of one tool."""
    place, parent, seen = {}, {}, set()
    for fp in glob.glob(os.path.join(glob.escape(folder), "*.events.jsonl.gz")):
        for _, e in rows(fp):
            lane = (family(e.get("src", "?")), e.get("sid"))
            seen.add(e.get("proj"))
            if not lane[1]:
                continue
            if e.get("proj"):
                place.setdefault(lane, e["proj"])
            else:
                place.setdefault(lane, None) if e.get("k") == "session" else None
            if e.get("psid"):
                parent[lane] = (lane[0], e["psid"])
    return place, parent, seen


def clean_logs(folder, place, parent, found, holder, loose):
    """A session goes with everything it did and every subagent it sent out; of another one, what it did in such a folder."""
    for fp in glob.glob(os.path.join(glob.escape(folder), "*official*")):
        os.remove(fp)                                          # the tool's own totals: they do not say which project they came from
    files = sorted(glob.glob(os.path.join(glob.escape(folder), "*.events.jsonl.gz")))
    for fp in glob.glob(os.path.join(glob.escape(folder), "*")):
        if fp not in files and os.path.isfile(fp):
            os.remove(fp)                                      # notes about the whole scan
    owner = {}

    def taken(lane):
        if lane not in owner:
            owner[lane] = holder(place.get(lane))
            if not owner[lane] and parent.get(lane) not in (None, lane):
                owner[lane] = taken(parent[lane])
        return owner[lane]
    hit = defaultdict(set)
    for fp in files:
        kept, dropped = fp + ".kept", 0
        with atomic_open(kept) as out:
            for line, e in rows(fp):
                lane = (family(e.get("src", "?")), e.get("sid"))
                r = (taken(lane) if lane[1] else None) or holder(e.get("proj"))
                if r:
                    dropped += 1
                    hit[r.asked].add(lane)
                else:
                    out.write(line)
        os.replace(kept, fp)
    for asked, lanes in hit.items():
        found[asked]["sessions"] += sum(1 for x in lanes if x not in parent)
    for lane, p in place.items():
        if lane not in parent and not taken(lane) and (not p or HASH.fullmatch(p)):
            loose[lane[0]] += 1


def run(data, home, fresh=()):
    path = os.path.join(data, "left-out.json")
    note = load(path, {})
    rules = rules_of(note["asked"], home)
    for known in note["asked"].values():
        for source in fresh:
            known.get("found", {}).pop(source, None)
    old = {x for x in note.get("totals", []) if x not in fresh}
    folders = {s: os.path.join(data, s) for s in sorted(os.listdir(data)) if os.path.isdir(os.path.join(data, s)) and not s.startswith(".")}
    found = {s: defaultdict(Counter) for s in folders}
    if "git" in folders:
        early = load(os.path.join(folders["git"], "git.left_out.json"), [])
        for x in early:
            r = next((r for r in rules if r.asked == x["asked"]), None)
            if r:
                r.add(x)
                found["git"][r.asked]["projects"] += 1
        clean_git(folders["git"], rules, found["git"])
        if early:
            save(os.path.join(folders["git"], "git.left_out.json"), [])
    logs = {s: f for s, f in folders.items() if s != "git" and s not in PLACELESS}
    old |= {s for s, f in logs.items() if glob.glob(os.path.join(glob.escape(f), "*official*"))}
    # every folder any tool mentions, and its fingerprint, for the tool that logs nothing else
    told = {s: sessions(f) for s, f in logs.items()}
    belongs = {hashlib.sha256(f.encode()).hexdigest(): r for r in rules for f in r.raw}
    for p in set().union(*(seen for *_, seen in told.values())) - {None}:
        r = next((r for r in rules if r.holds(p)), None)
        if r:
            belongs[p] = belongs[hashlib.sha256(p.encode()).hexdigest()] = r
    loose = Counter()
    for s, f in logs.items():
        clean_logs(f, *told[s][:2], found[s], belongs.get, loose)
    for r in rules:
        known = note["asked"][r.asked]
        known.update(folders=sorted(r.raw), remotes=sorted(r.remotes), tails=sorted(r.tails))
        for s, by in found.items():
            if by[r.asked]:
                known.setdefault("found", {}).setdefault(s, {})
                known["found"][s] = dict(Counter(known["found"][s]) + by[r.asked])
    note.update(totals=sorted(old), loose=dict(loose))
    save(path, note)
    return note


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--data", required=True)
    ap.add_argument("--fresh", default="", help="sources that were collected just now")
    a = ap.parse_args(argv)
    run(a.data, os.path.expanduser("~"), [s for s in a.fresh.split(",") if s])


if __name__ == "__main__":
    main()
