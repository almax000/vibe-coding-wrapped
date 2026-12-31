#!/usr/bin/env python3
"""One entry point: list what would be read, collect it, count it, write facts.json.

    python3 scripts/vcw/run.py --discover
    python3 scripts/vcw/run.py --work DIR --year 2026 --tz Asia/Tokyo --yes-scan
    python3 scripts/vcw/run.py --work DIR --career --tz Asia/Tokyo --sources codex,git --skip-collect

Everything is written inside --work and nothing is sent anywhere: no step opens a socket. (There are two exceptions, and
each needs its own yes: --gh asks GitHub about your own repositories through the gh command, and --codex-account asks
OpenAI for your own token count by day through the codex command.)

Exit codes: 0 done, 1 a step failed, 2 a wrong or missing argument, 3 the user has not agreed to the scan yet, or a
question has no answer: every one that applies has an option for yes and one for no, and one of the two must be given.
"""
from __future__ import annotations

import argparse
import datetime as dt
import glob
import json
import os
import shutil
import subprocess
import sys

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPTS = os.path.dirname(HERE)
SKILL = os.path.dirname(SCRIPTS)
MARK = ".vcw"      # an empty file in `data`: this folder is ours
if __name__ == "__main__":
    sys.path[0] = SCRIPTS  # not this folder: its module names are too general to be importable from the top level

from vcw import beyond, leave_out as L, rules as R, sources as S  # noqa: E402
from vcw.timecalc import machine_tz, named_tz  # noqa: E402


class Failed(Exception):
    """A step did not finish; the text is one line for the user."""


