"""What was read before and is no longer on this machine: carried over into the new reading.

    python3 -m vcw.keep --old DIR --new DIR

Tools delete their transcripts after a while (Claude Code after 30 days), and a folder can be gone. Reading again must not
lose what was read while it was still there. The rule is one and the same for all: what is still there counts as it is read
now, and what is gone counts as it was read then.

    a session   gone, or there with less than before (its transcript was deleted, and only the list of prompts still names it)
    a project   none of its folders is there any more. One that is still there is taken as it is now: commits its owner has
                rewritten or thrown away do not come back

To forget what was read before, delete WORK/data and read again."""
from __future__ import annotations

import argparse
import glob
import json
import os
import shutil
from collections import Counter

from .analyze import family
from .leave_out import load, rows, save
from .roots import atomic_open


def same(e):
    """What makes two records one event, whichever session they stand in: a session that is resumed copies what went before."""
    if e.get("rid"):
        return hash((family(e.get("src", "?")), e["rid"]))
    return hash((family(e.get("src", "?")), e.get("k"), e.get("ts"), e.get("day"), e.get("what"), e.get("who"), e.get("tool"), e.get("sub_cmd"), e.get("ph"), e.get("added"), e.get("removed")))


def lane(e):
    return (family(e.get("src", "?")), e["sid"]) if e.get("sid") else None


def real(lane):
    """Not a day of the tool's own totals, which backfill.py files as a session."""
    return lane and not str(lane[1]).startswith("official-")


def logs(old, new):
    """The events of one file, old and new. Returns how many sessions were carried over."""
    if not os.path.exists(new):
        shutil.copyfile(old, new)
        return len({x for x in (lane(e) for _, e in rows(old)) if real(x)})
    now, then = (Counter(lane(e) for _, e in rows(f)) for f in (new, old))
    back = {x for x, n in then.items() if x and n > now[x]}
    if not back and not then[None]:
        return 0
    there, loose = set(), Counter()
    with atomic_open(new + ".both") as out:
        for line, e in rows(new):
            if lane(e) in back:
                continue
            out.write(line)
            if lane(e):
                there.add(same(e))
            else:
                loose[same(e)] += 1
        for line, e in rows(old):
            if lane(e) in back:
                if e.get("k") == "session" or same(e) not in there:
                    out.write(line)
            elif not lane(e):                        # it names no session: one by one, and two alike are two
                loose[same(e)] -= 1
                if loose[same(e)] < 0:
                    out.write(line)
    os.replace(new + ".both", new)
    return sum(1 for x in back if real(x) and x not in now)


def counts(c):
    return c.get("bucket") in ("default", "branch", "archive") and not c.get("merge") and not c.get("rw_dup_of")


def commits(old, new):
    """Returns how many projects were carried over."""
    at = lambda folder, name: os.path.join(folder, name)
    a, b = at(old, "git.commits.jsonl.gz"), at(new, "git.commits.jsonl.gz")
    if not os.path.exists(a):
        return 0
    seen, alike, there = set(), set(), {p["project_key"] for p in load(at(new, "git.projects.json"), [])}
    for _, c in rows(b) if os.path.exists(b) else ():
        seen.add(c["sha"]), alike.add(c.get("sig")), there.add(c.get("proj"))
    gone, known = Counter(), Counter()
    for _, c in rows(a):
        if counts(c) and c.get("proj") not in there:
            gone[c["proj"]] += 1
            known[c["proj"]] += c["sha"] in seen
    back = {p for p, n in gone.items() if known[p] <= n / 2}         # otherwise it is still there under another key: its folder was moved
    if not back:
        return 0
    with atomic_open(b + ".both") as out:
        for line, _ in rows(b) if os.path.exists(b) else ():
            out.write(line)
        for line, c in rows(a):
            if c.get("proj") in back and c["sha"] not in seen:
                if c.get("sig") and c["sig"] in alike and not c.get("rw_dup_of"):
                    line = json.dumps({**c, "rw_dup_of": "elsewhere"}, ensure_ascii=False) + "\n"
                out.write(line)
    os.replace(b + ".both", b)
    for name in ("git.projects.json", "git.repos.json"):
        save(at(new, name), load(at(new, name), []) + [x for x in load(at(old, name), []) if x.get("project_key") in back])
    return len(back)


def run(old, new):
    if os.path.exists(os.path.join(new, "git.commits.jsonl.gz")) or os.path.exists(os.path.join(old, "git.commits.jsonl.gz")):
        return commits(old, new), "project"
    n = 0
    for f in sorted(glob.glob(os.path.join(glob.escape(old), "*"))):
        to = os.path.join(new, os.path.basename(f))
        if f.endswith(".events.jsonl.gz"):
            n += logs(f, to)
        elif os.path.isfile(f) and not os.path.exists(to) and "official" in os.path.basename(f):      # the tool's own totals, if it has none any more
            shutil.copyfile(f, to)
    return n, "session"


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--old", required=True), ap.add_argument("--new", required=True)
    a = ap.parse_args(argv)
    n, what = run(a.old, a.new)
    print(json.dumps({"n": n, "what": what}))


if __name__ == "__main__":
    main()
