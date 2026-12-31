"""Totals of the user's own pull requests inside the window, asked through their signed-in gh command (only with --gh).

With --rounds it also reads the history of every merged one, to know how many went back for changes first. That reading
takes four things: when commits were made, when a branch was force-pushed, the names of labels, and the verdict of a
review. No title, description, comment, name or code is asked for, and only two totals leave this file."""
import argparse
import json
import re
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, time as clock, timedelta, timezone

from vcw.collectors.collect_git import gh_pull_requests, gh_rows, parse_iso
from vcw.roots import atomic_open
from vcw.timecalc import named_tz

SENT_BACK = re.compile(r"(needs?|requires?)[-_ :/]*(fix(es)?|changes?|work|revision|rework)|changes?[-_ ]*(needed|requested|required)", re.I)
EVENTS = """timelineItems(first:100,after:$more,itemTypes:[PULL_REQUEST_COMMIT,PULL_REQUEST_REVIEW,HEAD_REF_FORCE_PUSHED_EVENT,LABELED_EVENT]){
 pageInfo{hasNextPage endCursor} nodes{__typename ...on PullRequestCommit{commit{committedDate parents{totalCount}}}
 ...on PullRequestReview{state at:submittedAt} ...on HeadRefForcePushedEvent{at:createdAt} ...on LabeledEvent{at:createdAt label{name}}}}"""
PAGE = """query($q:String!,$n:Int!,$next:String,$more:String){search(type:ISSUE,query:$q,first:$n,after:$next){issueCount
 pageInfo{hasNextPage endCursor} nodes{...on PullRequest{id mergedAt %s}}}}""" % EVENTS
REST = "query($id:ID!,$more:String){node(id:$id){...on PullRequest{%s}}}" % EVENTS
PATIENCE = 600                                             # seconds; after that the film simply does without


def rounds(pr):
    """How often this pull request was sent back (a label that says so, or a review that requests changes) and then
    changed (a commit of its own, or a force-push) before it was merged. However many remarks and commits: one round."""
    ev = []
    for e in pr["timelineItems"]["nodes"]:
        kind, c = e["__typename"], e.get("commit") or {}
        push = kind == "HeadRefForcePushedEvent" or (kind == "PullRequestCommit" and c["parents"]["totalCount"] < 2)   # merging the base branch changes nothing
        back = (kind == "PullRequestReview" and e["state"] == "CHANGES_REQUESTED") or (kind == "LabeledEvent" and SENT_BACK.fullmatch(e["label"]["name"].strip()))
        at = parse_iso(c.get("committedDate") or e.get("at") or "")
        if at and (push or back) and at <= parse_iso(pr["mergedAt"]):
            ev.append((at, bool(back)))
    n, waiting = 0, False
    for _, back in sorted(ev):
        n, waiting = n + (waiting and not back), back
    return n


def reworked(since, until, without=""):
    """{"reworked", "rounds"} over the merged pull requests opened between two moments, or both None when GitHub did not tell all of it."""
    began = time.monotonic()

    def ask(query, **values):
        for wait in (0, 2, 8, 20):
            time.sleep(wait)
            if time.monotonic() - began > PATIENCE:
                break
            args = [x for k, v in values.items() if v is not None for x in ("-F" if isinstance(v, int) else "-f", f"{k}={v}")]
            got = gh_rows(["graphql", "-f", "query=" + query, *args, "--jq", ".data|@json"], timeout=60)
            if got:
                return got[0]
        raise TimeoutError

    def read(a, b):
        z = [x.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ") for x in (a, b, until)]
        out, cursor = {}, None
        while True:
            s = ask(PAGE, q=f"is:pr author:@me is:merged created:{z[0]}..{z[1]} merged:<={z[2]}{without}", n=25, next=cursor)["search"]
            if s["issueCount"] > 900 and (b - a).total_seconds() > 2:      # a search never lists more than 1,000
                mid = (a + (b - a) / 2).replace(microsecond=0)
                return {**read(a, mid), **read(mid + timedelta(seconds=1), b)}
            for pr in s["nodes"]:
                items = (pr or {}).get("timelineItems")
                while items and items["pageInfo"]["hasNextPage"]:
                    more = ask(REST, id=pr["id"], more=items["pageInfo"]["endCursor"])["node"]["timelineItems"]
                    items["pageInfo"] = more["pageInfo"]
                    items["nodes"] += more["nodes"]
                if items:
                    out[pr["id"]] = rounds(pr)
            if not s["pageInfo"]["hasNextPage"]:
                if len(out) < s["issueCount"]:             # some of them may not be read (an organisation's sign-in): then the total is unknown
                    raise LookupError
                return out
            cursor = s["pageInfo"]["endCursor"]

    since = (since or datetime(2008, 1, 1, tzinfo=timezone.utc)).replace(microsecond=0)
    edges = [(since + (until - since) * k / 4).replace(microsecond=0) for k in range(5)]
    try:
        with ThreadPoolExecutor(3) as pool:
            parts = list(pool.map(read, [edges[0]] + [e + timedelta(seconds=1) for e in edges[1:4]], edges[1:]))
    except (TimeoutError, LookupError, KeyError, TypeError):
        return {"reworked": None, "rounds": None}
    again = [n for n in {k: n for p in parts for k, n in p.items()}.values() if n]
    return {"reworked": len(again), "rounds": sum(again)}


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--out", required=True), ap.add_argument("--until", required=True), ap.add_argument("--since"), ap.add_argument("--tz", required=True), ap.add_argument("--rounds", action="store_true")
    ap.add_argument("--without", action="append", default=[], metavar="OWNER[/REPO]", help="count nothing of this repository, or of this owner")
    a = ap.parse_args()
    def edge(day, at):   # the days of the film are days where the user lives
        return day and datetime.combine(datetime.fromisoformat(day).date(), at, named_tz(a.tz))
    span = edge(a.since, clock(0, 0)), edge(a.until, clock(23, 59, 59))
    without = sorted({x.lower() for x in a.without if re.fullmatch(r"[\w.-]+(/[\w.-]+)?", x)})
    minus = "".join(f" -{'repo' if '/' in x else 'user'}:{x}" for x in without)
    got = gh_pull_requests(*span, minus)
    if got and a.rounds:
        got.update(reworked(*span, minus) if got["merged"] else {"reworked": 0, "rounds": 0})
    with atomic_open(a.out, gz=False) as f:
        json.dump(got and {**got, "since": a.since, "until": a.until, "without": without}, f)
