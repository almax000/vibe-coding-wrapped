#!/usr/bin/env python3
"""Count interactive invocations of AI coding CLIs from shell history (zsh extended history, fish, bash w/ timestamps).

Default roots: ~/.zsh_history, $HISTFILE, ~/.bash_history, ~/.local/share/fish/fish_history
Privacy: only the matched command NAME and timestamp are emitted. Command lines, arguments, env-var prefixes and
unmatched commands are never stored or printed. Only zsh EXTENDED_HISTORY (": <epoch>:<dur>;cmd"), fish (`- cmd:` /
`when:`) and bash (`#<epoch>` lines) carry timestamps; entries without one are counted in meta only.
Emits: {"k":"act","src":"shellhist","ts","who":"human","what":"cli_invoke","tool":<cli>,"sub_cmd":<first arg if it is in a
small safe allowlist (e.g. exec/resume/run)>}
"""
import argparse, collections, datetime, json, os, re

from vcw.roots import atomic_open, unique

SRC = "shellhist"
CLIS = {
    "claude": "claude", "codex": "codex", "pi": "pi", "opencode": "opencode", "gemini": "gemini", "qwen": "qwen",
    "kimi": "kimi", "aider": "aider", "goose": "goose", "crush": "crush", "amp": "amp", "droid": "droid",
    "cursor-agent": "cursor-agent", "cursor": "cursor", "ollama": "ollama", "lms": "lmstudio", "hermes": "hermes",
    "hermes-agent": "hermes", "qodercli": "qoder", "qoder": "qoder", "zcode": "zcode", "trae": "trae", "trae-cn": "trae",
    "copilot": "copilot", "windsurf": "windsurf", "kiro": "kiro", "kiro-cli": "kiro", "iflow": "iflow", "auggie": "augment",
    "codebuddy": "codebuddy", "cline": "cline", "cn": "continue", "openhands": "openhands", "jules": "jules", "grok": "grok",
    "dsh": "deepseek-dsh", "llm": "llm", "agy": "antigravity", "antigravity": "antigravity",
    "workbuddy": "workbuddy", "coze": "coze", "plandex": "plandex", "cody": "cody", "tabby": "tabby",
}
SAFE_SUB = {"exec", "resume", "run", "chat", "serve", "login", "logout", "update", "upgrade", "mcp", "review", "doctor",
            "config", "install", "-p", "--print", "-c", "--continue", "-r", "--resume", "e", "acp", "web", "tui", "gateway"}
WRAP = {"sudo", "env", "command", "exec", "time", "nohup", "caffeinate", "noglob", "builtin"}
GH = {"copilot"}


def first_cmd(cmdline):
    """Return (cli, sub) for the first AI CLI found as the command word of any `&&`/`||`/`;`/`|` segment."""
    for seg in re.split(r"\|\||&&|;|\||\n", cmdline):
        cli, sub = seg_cmd(seg.strip().lstrip("({").strip())
        if cli:
            return cli, sub
    return None, None


def seg_cmd(seg):
    toks = seg.split()
    i = 0
    while i < len(toks) and (re.match(r"^[A-Za-z_][A-Za-z0-9_]*=", toks[i]) or toks[i] in WRAP or toks[i].startswith("-") and i > 0 and toks[i - 1] in WRAP):
        i += 1
    if i >= len(toks):
        return None, None
    name = os.path.basename(toks[i])
    sub = toks[i + 1] if i + 1 < len(toks) else None
    if name in ("npx", "pnpx", "bunx") or (name in ("pnpm", "npm") and sub in ("dlx", "exec")):
        j = i + 1 if name in ("npx", "pnpx", "bunx") else i + 2
        while j < len(toks) and toks[j].startswith("-"):
            j += 1
        if j < len(toks):
            pkg = toks[j].split("@")[0] if not toks[j].startswith("@") else toks[j].rsplit("@", 1)[0] if toks[j].count("@") > 1 else toks[j]
            base = pkg.split("/")[-1]
            for k in ("claude-code", "codex", "gemini-cli", "qwen-code", "opencode-ai", "pi-coding-agent", "aider-chat"):
                if base == k:
                    return {"claude-code": "claude", "codex": "codex", "gemini-cli": "gemini", "qwen-code": "qwen", "opencode-ai": "opencode",
                            "pi-coding-agent": "pi", "aider-chat": "aider"}[k], "npx"
        return None, None
    if name == "gh" and sub in GH:
        return "copilot", "gh"
    if name in CLIS:
        return CLIS[name], (sub if sub in SAFE_SUB else None)
    return None, None


