#!/usr/bin/env python3
"""Make a fake user home full of synthetic agent logs and Git repos, for end-to-end tests.

    python3 make_sample_home.py --profile heavy|light|tiny|nogit --out DIR [--seed N] [--tz Area/City]

Everything is invented: the user is "Sam Rivers" <sam@example.com> and all text is filler.
The strings SENTINEL-PROMPT-TEXT (some prompts) and SENTINEL-PROJECT (some project and repo
names) are planted so a test can prove that neither reaches the rendered output.

The same profile, seed, time zone and --out path give the same content. Times of day are
meant in --tz (default: the machine's zone); give run.py the same one, or the clock in the film moves.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import random
import sqlite3
import subprocess
import sys
import uuid
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

USER, EMAIL = "Sam Rivers", "sam@example.com"
PROMPT_MARK, PROJECT_MARK = "SENTINEL-PROMPT-TEXT", "SENTINEL-PROJECT"
HOUSE_MODEL = "sam-lab-experimental-1"
LAST_DAY = date(2026, 12, 15)

# (name, language, extension, manifest, manifest text, tags)
PROJECTS = [
    ("recipe-box", "TypeScript", "ts", "package.json",
     '{"name":"recipe-box","dependencies":{"react":"19.0.0","next":"16.0.0"}}\n', ["v0.1.0", "v0.2.0", "v1.0.0"]),
    (PROJECT_MARK + "-atlas", "Python", "py", "pyproject.toml",
     '[project]\nname = "atlas"\ndependencies = ["fastapi", "pydantic"]\n', []),
    ("garden-planner", "Go", "go", "go.mod", "module example.com/garden\n\ngo 1.24\n", []),
    (PROJECT_MARK + "-site", "CSS", "css", "package.json",
     '{"name":"site","devDependencies":{"vite":"7.0.0"}}\n', []),
    ("ledger-cli", "Rust", "rs", "Cargo.toml", '[package]\nname = "ledger"\nversion = "0.1.0"\n', []),
]

# tool -> [(first day, [(model, weight), ...])]
MODELS = {
    "claude": [
        ("2025-10-01", [("claude-sonnet-4-5-20250929", 7), ("claude-opus-4-1-20250805", 1)]),
        ("2025-11-25", [("claude-opus-4-5-20251101", 5), ("claude-sonnet-4-5-20250929", 3),
                        ("claude-haiku-4-5-20251001", 1)]),
        ("2026-02-18", [("claude-opus-4-6", 5), ("claude-sonnet-4-6", 3), ("claude-haiku-4-5-20251001", 1)]),
        ("2026-05-29", [("claude-opus-4-8", 6), ("claude-sonnet-4-6", 3)]),
        ("2026-07-25", [("claude-opus-5", 6), ("claude-sonnet-5", 3), ("claude-fable-5", 1)]),
        ("2026-10-08", [("claude-opus-5-5", 6), ("claude-sonnet-5-5", 3), ("claude-haiku-5-5", 1),
                        ("claude-fable-5-1", 1)]),
        ("2026-11-10", [("claude-opus-5-5", 6), ("claude-sonnet-5-5", 3), ("claude-haiku-5-5", 1),
                        ("claude-fable-5-2", 1)]),
    ],
    "codex": [
        ("2025-10-01", [("gpt-5", 1)]),
        ("2025-12-12", [("gpt-5.2", 3), ("gpt-5.1", 1)]),
        ("2026-03-18", [("gpt-5.4", 3), ("gpt-5.4-mini", 1)]),
        ("2026-07-10", [("gpt-5.6-sol", 3), ("gpt-5.6-terra", 1)]),
        ("2026-09-30", [("gpt-6.1-sol", 3), ("gpt-6-luna", 1)]),
        ("2026-11-18", [("gpt-6.2-sol", 4), (HOUSE_MODEL, 1)]),
    ],
    "opencode": [
        ("2025-10-01", [("glm-4.6", 2), ("kimi-k2.5", 1)]),
        ("2026-03-01", [("glm-5", 2), ("kimi-k2.5", 1), ("qwen3.7-max", 1)]),
        ("2026-09-01", [("kimi-k3", 2), ("glm-5.3-flash", 1), ("claude-sonnet-5", 1)]),
        ("2026-11-01", [("kimi-k3", 2), ("qwen3.8-max", 1), (HOUSE_MODEL, 1)]),
    ],
    "pi": [
        ("2025-10-01", [("deepseek-chat", 3), ("deepseek-reasoner", 1)]),
        ("2026-04-27", [("deepseek-v4-pro", 2), ("deepseek-v4-flash", 1)]),
    ],
    "gemini": [
        ("2025-10-01", [("gemini-2.5-pro", 3), ("gemini-2.5-flash", 1)]),
        ("2026-01-01", [("gemini-3-pro-preview", 2), ("gemini-3-flash-preview", 1)]),
        ("2026-06-01", [("gemini-3.5-flash", 2), ("gemini-3.1-pro-preview", 1)]),
    ],
}
PROVIDER = {"glm": "zai", "kimi": "moonshot", "qwen": "alibaba", "claude": "anthropic", "deepseek": "deepseek"}
PROMPTS = [
    "Please tidy up the helper in this module.",
    "Add a test for the empty case and run it.",
    "Why does this function return early?",
    "Rename the option and update the callers.",
    "Make the layout work on a narrow window.",
    "Summarise what changed since this morning.",
    "Go ahead with the second approach.",
    "The check still fails, look again.",
]
REPLIES = [
    "I read the file and will make a small change.",
    "The test passes now.",
    "Updated the callers and checked the result.",
    "Here is what I found in this module.",
]


def compact(obj):
    return json.dumps(obj, separators=(",", ":"), ensure_ascii=False)


# the skills this user wrote, by project: (file, name it is called by, when it was made and changed: share of the project's commits)
SKILLS = {0: [(".claude/skills/morning-tidy/SKILL.md", "morning-tidy", (.2, .3, .5, .6, .8)), (".claude/commands/ship-it.md", "ship-it", (.4, .7))],
          1: [(".claude/skills/release-notes/SKILL.md", "release-notes", (.3, .45, .9))],
          2: [(".claude/skills/second-look/SKILL.md", "second-look", (.5, .55, .6, .95)), (".claude/skills/paint-test/SKILL.md", "paint-test", (.7,))]}


class Home:
    def __init__(self, path: Path, rng: random.Random, tz):
        self.path, self.rng, self.tz = path, rng, tz
        self.more = random.Random("dealings")
        self.files = {}          # relative path -> list of JSON lines
        self.history = []        # Claude Code history.jsonl rows
        self.oc_sessions, self.oc_messages, self.oc_parts = [], [], []
        self.work = {}           # project name -> prompt times (for commit dates)

    # ---- small helpers
    def aware(self, t: datetime) -> datetime:
        return t.replace(tzinfo=self.tz) if self.tz else t.astimezone()

    def iso(self, t):
        return self.aware(t).astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"

    def ms(self, t):
        return int(self.aware(t).timestamp() * 1000)

    def uid(self):
        return str(uuid.UUID(int=self.rng.getrandbits(128), version=4))

    def hexid(self, n=16):
        return "%0*x" % (n, self.rng.getrandbits(n * 4))

    def emit(self, rel, obj):
        self.files.setdefault(rel, []).append(compact(obj))

    def model(self, tool, t):
        day = t.date().isoformat()
        choices = MODELS[tool][0][1]
        for first, models in MODELS[tool]:
            if day >= first:
                choices = models
        return self.rng.choices([m for m, _ in choices], [w for _, w in choices])[0]

    def prompt_text(self):
        text = self.rng.choice(PROMPTS)
        return text + " " + PROMPT_MARK if self.rng.random() < 0.12 else text

    def tokens(self):
        r = self.rng
        return {"in": r.randint(20, 2500), "out": r.randint(120, 2600),
                "cr": r.randint(15_000, 140_000), "cw": r.randint(500, 7000)}

    def lines(self, ext, n):
        lead = "--" if ext == "sql" else ("/*" if ext == "css" else ("#" if ext == "py" else "//"))
        tail = " */" if ext == "css" else ""
        return "".join(f"{lead} sample line {self.rng.randint(1, 9999)}{tail}\n" for _ in range(n))

    def turns(self, prompt_at, limit, lo=2, hi=7):
        """Times of the agent's steps after a prompt, all before `limit`."""
        t, out = prompt_at + timedelta(seconds=self.rng.randint(5, 20)), []
        for _ in range(self.rng.randint(lo, hi)):
            if t >= limit:
                break
            out.append(t)
            t += timedelta(seconds=self.rng.randint(25, 100))
        return out

    def project_dir(self, project):
        return str(self.path / "Documents" / project[0])

    # ---- Claude Code
    def claude_session(self, project, times, end, subagents=None):
        """`subagents` = {prompt index: (count, minutes)}."""
        cwd, sid = self.project_dir(project), self.uid()
        folder = ".claude/projects/" + "".join(c if c.isalnum() else "-" for c in cwd)
        rel = f"{folder}/{sid}.jsonl"
        for i, t in enumerate(times):
            base = {"sessionId": sid, "cwd": cwd, "version": "2.1.%d" % (t.month * 10), "entrypoint": "cli"}
            text = self.prompt_text()
            self.emit(rel, dict(base, type="user", timestamp=self.iso(t), uuid=self.uid(), promptSource="typed",
                                origin={"kind": "human"}, message={"role": "user", "content": text}))
            self.history.append({"display": text, "timestamp": self.ms(t), "sessionId": sid, "project": cwd})
            limit = times[i + 1] if i + 1 < len(times) else end
            steps = self.turns(t, limit)
            for at in steps:
                self.claude_step(rel, base, project, at, self.model("claude", at))
            self.dealings(rel, base, limit, bool(subagents and i in subagents))
            if subagents and i in subagents:
                count, minutes = subagents[i]
                start = t + timedelta(seconds=30)
                for _ in range(count):
                    self.claude_subagent(folder, sid, base, project, start, start + timedelta(minutes=minutes))
                at = start
                while at < start + timedelta(minutes=minutes):   # the main loop keeps polling
                    self.claude_step(rel, base, project, at, self.model("claude", at))
                    at += timedelta(seconds=self.rng.randint(70, 110))

    def dealings(self, rel, base, before, sends, side=False):
        """What agents do with each other, and the skills they call, just before `before`. Drawn from a source of chance of its own."""
        r, day = self.more, before.toordinal()
        calls = [("SubagentHandback", {})] if side else [(name, inp) for name, inp, odds in (
            ("SendMessage", {"to": "helper", "message": "go on"}, .9 if sends else 0), ("SendMessage", {"to": "helper", "message": "thanks"}, .6 if sends else 0),
            ("advisor", {}, .10), ("AskUserQuestion", {"questions": []}, .06), ("Sleep", {"seconds": 30}, .03), ("ScheduleWakeup", {"delaySeconds": 900}, .02),
            ("Skill", {"skill": "morning-tidy"}, .09), ("Skill", {"skill": "second-look"}, .03), ("Skill", {"skill": "release-notes"}, .01),
            ("Skill", {"skill": "somebody-elses"}, .02)) if r.random() < odds and (name != "Skill" or day > date(2026, 6, 1).toordinal())]
        for i, (name, inp) in enumerate(calls):
            at, mark = before - timedelta(seconds=25 - 3 * i), f"{r.getrandbits(80):020x}"
            self.emit(rel, dict(base, type="assistant", timestamp=self.iso(at), uuid="x" + mark, **({"isSidechain": True} if side else {}),
                                message={"id": "msg_x" + mark, "model": "claude-sonnet-5", "role": "assistant", "stop_reason": "tool_use",
                                         "content": [{"type": "tool_use", "id": "toolu_x" + mark, "name": name, "input": inp}]}))

    def claude_step(self, rel, base, project, at, model, side=False):
        r, tk = self.rng, self.tokens()
        tool_id, ext = "toolu_" + self.hexid(), project[2]
        kind = r.choices(["Edit", "Write", "Read", "Bash", None], [3, 1, 3, 2, 2])[0]
        content = [{"type": "text", "text": r.choice(REPLIES)}]
        result = None
        if kind:
            path = f"{base['cwd']}/src/part{r.randint(1, 30)}.{ext}"
            if kind == "Edit":
                old, new = self.lines(ext, r.randint(1, 4)), self.lines(ext, r.randint(2, 12))
                inp = {"file_path": path, "old_string": old, "new_string": new}
                result = {"filePath": path, "structuredPatch": [{"lines": ["-" + x for x in old.splitlines()]
                                                                + ["+" + x for x in new.splitlines()]}]}
            elif kind == "Write":
                text = self.lines(ext, r.randint(8, 40))
                inp = {"file_path": path, "content": text}
                result = {"type": "create", "filePath": path, "content": text}
            else:
                inp = {"file_path": path} if kind == "Read" else {"command": "true"}
                result = {"ok": True}
            content.append({"type": "tool_use", "id": tool_id, "name": kind, "input": inp})
        usage = {"input_tokens": tk["in"], "output_tokens": tk["out"], "cache_read_input_tokens": tk["cr"],
                 "cache_creation_input_tokens": tk["cw"],
                 "cache_creation": {"ephemeral_5m_input_tokens": tk["cw"], "ephemeral_1h_input_tokens": 0}}
        extra = {"isSidechain": True} if side else {}
        self.emit(rel, dict(base, type="assistant", timestamp=self.iso(at), uuid=self.uid(), **extra,
                            message={"id": "msg_" + self.hexid(24), "model": model, "role": "assistant",
                                     "content": content, "usage": usage,
                                     "stop_reason": "tool_use" if kind else "end_turn"}))
        if kind:
            self.emit(rel, dict(base, type="user", timestamp=self.iso(at + timedelta(seconds=3)), uuid=self.uid(),
                                toolUseResult=result, **extra,
                                message={"role": "user", "content": [
                                    {"type": "tool_result", "tool_use_id": tool_id, "content": "ok"}]}))

    def claude_subagent(self, folder, sid, base, project, start, stop):
        agent = self.hexid(17)
        rel = f"{folder}/{sid}/subagents/agent-{agent}.jsonl"
        model = self.model("claude", start)
        side = dict(base, agentId=agent)
        self.emit(rel, dict(side, type="user", timestamp=self.iso(start), uuid=self.uid(), isSidechain=True,
                            message={"role": "user", "content": "Look into one part of this task."}))
        at = start + timedelta(seconds=8)
        while at < stop:
            self.claude_step(rel, side, project, at, model, side=True)
            at += timedelta(seconds=self.rng.randint(55, 100))
        self.dealings(rel, side, stop, False, side=True)
        self.files[rel[:-len(".jsonl")] + ".meta.json"] = [compact({"agentType": "general-purpose"})]

    # ---- Codex
    def codex_session(self, project, times, end):
        sid, cwd, ext = self.uid(), self.project_dir(project), project[2]
        t0 = times[0]
        stamp = self.aware(t0).astimezone(timezone.utc).strftime("%Y-%m-%dT%H-%M-%S")
        rel = f".codex/sessions/{t0:%Y/%m/%d}/rollout-{stamp}-{sid}.jsonl"

        def line(at, kind, payload):
            self.emit(rel, {"timestamp": self.iso(at), "type": kind, "payload": payload})

        def item(at, turn, body):
            line(at, "event_msg", {"type": "item_completed", "turn_id": turn, "item": body})

        line(t0, "session_meta", {"id": sid, "cwd": cwd, "originator": "codex_cli_rs", "source": "cli",
                                  "cli_version": "0.%d.0" % (40 + t0.month)})
        for i, t in enumerate(times):
            turn, model = self.uid(), self.model("codex", t)
            line(t, "turn_context", {"turn_id": turn, "cwd": cwd, "model": model, "effort": "high"})
            line(t, "event_msg", {"type": "task_started", "turn_id": turn,
                                  "turn_attribution": {"turn_trigger": "composer"}})
            item(t, turn, {"type": "UserMessage", "content": [{"type": "text", "text": self.prompt_text()}]})
            steps = self.turns(t, times[i + 1] if i + 1 < len(times) else end)
            for at in steps:
                pick = self.rng.random()
                if pick < 0.4:
                    n = self.rng.randint(2, 14)
                    diff = "@@ -1,1 +1,%d @@\n-old line\n" % n + "".join(
                        "+" + x + "\n" for x in self.lines(ext, n).splitlines())
                    item(at, turn, {"type": "FileChange", "changes": {
                        f"{cwd}/src/part{self.rng.randint(1, 30)}.{ext}": {"type": "update", "unified_diff": diff}}})
                elif pick < 0.75:
                    item(at, turn, {"type": "CommandExecution", "command": "true"})
                else:
                    item(at, turn, {"type": "AgentMessage",
                                    "content": [{"type": "Text", "text": self.rng.choice(REPLIES)}]})
                tk = self.tokens()
                inp = tk["in"] + tk["cr"]
                line(at + timedelta(seconds=1), "token_usage_record", {
                    "thread_id": sid, "turn_id": turn, "model": model, "response_id": "resp_" + self.hexid(24),
                    "usage": {"input_tokens": inp, "cached_input_tokens": tk["cr"], "output_tokens": tk["out"],
                              "reasoning_output_tokens": tk["out"] // 3, "total_tokens": inp + tk["out"]}})
            if steps:
                line(steps[-1] + timedelta(seconds=5), "event_msg", {"type": "task_complete", "turn_id": turn})

    # ---- Pi
    def pi_session(self, project, times, end):
        sid, cwd, ext = self.uid(), self.project_dir(project), project[2]
        folder = "--" + cwd.strip("/").replace("/", "-") + "--"
        stamp = self.aware(times[0]).astimezone(timezone.utc).strftime("%Y-%m-%dT%H-%M-%S-000Z")
        rel = f".pi/agent/sessions/{folder}/{stamp}_{sid}.jsonl"
        self.emit(rel, {"type": "session", "version": 3, "id": sid, "timestamp": self.iso(times[0]), "cwd": cwd})

        def message(at, body):
            self.emit(rel, {"type": "message", "id": self.hexid(8), "timestamp": self.iso(at),
                            "message": dict(body, timestamp=self.ms(at))})

        for i, t in enumerate(times):
            message(t, {"role": "user", "content": [{"type": "text", "text": self.prompt_text()}]})
            for at in self.turns(t, times[i + 1] if i + 1 < len(times) else end):
                tk, model = self.tokens(), self.model("pi", at)
                path = f"src/part{self.rng.randint(1, 30)}.{ext}"
                call = self.rng.choice([
                    ("edit", {"path": path, "oldText": self.lines(ext, 2), "newText": self.lines(ext, 6)}),
                    ("write", {"path": path, "content": self.lines(ext, 15)}),
                    ("read", {"path": path}), ("bash", {"command": "true"})])
                message(at, {"role": "assistant", "model": model, "provider": "deepseek",
                             "responseId": "pi-" + self.hexid(20), "stopReason": "toolUse",
                             "content": [{"type": "text", "text": self.rng.choice(REPLIES)},
                                         {"type": "toolCall", "id": self.hexid(8), "name": call[0],
                                          "arguments": call[1]}],
                             "usage": {"input": tk["in"], "output": tk["out"], "cacheRead": tk["cr"],
                                       "cacheWrite": 0, "totalTokens": tk["in"] + tk["out"] + tk["cr"]}})
                message(at + timedelta(seconds=3), {"role": "toolResult", "toolName": call[0],
                                                    "content": [{"type": "text", "text": "ok"}]})

    # ---- Gemini CLI
    def gemini_session(self, project, times, end):
        sid, cwd = self.uid(), self.project_dir(project)
        phash = hashlib.sha256(cwd.encode()).hexdigest()
        messages = []
        for i, t in enumerate(times):
            messages.append({"id": self.uid(), "timestamp": self.iso(t), "type": "user", "content": self.prompt_text()})
            for at in self.turns(t, times[i + 1] if i + 1 < len(times) else end):
                tk = self.tokens()
                messages.append({"id": self.uid(), "timestamp": self.iso(at), "type": "gemini",
                                 "model": self.model("gemini", at), "content": self.rng.choice(REPLIES),
                                 "toolCalls": [{"name": self.rng.choice(["read_file", "replace", "run_shell_command"])}],
                                 "tokens": {"input": tk["in"] + tk["cr"], "output": tk["out"], "cached": tk["cr"],
                                            "thoughts": tk["out"] // 4, "tool": 0}})
        stamp = self.aware(times[0]).astimezone(timezone.utc).strftime("%Y-%m-%dT%H-%M")
        self.files[f".gemini/tmp/{phash}/chats/session-{stamp}-{sid[:8]}.json"] = [compact(
            {"sessionId": sid, "projectHash": phash, "startTime": self.iso(times[0]),
             "lastUpdated": messages[-1]["timestamp"], "messages": messages})]

    # ---- OpenCode
    def opencode_session(self, project, times, end):
        sid, cwd, ext = "ses_" + self.hexid(24), self.project_dir(project), project[2]

        def message(at, data):
            mid = "msg_" + self.hexid(24)
            data["time"] = {"created": self.ms(at)}
            self.oc_messages.append((mid, sid, compact(data)))
            return mid

        def part(mid, data):
            self.oc_parts.append(("prt_" + self.hexid(24), mid, compact(data)))

        last = times[0]
        for i, t in enumerate(times):
            part(message(t, {"role": "user"}), {"type": "text", "text": self.prompt_text()})
            for at in self.turns(t, times[i + 1] if i + 1 < len(times) else end):
                tk, model = self.tokens(), self.model("opencode", at)
                reason = tk["out"] // 5
                mid = message(at, {
                    "role": "assistant", "modelID": model,
                    "providerID": PROVIDER.get(model.split("-")[0], "local"), "path": {"cwd": cwd}, "cost": 0,
                    "tokens": {"input": tk["in"], "output": tk["out"], "reasoning": reason,
                               "cache": {"read": tk["cr"], "write": tk["cw"]},
                               "total": tk["in"] + tk["out"] + reason + tk["cr"] + tk["cw"]}})
                tool = self.rng.choice(["edit", "write", "read", "bash"])
                path = f"{cwd}/src/part{self.rng.randint(1, 30)}.{ext}"
                inp = {"edit": {"filePath": path, "oldString": self.lines(ext, 2), "newString": self.lines(ext, 7)},
                       "write": {"filePath": path, "content": self.lines(ext, 14)},
                       "read": {"filePath": path}, "bash": {"command": "true"}}[tool]
                part(mid, {"type": "tool", "tool": tool, "state": {
                    "input": inp, "metadata": {"exists": False},
                    "time": {"start": self.ms(at), "end": self.ms(at) + 2000}}})
                last = at
        self.oc_sessions.append((sid, None, cwd, "1.%d.0" % times[0].month, self.ms(times[0]), self.ms(last)))

    # ---- writing
    def flush(self):
        for rel, rows in self.files.items():
            p = self.path / rel
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_text("\n".join(rows) + "\n", encoding="utf-8")
        if self.history:
            rows = sorted(self.history, key=lambda o: o["timestamp"])
            (self.path / ".claude" / "history.jsonl").write_text(
                "".join(compact(o) + "\n" for o in rows), encoding="utf-8")
        if self.oc_sessions:
            db = self.path / ".local/share/opencode/opencode.db"
            db.parent.mkdir(parents=True, exist_ok=True)
            con = sqlite3.connect(db)
            con.executescript(
                "create table session(id text primary key, parent_id text, directory text, version text,"
                " time_created integer, time_updated integer);"
                "create table message(id text primary key, session_id text, data text);"
                "create table part(id text primary key, message_id text, data text);")
            con.executemany("insert into session values(?,?,?,?,?,?)", self.oc_sessions)
            con.executemany("insert into message values(?,?,?)", self.oc_messages)
            con.executemany("insert into part values(?,?,?)", self.oc_parts)
            con.commit()
            con.close()


# ---------------------------------------------------------------- schedule
def days_between(first, last):
    return [first + timedelta(days=i) for i in range((last - first).days + 1)]


def day_blocks(rng, day, minutes, evenings_only=False):
    """Split a day's presence minutes into sittings at least 45 minutes apart.
    Returns [(start, prompt span in minutes)]; presence adds 15 minutes to each span."""
    at = datetime.combine(day, datetime.min.time())
    night = rng.random() < 0.16 and day != LAST_DAY
    if evenings_only:
        return [(at.replace(hour=19) + timedelta(minutes=rng.randint(0, 90)), minutes - 15)]
    slots = [(9 * 60 + rng.randint(-30, 30), 210), (14 * 60 + rng.randint(-20, 30), 270),
             ((23 * 60 + 40 if night else 20 * 60) + rng.randint(-15, 40), 200)]
    count = 1 if minutes < 100 else (2 if minutes < 300 else 3)
    if night:
        chosen = slots[3 - count:]
    else:
        chosen = [slots[i] for i in sorted(rng.sample(range(2 if day == LAST_DAY else 3),
                                                       min(count, 2 if day == LAST_DAY else 3)))]
    share = minutes / len(chosen)
    return [(at + timedelta(minutes=start), min(cap, max(20, share)) - 15) for start, cap in chosen]


def prompt_times(rng, start, span):
    """Irregular prompts from `start` to exactly `start + span`."""
    end = start + timedelta(minutes=span)
    times, t = [start], start
    while True:
        t += timedelta(seconds=rng.uniform(4 * 60, 19 * 60))
        if t >= end - timedelta(minutes=4):
            break
        times.append(t)
    times.append(end)
    return times


def budget(rng, days, total_minutes, ramp=False):
    weights = []
    for i, d in enumerate(days):
        w = rng.uniform(0.35, 1.65) * (0.6 if d.weekday() >= 5 else 1.0)
        if ramp:
            w *= 0.45 + 1.1 * i / max(1, len(days) - 1)
        weights.append(w)
    total = sum(weights)
    return [total_minutes * w / total for w in weights]


def project_for(rng, day, projects):
    """Projects arrive one after another; recent ones get more of the work."""
    if len(projects) == 1:
        return projects[0]
    starts = ["2025-10-01", "2025-12-10", "2026-03-05", "2026-06-15", "2026-08-20"]
    live = [(p, 1 + i) for i, (p, s) in enumerate(zip(projects, starts)) if day.isoformat() >= s] or [(projects[0], 1)]
    return rng.choices([p for p, _ in live], [w for _, w in live])[0]


def busy_hour(home, seed, start, tools, per, projects):
    """One hour in which the user goes back and forth between len(tools) sessions, a few minutes in each at the most."""
    rng, n = random.Random(seed), len(tools)
    order = [i for _ in range(per) for i in rng.sample(range(n), n)]
    at, times = sorted(rng.sample(range(20, 3500, 7), len(order))), [[] for _ in tools]
    for i, s in zip(order, at):
        times[i].append(start + timedelta(seconds=s))
    for i, tool in enumerate(tools):
        getattr(home, tool + "_session")(projects[i % len(projects)], times[i], times[i][-1] + timedelta(minutes=4))


def build(home: Home, profile: str):
    """Write the sessions and return the list of projects that get Git repositories."""
    rng = home.rng
    if profile == "heavy":
        span = days_between(date(2025, 10, 1), LAST_DAY)
        days = sorted(rng.sample(span[:-1], 338)) + [LAST_DAY]
        peak = min(d for d in days if d >= date(2026, 11, 10))   # 1 main + 8 subagents for 34 minutes
        projects, repos = PROJECTS, PROJECTS
        for day, minutes in zip(days, budget(rng, days, 908 * 60, ramp=True)):
            if day == peak:
                start = datetime.combine(day, datetime.min.time()).replace(hour=14)
                project = project_for(rng, day, projects)
                times = prompt_times(rng, start, 100)
                home.claude_session(project, times, times[-1] + timedelta(minutes=6), {1: (8, 34)})
                home.work.setdefault(project[0], []).extend(times)
                continue
            if (day - span[0]).days % 6 == 0:   # some days are spent between sessions, more of them as the year goes on
                n = 2 + (day - span[0]).days // 110
                top = day.month == 10 and day.year == 2026 and day.day > 20   # the week with the fullest hour
                crew = (["claude"] * 5 + ["codex"] * 2 + ["opencode"]) if top else (["claude", "codex", "claude", "claude", "codex"])[:n]
                busy_hour(home, day.toordinal(), datetime.combine(day, datetime.min.time()).replace(hour=14, minute=10), crew, 5 if top else 4, projects)
            for start, length in day_blocks(rng, day, minutes):
                project = project_for(rng, day, projects)
                times = prompt_times(rng, start, length)
                end = times[-1] + timedelta(minutes=6)
                home.work.setdefault(project[0], []).extend(times)
                tools = [("claude", 66), ("codex", 20), ("opencode", 6), ("pi", 4)]
                if day >= date(2025, 11, 1):
                    tools.append(("gemini", 4))
                tool = rng.choices([t for t, _ in tools], [w for _, w in tools])[0]
                if tool == "claude":
                    subs = {}
                    if rng.random() < 0.22 and len(times) > 3:
                        subs[rng.randrange(len(times) - 2)] = (rng.randint(1, 3), rng.randint(3, 9))
                    home.claude_session(project, times, end, subs)
                    if rng.random() < 0.1 and len(times) > 4:   # a second tool alongside
                        home.codex_session(project_for(rng, day, projects), times_inside(rng, times), end)
                else:
                    getattr(home, tool + "_session")(project, times, end)
        return repos
    if profile == "light":
        first = date(2026, 11, 20)
        inner = rng.sample(days_between(first + timedelta(days=1), first + timedelta(days=19)), 7)
        days = sorted([first, first + timedelta(days=20)] + inner)
        project = PROJECTS[0]
        for day, minutes in zip(days, budget(rng, days, 12 * 60)):
            for start, length in day_blocks(rng, day, max(45, minutes), evenings_only=True):
                times = prompt_times(rng, start, length)
                home.claude_session(project, times, times[-1] + timedelta(minutes=5))
                home.work.setdefault(project[0], []).extend(times)
        busy_hour(home, 3, datetime.combine(days[-2], datetime.min.time()).replace(hour=14, minute=5), ["claude"] * 3, 4, PROJECTS[:3])
        return [project]
    if profile == "tiny":
        for day in (date(2026, 12, 14), LAST_DAY):
            start = datetime.combine(day, datetime.min.time()).replace(hour=15, minute=rng.randint(0, 40))
            times = prompt_times(rng, start, 45)
            home.codex_session(PROJECTS[1], times, times[-1] + timedelta(minutes=5))
        return []
    span = days_between(LAST_DAY - timedelta(days=34), LAST_DAY)
    days = sorted(rng.sample(span[1:-1], 26)) + [span[0], LAST_DAY]
    days.sort()
    for day, minutes in zip(days, budget(rng, days, 61 * 60)):
        for start, length in day_blocks(rng, day, minutes):
            project = rng.choice(PROJECTS[:3])
            times = prompt_times(rng, start, length)
            tool = "claude" if rng.random() < 0.7 else "opencode"
            getattr(home, tool + "_session")(project, times, times[-1] + timedelta(minutes=5))
    return []


def times_inside(rng, times):
    """A short irregular side session that stays within the main one."""
    i = rng.randrange(1, len(times) - 3)
    return [t + timedelta(seconds=rng.randint(40, 200)) for t in times[i:i + 3]]


# ---------------------------------------------------------------- git
def make_repo(home: Home, project, count, env):
    name, _lang, ext, manifest, manifest_text, tags = project
    rng = home.rng
    repo = home.path / "Documents" / name
    repo.mkdir(parents=True, exist_ok=True)

    def git(*args, stdin=None):
        subprocess.run(["git", "-C", str(repo), *args], input=stdin, env=env, check=True,
                       stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)

    git("init", "-q", "-b", "main")
    moments = sorted(home.work[name])
    picks = sorted(rng.sample(moments, min(count, len(moments))))
    stream = bytearray()

    def data(text):
        raw = text.encode()
        stream.extend(b"data %d\n" % len(raw) + raw + b"\n")

    contents = {manifest: manifest_text, "README.md": f"# {name}\n\nSample project.\n"}
    verbs = ["feat: add", "fix: correct", "refactor: tidy", "test: cover", "docs: describe", "chore: update"]
    tag_at = {len(picks) * (i + 1) // len(tags) - 1: t for i, t in enumerate(tags)} if tags else {}
    crafted = {}
    for path, title, shares in SKILLS.get(PROJECTS.index(project), []):
        for i, x in enumerate(shares):
            crafted.setdefault(int(x * (len(picks) - 1)), {})[path] = f"---\nname: {title}\n---\nVersion {i + 1}.\n"
    for n, when in enumerate(picks):
        changed = dict(contents) if n == 0 else {}
        changed.update(crafted.get(n, {}))
        for _ in range(rng.randint(1, 3)):
            folder = rng.choice(["src", "src", "tests"])
            path = f"{folder}/part{rng.randint(1, 30)}.{ext}"
            body = contents.get(path, "") + home.lines(ext, rng.randint(3, 25))
            contents[path] = changed[path] = "".join(body.splitlines(True)[-120:])
        msg = f"{rng.choice(verbs)} part {rng.randint(1, 30)}\n"
        roll = rng.random()
        if when.date() >= date(2025, 11, 25) and roll < 0.55:
            msg += "\nCo-Authored-By: Claude <noreply@anthropic.com>\n"
        elif roll < 0.68:
            msg += "\nCo-Authored-By: Codex <noreply@openai.com>\n"
        at = home.aware(when + timedelta(seconds=rng.randint(60, 230)))
        ident = f"{USER} <{EMAIL}> {int(at.timestamp())} {at.strftime('%z')}\n".encode()
        stream.extend(b"commit refs/heads/main\nmark :%d\n" % (n + 1))
        stream.extend(b"author " + ident + b"committer " + ident)
        data(msg)
        for path, text in changed.items():
            stream.extend(f"M 100644 inline {path}\n".encode())
            data(text)
        stream.extend(b"\n")
        if n in tag_at:
            stream.extend(f"reset refs/tags/{tag_at[n]}\nfrom :{n + 1}\n\n".encode())
    git("fast-import", "--quiet", stdin=bytes(stream))
    git("reset", "-q", "--hard", "main")
    return len(picks)


def generate(profile: str, out: Path, seed: int = 7, tzname: str | None = None):
    out = Path(os.path.abspath(out))
    if out.exists() and any(out.iterdir()):
        raise SystemExit(f"{out} is not empty; choose a new or empty folder")
    out.mkdir(parents=True, exist_ok=True)
    tz = None
    if tzname:
        from zoneinfo import ZoneInfo
        tz = ZoneInfo(tzname)
    home = Home(out, random.Random(f"{seed}:{profile}"), tz)
    (out / ".gitconfig").write_text(f"[user]\n\tname = {USER}\n\temail = {EMAIL}\n", encoding="utf-8")
    repos = build(home, profile)
    home.flush()
    if profile == "nogit":   # project folders without repositories
        for project in PROJECTS[:3]:
            (out / "Documents" / project[0]).mkdir(parents=True, exist_ok=True)
    env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
    env.update(HOME=str(out), GIT_CONFIG_NOSYSTEM="1", GIT_CONFIG_GLOBAL=str(out / ".gitconfig"))
    per_repo = {"heavy": 130, "light": 25}.get(profile, 0)
    commits = sum(make_repo(home, p, per_repo, env) for p in repos)
    return {"profile": profile, "out": str(out), "commits": commits,
            "bytes": sum(f.stat().st_size for f in out.rglob("*") if f.is_file())}


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--profile", required=True, choices=["heavy", "light", "tiny", "nogit"])
    ap.add_argument("--out", required=True)
    ap.add_argument("--seed", type=int, default=7)
    ap.add_argument("--tz", help="IANA zone for times of day; default: the machine's zone")
    a = ap.parse_args(argv)
    print(json.dumps(generate(a.profile, a.out, a.seed, a.tz)))


if __name__ == "__main__":
    sys.exit(main())
