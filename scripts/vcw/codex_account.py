"""What Codex says about its own account: how many tokens on which day. Only with --codex-account.

The logs on this computer miss what was deleted, what ran in the cloud and what ran on another machine; the account has it all.
This starts the user's own signed-in codex command as its local server (codex app-server) and asks it that one question,
account/usage/read. It does not open the sign-in file, asks for no conversation, and keeps nothing but days, tokens and two totals."""
import argparse
import json
import os
import queue
import shutil
import subprocess
import threading
import time
from datetime import datetime, timezone

from vcw.roots import atomic_open

NAME = {"name": "vibe_coding_wrapped", "title": "Vibe Coding Wrapped", "version": "1"}


def ask(patience=60):
    """The answer as it came, or None when there is none: no codex, not signed in, a version that does not know the question."""
    exe = shutil.which("codex")
    if not exe:
        return None
    try:
        p = subprocess.Popen([exe, "app-server"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, encoding="utf-8", errors="replace")
    except OSError:
        return None
    lines, end = queue.Queue(), time.monotonic() + patience

    def listen():
        for line in p.stdout:
            lines.put(line)
        lines.put(None)
    threading.Thread(target=listen, daemon=True).start()

    def say(**msg):
        p.stdin.write(json.dumps(msg) + "\n")
        p.stdin.flush()

    def answer(want):
        while (left := end - time.monotonic()) > 0:
            line = lines.get(timeout=left)
            if line is None:
                raise EOFError
            try:
                msg = json.loads(line)
            except ValueError:
                continue
            if isinstance(msg, dict) and msg.get("id") == want and "method" not in msg:
                return msg["result"]
        raise queue.Empty
    try:
        say(id=0, method="initialize", params={"clientInfo": NAME})
        answer(0)
        say(method="initialized", params={})
        say(id=1, method="account/usage/read")
        return answer(1)
    except (OSError, EOFError, KeyError, queue.Empty):
        return None
    finally:
        p.terminate()
        try:
            p.wait(timeout=10)
        except subprocess.TimeoutExpired:
            p.kill()


def kept(got):
    """The days with their tokens and the two totals, and nothing else of the answer. None if it has no such days."""
    whole = lambda v: isinstance(v, int) and not isinstance(v, bool) and v >= 0
    days = [{"startDate": d["startDate"][:10], "tokens": d["tokens"]} for d in (got or {}).get("dailyUsageBuckets") or []
            if isinstance(d, dict) and isinstance(d.get("startDate"), str) and whole(d.get("tokens"))]
    if not days:
        return None
    about = (got or {}).get("summary") or {}
    return {"read_at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "dailyUsageBuckets": days,
            "summary": {k: about[k] for k in ("lifetimeTokens", "longestRunningTurnSec") if whole(about.get(k))}}


def longer(got, before):
    """With the days of an earlier answer that this one does not go back to. An account whose total has shrunk is another account."""
    if before and got["summary"].get("lifetimeTokens", 0) >= before["summary"].get("lifetimeTokens", 0) > 0:
        now = {d["startDate"] for d in got["dailyUsageBuckets"]}
        got["dailyUsageBuckets"] = sorted([d for d in before["dailyUsageBuckets"] if d["startDate"] < min(now)] + got["dailyUsageBuckets"], key=lambda d: d["startDate"])
    return got


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--out", required=True)
    a = ap.parse_args(argv)
    got = kept(ask())
    if got:                                                 # otherwise what an earlier run was told stays
        os.makedirs(os.path.dirname(a.out), exist_ok=True)
        before = None
        if os.path.exists(a.out):
            with open(a.out, encoding="utf-8") as f:
                before = json.load(f)
        got = longer(got, before)
        with atomic_open(a.out, gz=False) as f:
            json.dump(got, f, indent=1)
    print(f"{len(got['dailyUsageBuckets'])} days" if got else "no answer")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