def parse(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--work", help="private folder for everything this writes: the one the user has chosen. --discover recommends one")
    ap.add_argument("--discover", action="store_true", help="print every location that would be read, and stop")
    ap.add_argument("--json", action="store_true", help="that list as JSON, with the places where nothing was found")
    ap.add_argument("--yes-scan", action="store_true", help="the user has seen that list and agreed")
    ap.add_argument("--skip-collect", action="store_true", help="reuse what an earlier run collected in --work")
    ap.add_argument("--sources", metavar="A,B", help="read and count only these: " + ", ".join(S.NAMES))
    ap.add_argument("--year", type=int), ap.add_argument("--career", action="store_true")
    ap.add_argument("--since", metavar="DATE"), ap.add_argument("--until", metavar="DATE")
    ap.add_argument("--tz", help="the one time zone every day and clock time is counted in: an IANA name such as Asia/Tokyo, or UTC+9 (default: the one this machine is set to)")
    ap.add_argument("--root", action="append", default=[], help="also search this folder (a backup, another machine's home)")
    ap.add_argument("--scan-root", action="append", default=[], help="also search this folder for Git repositories")
    ap.add_argument("--home", metavar="DIR", help="run as if DIR were the home folder, and read nothing outside it")
    ap.add_argument("--gh", action="store_true", help="with the user's consent: ask GitHub, through their signed-in gh command, "
                    "about their own repositories (releases, deployments, pages) and how many pull requests they opened and got merged")
    ap.add_argument("--no-gh", action="store_true", help="the user said no to that, or gh is not signed in")
    ap.add_argument("--gh-rounds", action="store_true", help="with --gh, if the user wants to know: also how many of the merged ones went back for changes first, "
                    "from the dates, label names and review verdicts of each one. Takes minutes when there are thousands")
    ap.add_argument("--codex-account", action="store_true", help="with the user's consent: ask Codex, through their signed-in codex command, how many tokens their account "
                    "used on which day. It is the vendor's own count and covers other machines and deleted logs, and it then stands for all of Codex")
    ap.add_argument("--no-codex-account", action="store_true", help="the user said no to that")
    ap.add_argument("--nothing-to-leave-out", action="store_true", help="the user was asked for projects to leave out and said there is none")
    ap.add_argument("--leave-out", metavar="WHAT", action="append", default=[], help="a project the user wants no trace of: its folder, OWNER/REPO or "
                    "github.com/OWNER on GitHub, or its name; may be repeated, and is remembered in --work")
    ap.add_argument("--show-skill", metavar="NAME", action="append", default=[], help="a skill of theirs whose name the user has said may be shown; may be repeated. "
                    "Without it a name never leaves WORK/data")
    ap.add_argument("--show-project", metavar="NAME", action="append", default=[], help="the same for a project on the plates")
    ap.add_argument("--title", metavar="NAME", help="which of the titles they have earned the film ends on, if not the first in the summary")
    ap.add_argument("--not-mine", metavar="NAME", action="append", default=[], help="a skill the user says is not of their making; may be repeated, and is remembered in --work")
    ap.add_argument("--launched", metavar="NAME", action="append", default=[], help="a project the user says is out in the world "
                    "although nothing here shows it (NAME=2: it holds two products that are); may be repeated, and is remembered in --work")
    ap.add_argument("--same", metavar="NAME=OTHER", action="append", default=[], help="two names the user says are one product; may be repeated, and is remembered in --work")
    ap.add_argument("--told", metavar="WHAT", action="append", default=[], help="what the user says about a tool, as they say it: \"Cursor 2025-03..2025-08 170d 1180h\" for one that left "
                    "no logs here, \"Codex 2026-04-30\" for one that came before its first log. Never fill in a number for them. May be repeated, and is remembered in --work")
    a = ap.parse_args(argv)
    full = lambda p: os.path.abspath(os.path.expanduser(p))
    a.root, a.scan_root = [full(p) for p in a.root], [full(p) for p in a.scan_root]
    a.explicit = a.sources is not None
    a.sources = [s.strip() for s in a.sources.split(",") if s.strip()] if a.explicit else list(S.NAMES)
    unknown = [s for s in a.sources if s not in S.NAMES]
    if unknown or not a.sources:
        ap.error(f"unknown source: {', '.join(unknown) or '(none given)'}. Known: {', '.join(S.NAMES)}")
    a.sources = [s for s in S.NAMES if s in a.sources]
    for p in a.root + a.scan_root:
        if not os.path.exists(p):
            ap.error(f"no such folder: {p}")
    for yes, no, what in ((a.gh, a.no_gh, "--gh and --no-gh"), (a.codex_account, a.no_codex_account, "--codex-account and --no-codex-account"),
                          (a.leave_out, a.nothing_to_leave_out, "--leave-out and --nothing-to-leave-out")):
        if yes and no:
            ap.error(f"{what} cannot both be the user's answer")
    if a.gh_rounds and not a.gh:
        ap.error("--gh-rounds needs --gh")
    if a.home is not None:
        a.home = full(a.home)
        if not os.path.isdir(a.home):
            ap.error(f"--home: no such folder: {a.home}")
        if a.gh:
            ap.error("--gh cannot be combined with --home: it would ask GitHub about the real user")
        if a.codex_account:
            ap.error("--codex-account cannot be combined with --home: it would ask about the real user")
    try:
        for x in a.leave_out:
            L.Rule(x, a.home or os.path.expanduser("~"))
    except ValueError as e:
        ap.error(f"--leave-out: {e}")
    try:
        a.told = dict(beyond.parse_told(x) for x in a.told)
    except ValueError as e:
        ap.error(f"--told: {e}")
    if any("=" not in x.strip("= ") for x in a.same):
        ap.error("--same: it takes two names, NAME=OTHER")
    if a.discover:
        return a
    if not a.work:
        ap.error("--work DIR is required")
    a.work = full(a.work)
    try:
        a.tz = a.tz or machine_tz()
        today = dt.datetime.now(named_tz(a.tz)).date()
    except ValueError as e:
        ap.error(str(e))
    if (a.year is not None) + a.career + bool(a.since or a.until) != 1:
        ap.error("choose exactly one period: --year YYYY, --career, or --since DATE [--until DATE]. "
                 "Do not guess: ask the user which period the film should cover")

    def day(flag, text):
        try:
            if len(text) != 10:
                raise ValueError
            return dt.date.fromisoformat(text)
        except ValueError:
            ap.error(f"{flag}: {text!r} is not a date like 2026-01-31")
    if a.career:
        a.kind, since, until = "career", None, today
    elif a.year is not None:
        if not 2000 <= a.year <= 2100:
            ap.error(f"--year: {a.year} is not a sensible year")
        a.kind, since, until = "year", dt.date(a.year, 1, 1), min(today, dt.date(a.year, 12, 31))
    else:
        if not a.since:
            ap.error("--until needs --since (use --career for everything)")
        a.kind, since, until = "custom", day("--since", a.since), day("--until", a.until) if a.until else today
    if since and since > until:
        ap.error(f"the period starts ({since}) after it ends ({until})")
    a.since, a.until = since and since.isoformat(), until.isoformat()
    return a


def child_env(a):
    env = dict(os.environ)
    if a.home:
        env = {k: v for k, v in env.items() if k not in S.IDENTITY and not k.startswith("GIT_")}
        user = os.path.basename(a.home) or "user"
        env.update(HOME=a.home, USERPROFILE=a.home, USER=user, LOGNAME=user, USERNAME=user, GIT_CONFIG_NOSYSTEM="1",
                   VCW_ONLY=os.pathsep.join([a.home, SKILL] + ([a.work] if a.work else []) + a.root + a.scan_root))
    if a.work:
        env["TMPDIR"] = env["TEMP"] = env["TMP"] = os.path.join(a.work, "data", ".tmp")
    env.update(PYTHONPATH=SCRIPTS, PYTHONNOUSERSITE="1", PYTHONDONTWRITEBYTECODE="1", PYTHONUTF8="1")
    return env


class Steps:
    def __init__(self, a, env):
        self.env, self.log = env, os.path.join(a.work, "data", "run.log")
        open(self.log, "w").close()

    def __call__(self, label, module, args):
        r = subprocess.run([sys.executable, "-m", module, *args], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
                           encoding="utf-8", errors="replace", cwd=SCRIPTS, env=self.env, stdin=subprocess.DEVNULL)
        said = "(what it says names the projects to leave out: not written down)" if module == "vcw.leave_out" else r.stdout
        with open(self.log, "a", encoding="utf-8") as f:
            f.write(f"\n$ {module} {' '.join('...' if was == '--without' else x for was, x in zip(['', *args], args))}\n{said}\n[exit {r.returncode}]\n")
        self.said = r.stdout
        if r.returncode:
            last = (r.stdout.strip().splitlines() or ["no output"])[-1]
            raise Failed(f"{label} failed: {last[:300]}")


def git_works(env):
    exe = shutil.which("git", path=env.get("PATH"))
    if not exe:
        return False
    if sys.platform == "darwin" and exe == "/usr/bin/git":  # a stub that pops up an installer until the tools exist
        return subprocess.run(["xcode-select", "-p"], capture_output=True, env=env).returncode == 0
    return True


def collect(a, env, step, data, left):
    """Each source goes to a fresh folder. What an earlier run read and is gone by now is added to it, and only then it takes the old one's place."""
    failed, notes = [], {}
    for name in a.sources:
        final, new, was = (os.path.join(data, x + name) for x in ("", ".new-", ".old-"))
        if os.path.isdir(was) and not os.path.isdir(final):       # the last run was cut off between the two renames below
            os.rename(was, final)
        shutil.rmtree(new, ignore_errors=True)
        if name == "git" and not git_works(env):
            if not os.path.isdir(final):
                notes[name] = "Git is not installed"
            continue
        args = ["--out", new]
        for r in a.root + (a.scan_root if name == "git" else []):
            args += ["--root", r]
        if name == "git":
            args += ["--no-fsck", "--tar-list-max-bytes", "0"] + ([] if a.gh else ["--no-gh"]) + (["--leave-out", left] if left else [])
        print(f"reading {S.NAMES[name]} ...", flush=True)
        try:
            step(f"reading {S.NAMES[name]}", "vcw.collectors." + S.COLLECTORS[name], args)
            official = os.path.join(new, "claude-code.official_stats.json")
            if os.path.exists(official):
                step("reading Claude Code totals", "vcw.backfill", ["--official", official, "--out", new, "--tz", a.tz])
            if os.path.isdir(final):
                step(f"keeping what was read of {S.NAMES[name]} before", "vcw.keep", ["--old", final, "--new", new])
                kept = json.loads(step.said)
                if kept["n"]:
                    print(f"  {kept['n']} {kept['what']}{'s' * (kept['n'] != 1)} from an earlier run, no longer on this machine: kept", flush=True)
                shutil.rmtree(was, ignore_errors=True)
                os.rename(final, was)
                os.rename(new, final)
                os.remove(was) if os.path.islink(was) else shutil.rmtree(was)
            else:
                os.rename(new, final)
        except Failed as e:
            shutil.rmtree(new, ignore_errors=True)
            print(f"  {e}", flush=True)
            failed.append(name)
    if failed:
        rest = [s for s in a.sources if s not in failed]
        raise Failed(f"could not read {', '.join(S.NAMES[f] for f in failed)}, so nothing was counted. "
                     + (f"To go on without: --sources {','.join(rest)}" if rest else "See the log"))
    return notes


def leave_out(a, step, data, path):
    """Take the projects the user does not want in it out of what was collected, and say what was found."""
    step("leaving projects out", "vcw.leave_out", ["--data", data] + ([] if a.skip_collect else ["--fresh", ",".join(a.sources)]))
    note = L.load(path)
    many = lambda n, word: f"{n} {word}{'' if n == 1 else 's'}"
    lost = []
    for asked, known in list(note["asked"].items()):
        n = {k: sum(by.get(k, 0) for by in known.get("found", {}).values()) for k in ("projects", "sessions", "commits")}
        if any(n.values()):
            print(f'left out, as asked: "{asked}" ({many(n["projects"], "repository").replace("ys", "ies")}, {many(n["sessions"], "session")})', flush=True)
        elif L.Rule(asked, "/-").slug:
            print(f'nothing on this machine belongs to "{asked}"' + ("; its pull requests are left out" if a.gh else ""), flush=True)
        else:
            lost.append(asked)
            del note["asked"][asked]    # not remembered: if the user is sure that there is nothing, the next run goes on without it
    if lost:
        L.save(path, note) if note["asked"] else os.remove(path)
        raise Failed(f"nothing here belongs to {' or '.join(json.dumps(x, ensure_ascii=False) for x in lost)}, so it could not be left out. Ask the user for the "
                     "folder it is in, or for its name on GitHub (OWNER/REPO), and run again with --skip-collect")
    if note["totals"]:
        print("  Claude Code's own totals of deleted logs do not say which project they came from, so they are not used", flush=True)
    for tool, n in note["loose"].items():
        print(f"  {many(n, 'session')} of {S.NAMES[tool]} do not say which folder they ran in, so they are still counted. If the user minds, leave the tool out with --sources", flush=True)
    return note


def summary(facts, a):
    out = ["", f"Window   {facts['window']['since']} to {facts['window']['until']} ({facts['window']['kind']}, {facts['tz']})"]
    if facts["agents"]:
        out.append("Tools    " + ", ".join(
            f"{g['name']} ({g['days']} day{'s' * (g['days'] != 1)}, {g['first']} to {g['last']})" for g in facts["agents"]))
    else:
        out.append("Tools    no agent activity in this window")
    sp, t, k, c = facts["span"], facts["time"], facts["tokens"], facts["code"]
    if sp["first"]:
        out.append(f"Covered  {sp['first']} to {sp['last']}, {sp['active_days']} active days; size: {facts['size']}")
    how = [f"{k['how'][x]:,} {word}" for x, word in (("logged", "logged"), ("filled", "filled in for lost logs"), ("account", "by the account of Codex")) if (k["how"] or {}).get(x)]
    got = [f"{t['hours']} h (range {t['hours_low']} to {t['hours_high']})" if t["hours"] is not None else "",
           f"{k['total']:,} tokens" + (f" ({', '.join(how)})" if len(how) > 1 else "") if k["total"] is not None else "",
           f"{c['commits']:,} commits, +{c['lines_added']:,} lines" if c["commits"] is not None else "",
           f"{c['projects']} projects: {c['launched']} out in the world, {c['explorations']} experiments" if c["launched"] is not None else ""]
    out.append("Found    " + ("; ".join(x for x in got if x) or "nothing to count"))
    for name, x in L.load(os.path.join(a.work, "data", "told.json"), {}).items():      # in the user's own words, whatever became of it in the count
        out.append(f"Told     {name}: " + (f"{x['from']} to {x['to']}" if x["to"] else f"since {x['from']}") + (f", {x['days']} days" if x["days"] else "") + (f", {x['hours']:g} h" if x["hours"] else ""))
    if t["hours_told"]:
        out.append(f"         so the film says {t['hours_all']:,} h in all")
    if facts["origin"]["ym"]:
        out.append(f"Began    {facts['origin']['ym']} with {facts['origin']['tool']}: {facts['origin']['days']} days from there to the last one")
    for n, x in enumerate(facts["titles"]):
        out.append(("Title    " if n == 0 else "  also   ") + f"{x['en']} ({x['why_en']}) / {x['zh']} ({x['why_zh']})")
    if a.title and not R.called(facts["titles"][0], a.title):
        out.append(f"         {json.dumps(a.title, ensure_ascii=False)} is not among those they have earned, so --title has changed nothing")
    missing = [f"  {k}: {v['why']}" for k, v in facts["have"].items() if v["state"] != "ok" and k != "origin"]   # no earlier beginning than the first log: nothing is missing
    if missing:
        out += ["Missing or incomplete"] + missing
    return "\n".join(out)


def plain(listing):
    """What a person needs to say yes or no: the places that exist, tool by tool."""
    short = lambda p: "~" + p[len(listing["home"]):] if p.startswith(listing["home"]) else p
    size = lambda n: f"{n / 1e9:.1f} GB" if n >= 1e9 else f"{n / 1e6:.1f} MB" if n >= 1e5 else f"{n / 1e3:.0f} KB"
    found = [r for r in listing["locations"] if r["exists"]]
    lines = ["Would be read (so far only names and sizes were looked at):"]
    for r in found:
        much = f"  ({r['files']} file{'' if r['files'] == 1 else 's'}, {size(r['bytes'])})" if r.get("files") else ""
        lines.append(f"  {S.NAMES[r['tool']]}: {r['what']}{much}\n      {short(r['path'])}")
    gone = [n for k, n in S.NAMES.items() if not any(r["tool"] == k for r in found)]
    if gone:
        lines.append("Nothing found for: " + ", ".join(gone))
    if listing["overrides"]:
        lines.append("Folders set by environment variables: " + ", ".join(sorted(listing["overrides"])))
    return "\n".join(lines)


def folder(home, now):
    """The folder to recommend: in the downloads, where people look for what they have just been given. The time is in the name because several agents may be at it on the same day, and none may count into the folder of another."""
    down = os.path.join(home, "Downloads")
    name = os.path.join(down if os.path.isdir(down) and os.access(down, os.W_OK) else home, now.strftime("vibe-coding-wrapped-%Y-%m-%d-%H%M"))
    return next(p for p in [name] + [f"{name}-{n}" for n in range(2, 1000)] if not os.path.exists(p))


def free(work):
    """May a run write here? All that it replaces or deletes is `data` and facts.json. If they are there already, they have to be from this program: it leaves a mark in `data`, and before there was a mark there were its event files."""
    data = os.path.join(work, "data")
    if os.path.exists(os.path.join(data, MARK)) or glob.glob(os.path.join(glob.escape(data), "*", "*.events.jsonl.gz")) or os.path.exists(os.path.join(data, "git", "git.commits.jsonl.gz")):
        return True
    return not os.path.lexists(os.path.join(work, "facts.json")) and (not os.path.lexists(data) or (os.path.isdir(data) and not set(os.listdir(data)) - {".DS_Store"}))


def open_to_git(work, home, env):
    """The Git repository that would take `work` along with the next `git add`, if there is one. Not one that ignores it, and not a home folder that is a repository for the dotfiles: then there would be no place left."""
    work = top = os.path.realpath(work)
    while not (os.path.isfile(os.path.join(top, ".git")) or os.path.exists(os.path.join(top, ".git", "HEAD"))):
        if os.path.dirname(top) == top:
            return None
        top = os.path.dirname(top)
    env = {k: v for k, v in env.items() if not k.startswith("GIT_")}
    ignored = git_works(env) and subprocess.run(["git", "-C", top, "check-ignore", "-q", "--", work], capture_output=True, env=env).returncode == 0
    return None if ignored or top == os.path.realpath(home) else top


def first_and_last(data):
    """The first and the last day of everything that was read, whatever the period."""
    days = {e["ts"][:10] for fp in glob.glob(os.path.join(glob.escape(data), "*", "*.events.jsonl.gz")) for _, e in L.rows(fp) if isinstance(e.get("ts"), str)}
    return min(days, default=None), max(days, default=None)


def unanswered(a, env):
    """The questions that have to be settled before anything is read, and of which the command says neither yes nor no: then nobody has asked."""
    on_path = lambda name: shutil.which(name, path=env.get("PATH"))
    codex = "codex" in a.sources and (on_path("codex") or os.path.isdir(env.get("CODEX_HOME") or os.path.expanduser("~/.codex")))
    known = os.path.exists(os.path.join(a.work, "data", "left-out.json"))      # they named one in an earlier run, and it is remembered
    return [q for q, open_ in (
        ("May GitHub be asked about their repositories and pull requests?  --gh, or --gh --gh-rounds, or --no-gh", on_path("gh") and not (a.gh or a.no_gh)),
        ("May OpenAI be asked for the token count of their Codex account?  --codex-account or --no-codex-account", codex and not (a.codex_account or a.no_codex_account)),
        ("Is there a project they want no trace of?  --leave-out WHAT or --nothing-to-leave-out", not (a.leave_out or a.nothing_to_leave_out or known))) if open_]


def main(argv=None):
    a = parse(argv)
    env = child_env(a)
    home = a.home or os.path.expanduser("~")
    if a.discover or not (a.yes_scan or a.skip_collect):
        listing = S.discover(home, env, a.sources, a.root, a.scan_root)
        save = folder(home, dt.datetime.now())
        print(json.dumps(dict(listing, machine_tz=machine_tz(), work=save), indent=1, ensure_ascii=False) if a.json else plain(listing) + f"\n\nThat is this computer only. If the user has worked with agents on another one too, copy its session folders here and add them with --root."
              f"\n\nEvery day in the film is counted in one time zone: " + (f"{a.tz}, as you say." if a.tz else f"{machine_tz()}, which this machine is set to. If the user has said they live in another one, add --tz.")
              + f"\n\nWhere to save it, if they have no other wish: {save}")
        if a.discover:
            return 0
        print("\nNothing was read. Show the user this list, and run again with --yes-scan once they agree.", file=sys.stderr)
        return 3
    if not a.skip_collect and not a.home and (left := unanswered(a, env)):
        print("Nothing was read. The user has not answered this yet:\n  " + "\n  ".join(left) + "\nAsk them, wait for the answer, and run again with the option for it. Do not answer for them.", file=sys.stderr)
        return 3

    data = os.path.join(a.work, "data")
    stats, facts, tmp = os.path.join(data, "stats.json"), os.path.join(a.work, "facts.json"), os.path.join(data, ".tmp")
    other = "Nothing was read or changed. Ask the user for another folder: --discover recommends a new one."
    if (os.path.realpath(a.work) + os.sep).startswith(os.path.realpath(SKILL) + os.sep):
        print(f"FAILED: {a.work} is in the folder of this skill, where the next update may delete it. {other}", file=sys.stderr)
        return 1
    if top := open_to_git(a.work, home, env):
        print(f"FAILED: {a.work} is inside the Git repository {top}, and the names and paths of the user's projects would go along with the next commit there. {other}", file=sys.stderr)
        return 1
    try:
        if not free(a.work):
            print(f"FAILED: in {a.work} there is a data folder or a facts.json that is not from this skill, and it would be written over. {other}", file=sys.stderr)
            return 1
        os.makedirs(tmp, exist_ok=True)
        open(os.path.join(data, MARK), "w").close()
        with open(os.path.join(data, ".gitignore"), "w") as f:      # should the folder ever get into a repository, this part stays out of it
            f.write("*\n")
    except OSError as e:
        print(f"FAILED: {a.work} cannot be written to ({e.strerror}). On a Mac the app you run in may first have to be allowed into that folder. Or ask the user for another one.", file=sys.stderr)
        return 1
    for old in (stats, facts):  # a failed run must not leave last time's numbers behind
        if os.path.exists(old):
            os.remove(old)
    step = Steps(a, env)
    try:
        notes_file, left = os.path.join(data, "notes.json"), os.path.join(data, "left-out.json")
        if a.leave_out:   # written down first: if this run is cut short, the next one still knows
            note = L.load(left, {"asked": {}})
            L.save(left, {**note, "asked": {**{x: {} for x in a.leave_out}, **note["asked"]}})
        left = left if os.path.exists(left) else None
        if not a.skip_collect:
            notes = collect(a, env, step, data, left)
            with open(notes_file, "w", encoding="utf-8") as f:
                json.dump(notes, f)
        note = leave_out(a, step, data, left) if left else None
        for name, said in (("launched.json", a.launched), ("not-mine.json", a.not_mine), ("same.json", a.same)):
            if said:
                L.save(os.path.join(data, name), sorted(set(L.load(os.path.join(data, name), [])) | set(said)))
        if a.told:
            now = {n.lower() for n in a.told}
            L.save(os.path.join(data, "told.json"), {**{n: t for n, t in L.load(os.path.join(data, "told.json"), {}).items() if n.lower() not in now}, **a.told})
        have = [s for s in a.sources if os.path.isdir(os.path.join(data, s))]
        if a.skip_collect and (not have or (a.explicit and have != a.sources)):
            lost = [s for s in a.sources if s not in have]
            raise Failed(f"--skip-collect: {', '.join(lost)} was never collected in {a.work}")
        window = ["--until", a.until] + (["--since", a.since] if a.since else [])
        common = ["--data", data, "--tz", a.tz, "--sources", ",".join(have)] + window
        without, sure = L.on_github(note)
        if a.gh and "git" in have and not sure:
            print("Pull requests stay out: for something that is left out it is not known which repositories on GitHub belong to it. If the user can tell, "
                  "add --leave-out OWNER/REPO or github.com/OWNER", flush=True)
        elif a.gh and "git" in have:
            print("asking GitHub about your pull requests" + (" (a few minutes when there are thousands)" if a.gh_rounds else "") + " ...", flush=True)
            prs = os.path.join(data, "prs.json")
            step("asking GitHub", "vcw.github", ["--out", prs, "--tz", a.tz] + (["--rounds"] if a.gh_rounds else []) + window + [x for w in without for x in ("--without", w)])
            if json.load(open(prs, encoding="utf-8")) is None:
                print("  GitHub did not answer, so pull requests are left out. Is gh installed and signed in? (gh auth status)", flush=True)
        usage = os.path.join(data, "codex-account", "usage.json")
        if note and "codex" in have and (a.codex_account or os.path.exists(usage)):
            print("  Codex's own totals do not say which project they came from, so they are not used", flush=True)
        elif a.codex_account and "codex" in have:
            print("asking Codex about your account ...", flush=True)
            before = os.path.exists(usage) and os.path.getmtime(usage)
            step("asking Codex", "vcw.codex_account", ["--out", usage])
            if not os.path.exists(usage) or os.path.getmtime(usage) == before:
                print("  Codex did not answer, so " + ("its earlier answer is used" if before else "it is counted from the logs here") + ". Is codex installed, up to date and signed in?", flush=True)
        print("counting ...", flush=True)
        step("counting", "vcw.analyze", common + ["--out", stats])
        step("writing facts.json", "vcw.facts", common + ["--stats", stats, "--kind", a.kind, "--out", facts]
             + [x for flag, names in (("--show-skill=", a.show_skill), ("--show-project=", a.show_project)) for x in (flag + n for n in names)] + (["--title=" + a.title] if a.title else []))
        with open(facts, encoding="utf-8") as f:
            got = json.load(f)
        if not (got["agents"] or got["tools"] or got["code"]["commits"]):
            os.remove(facts)
            first, last = first_and_last(data)
            raise Failed(f"there is nothing to tell about {got['window']['since'] or 'the beginning'} to {got['window']['until']}: no agent at work and no commit of the user's. "
                         + (f"What was read goes from {first} to {last}. Ask the user for another period, and run again with --skip-collect" if first
                            else "No agent has left a log on this computer. If the user has worked with one that leaves none, they can tell you from when to when: --told"))
    except Failed as e:
        print(f"FAILED: {e}\nDetails: {step.log}", file=sys.stderr)
        return 1
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    with open(facts, encoding="utf-8") as f:
        print(summary(json.load(f), a))
    with open(stats, encoding="utf-8") as f:
        clock = json.load(f)["clock"]
    if clock["plausible"] is False:
        print(f"Check the time zone: in {a.tz} the user's quietest six hours start at {clock['quiet_from']:02d}:00, which is no usual time to sleep.\n"
              f"  Ask once where they lived in this period (somewhere around {' or '.join(clock['suggest'])} would make it night), and count again with --tz if it was another place. Some people do work at night: if they say it is right, leave it.")
    told = L.load(os.path.join(data, "names.json"))
    for n in told["strangers"]:
        print(f"not found: {json.dumps(n, ensure_ascii=False)}. No skill is called that, so --not-mine has changed nothing; the names are in ask.txt")
    for n in told["endless"]:
        print(f'not used: what was told about {json.dumps(n, ensure_ascii=False)}. It left no logs here, so its end has to be told too: --told "{n} FROM..TO"')
    for n in told["unknown"]:
        print(f'not shown: {json.dumps(n, ensure_ascii=False)}. Nothing in this period that could be named is called that; the names are in ask.txt')
    if os.path.getsize(os.path.join(data, "ask.txt")):
        print(f"\n{os.path.join(data, 'ask.txt')}  (what to ask the user now; it holds names, so it is for them alone)")
    print(f"\n{facts}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
