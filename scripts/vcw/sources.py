"""Every place a run may read, by tool. `run.py --discover` prints this list, and the test suite checks
that the collectors open nothing outside it. Listing looks at names and sizes only, never at contents."""
from __future__ import annotations

import glob
import os

from .collectors.collect_git import default_roots

NAMES = {"claude-code": "Claude Code", "codex": "Codex", "pi": "Pi", "opencode": "OpenCode", "gemini": "Gemini CLI",
         "hermes": "Hermes", "zcode": "ZCode", "qoder": "Qoder", "shellhist": "shell history", "git": "Git"}
COLLECTORS = {k: "collect_" + k.replace("-", "_") for k in NAMES}
# Variables that move a tool's folder away from its default place.
OVERRIDES = ("XDG_CONFIG_HOME", "GIT_CONFIG_GLOBAL", "CLAUDE_CONFIG_DIR", "CODEX_HOME", "PI_CODING_AGENT_DIR", "XDG_DATA_HOME",
             "HERMES_HOME", "GEMINI_CLI_HOME", "HISTFILE", "APPDATA")
# Dropped as well when --home is used: they lead back to the real user.
IDENTITY = OVERRIDES + ("LOCALAPPDATA", "XDG_CACHE_HOME", "XDG_STATE_HOME", "XDG_RUNTIME_DIR", "HOMEPATH",
                        "HOMEDRIVE", "GH_CONFIG_DIR", "EMAIL", "OLDPWD", "PWD", "PYTHONHOME", "PYTHONSTARTUP")


def locations(home, env, extra=(), scan_roots=()):
    """[(tool, what, path or glob)] in the order the collectors use them."""
    def h(*p):
        return os.path.join(home, *p)
    out = []
    claude = [env.get("CLAUDE_CONFIG_DIR"), h(".claude"), h(".config", "claude")]
    out += [("claude-code", "transcripts, prompt history and usage totals", p) for p in claude if p]
    desktop = [h("Library", "Application Support", "Claude"), h(".config", "Claude")]
    if env.get("APPDATA"):
        desktop.append(os.path.join(env["APPDATA"], "Claude"))
    out += [("claude-code", "Claude Desktop sessions", p) for p in desktop]
    codex = env.get("CODEX_HOME") or h(".codex")
    out += [("codex", "sessions", os.path.join(codex, "sessions")),
            ("codex", "archived sessions", os.path.join(codex, "archived_sessions")),
            ("codex", "thread database", os.path.join(codex, "state_*.sqlite")),
            ("codex", "activity database", os.path.join(codex, "thread_history_*.sqlite")),
            ("codex", "prompt history", os.path.join(codex, "history.jsonl"))]
    out.append(("pi", "sessions", os.path.join(env.get("PI_CODING_AGENT_DIR") or h(".pi", "agent"), "sessions")))
    data = os.path.join(env.get("XDG_DATA_HOME") or h(".local", "share"), "opencode")
    out += [("opencode", "session database", os.path.join(data, "opencode*.db")),
            ("opencode", "older session files", os.path.join(data, "storage"))]
    out.append(("gemini", "chats and prompt logs", os.path.join(env.get("GEMINI_CLI_HOME") or home, ".gemini", "tmp")))
    out.append(("hermes", "session database", os.path.join(env.get("HERMES_HOME") or h(".hermes"), "state.db")))
    out += [("zcode", "session database", h(".zcode", "cli", "db", "db.sqlite")),
            ("zcode", "request log", h(".zcode", "cli", "rollout"))]
    out += [("qoder", "qoder-cli statistics", h(".qoder-cli")), ("qoder", "Qoder statistics", h(".qoder"))]
    hist = [h(".zsh_history"), h(".bash_history"), h(".local", "share", "fish", "fish_history"), env.get("HISTFILE")]
    out += [("shellhist", "agent start times (command names only)", p) for p in hist if p]
    out += [("git", "extra folder searched for repositories", p) for p in scan_roots]
    out += [("git", "searched for repositories", p) for p in default_roots(home)]
    out.append(("git", "your Git name and e-mail", env.get("GIT_CONFIG_GLOBAL") or h(".gitconfig")))
    out.append(("git", "your Git name and e-mail", os.path.join(env.get("XDG_CONFIG_HOME") or h(".config"), "git", "config")))
    out += [("any", "extra folder, searched by every selected tool", p) for p in extra]
    return out


def measure(pattern, limit=20000):
    """(exists, files, bytes, truncated) without opening a file."""
    hits = glob.glob(pattern) if glob.has_magic(pattern) else [pattern] if os.path.exists(pattern) else []
    files = size = 0
    for hit in hits:
        for dp, dns, fns in os.walk(hit) if os.path.isdir(hit) else [(os.path.dirname(hit), [], [os.path.basename(hit)])]:
            dns[:] = [d for d in dns if d != "node_modules"]
            for f in fns:
                if files >= limit:
                    return True, files, size, True
                try:
                    size += os.lstat(os.path.join(dp, f)).st_size
                    files += 1
                except OSError:
                    pass
    return bool(hits), files, size, False


def discover(home, env, sources, extra=(), scan_roots=()):
    rows, seen = [], set()
    for tool, what, path in locations(home, env, extra, scan_roots):
        if (tool not in sources and tool != "any") or (tool, path) in seen:
            continue
        seen.add((tool, path))
        row = {"tool": tool, "what": what, "path": path}
        if tool in ("git", "any"):  # whole home folders: say so, do not walk them just to count
            row["exists"] = os.path.exists(path)
        else:
            row["exists"], row["files"], row["bytes"], cut = measure(path)
            if cut:
                row["at_least"] = True
        rows.append(row)
    return {"home": home, "overrides": {k: env[k] for k in OVERRIDES if env.get(k)}, "locations": rows}