def iso(v):
    return datetime.datetime.fromtimestamp(int(v), datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")


def read_entries(path):
    """Yield (epoch|None, cmdline). Handles zsh extended history with backslash-continued multi-line entries."""
    data = open(path, "rb").read().decode("utf-8", "replace")
    if path.endswith("fish_history"):
        cmd = None
        for line in data.split("\n"):
            if line.startswith("- cmd: "):
                if cmd is not None:
                    yield None, cmd
                cmd = line[7:]
            elif line.strip().startswith("when:") and cmd is not None:
                try:
                    yield int(line.split(":", 1)[1]), cmd
                except ValueError:
                    yield None, cmd
                cmd = None
        if cmd is not None:
            yield None, cmd
        return
    lines = data.split("\n")
    i = 0; pending_ts = None
    while i < len(lines):
        line = lines[i]
        m = re.match(r"^: (\d{9,11}):\d+;(.*)$", line)
        if m:
            ts, cmd = int(m.group(1)), m.group(2)
            while cmd.endswith("\\") and i + 1 < len(lines) and not re.match(r"^: \d{9,11}:\d+;", lines[i + 1]):
                i += 1; cmd = cmd[:-1] + "\n" + lines[i]
            yield ts, cmd
        elif re.match(r"^#\d{9,11}$", line):
            pending_ts = int(line[1:])
        elif line.strip():
            yield pending_ts, line
            pending_ts = None
        i += 1


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--root", action="append", default=[])
    a = ap.parse_args()
    names = (".zsh_history", ".bash_history", ".local/share/fish/fish_history")
    paths = [os.path.expanduser("~/" + n) for n in names] + [os.environ.get("HISTFILE") or ""]
    for r in map(os.path.expanduser, a.root):  # an extra root is a home copy, or one history file
        paths += [os.path.join(r, n) for n in names] + ([r] if os.path.basename(r).endswith("_history") else [])
    roots = unique(p for p in paths if p and os.path.isfile(p))
    os.makedirs(a.out, exist_ok=True)
    meta = collections.Counter(); per_month = collections.defaultdict(collections.Counter); seen = set(); first = last = None
    with atomic_open(os.path.join(a.out, SRC + ".events.jsonl.gz")) as out:
        for path in sorted(roots):
            for ts, cmd in read_entries(path):
                meta["entries"] += 1
                if ts:
                    meta["entries_with_ts"] += 1
                cli, sub = first_cmd(cmd)
                if not cli:
                    continue
                key = (ts, cli, hash(cmd))
                if ts and key in seen:  # same entry in two history files
                    meta["dup"] += 1; continue
                seen.add(key)
                if not ts:
                    meta["match_without_ts_" + cli] += 1
                    continue
                t = iso(ts)
                first = t if first is None or t < first else first
                last = t if last is None or t > last else last
                per_month[cli][t[:7]] += 1
                ev = {"k": "act", "src": SRC, "ts": t, "who": "human", "what": "cli_invoke", "tool": cli}
                if sub:
                    ev["sub_cmd"] = sub
                out.write(json.dumps(ev, separators=(",", ":")) + "\n")
                meta["ev_act"] += 1
    m2 = {"src": SRC, "roots": roots, "events": dict(meta), "coverage": {"first": first, "last": last},
          "invocations_per_cli_per_month": {k: dict(sorted(v.items())) for k, v in sorted(per_month.items())},
          "semantics": {"what": "interactive shell invocations only; agent-run commands normally do not reach shell history",
                        "privacy": "command names + timestamps only", "extension_fields": ["sub_cmd"]}}
    with open(os.path.join(a.out, SRC + ".meta.json"), "w") as fh:
        json.dump(m2, fh, indent=1)
    print(json.dumps({"events": dict(meta), "coverage": m2["coverage"]}))


if __name__ == "__main__":
    main()
