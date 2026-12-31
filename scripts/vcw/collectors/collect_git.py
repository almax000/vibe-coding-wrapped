#!/usr/bin/env python3
"""collect_git.py - Vibe Coding Wrapped: git / code / project-lifecycle collector.

Stdlib only.  Read-only against every repository it touches (GIT_OPTIONAL_LOCKS=0,
never status/fetch/gc/fsck --lost-found).  Never stores or prints diff content,
commit subjects or bodies, or raw file paths: subjects are reduced in-process to
their length + conventional-commit type; paths to sha1[:12] + extension + class;
identities to sha256(email)[:12] + a class (self / agent:<name> / bot / other).

Usage:
  python3 collect_git.py --out DIR [--scan-root PATH ...] [--repo PATH ...]
                         [--numeric-only PATH ...] [--prune-name GLOB ...]
                         [--author-email REGEX ...] [--author-name REGEX ...]
                         [--since WHEN] [--until WHEN] [--no-gh] [--year 2026]

--since/--until take a date (compared with each commit's own local date, inclusive) or an
ISO timestamp.  They bound every tier, the project list and the pull-request counts.
Unless --no-gh is given, an installed and signed-in `gh` CLI is asked for the user's own
repository list, for the repositories that clones here point to, and for pull-request totals.
Counts and booleans are kept, and the addresses of the user's own repositories.

Outputs (in --out):
  git.commits.jsonl.gz   one line per unique commit sha (see FIELDS below)
  git.repos.json         one record per physical repository (checkout/bare/bundle/orphan)
  git.projects.json      one record per logical project (clones/worktrees/backups merged)
  git.summary.json       headline aggregates, three variants (conservative/medium/aggressive)
  git.meta.json          coverage, counts, anomalies, dedup statistics, identity detection
  git.tarballs.json      tarball inventory (listing only, never extracted)
  git.left_out.json      with --leave-out: the names, folders and remotes of what was left out, for the logs of the agents
"""
import argparse
import base64
import collections
import concurrent.futures
import datetime as dt
import fnmatch
import getpass
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import urllib.parse

from vcw.roots import atomic_open, ext_of, unique

VERSION = "1.1.0"
EMPTY_TREE = "4b825dc642cb6eb9a060e54bf8d69288fbee4904"

GIT_ENV = dict(os.environ)
GIT_ENV.update({
    "GIT_OPTIONAL_LOCKS": "0", "GIT_TERMINAL_PROMPT": "0", "GIT_NO_LAZY_FETCH": "1", "GIT_ALLOW_PROTOCOL": "file",   # nothing is ever fetched over the network, not even by a clone that has only half of its files
    "GIT_PAGER": "cat", "PAGER": "cat", "LC_ALL": "C", "GIT_ADVICE": "0",
})
GIT_BASE = ["git", "-c", "core.quotePath=false", "-c", "log.showSignature=false",
            "-c", "diff.renameLimit=3000"]

DEFAULT_PRUNE = [
    "Library", "node_modules", ".Trash", ".Trashes", "Caches", ".cache", ".npm", ".pnpm-store",
    ".yarn", ".venv", "venv", "__pycache__", ".gradle", ".m2", ".cargo", ".rustup", "Pods",
    "DerivedData", ".next", ".nuxt", "dist", "build", "target", "site-packages", ".docker",
    ".colima", ".orbstack", "OrbStack", ".Spotlight-V100", ".fseventsd", ".DocumentRevisions-V100",
    ".TemporaryItems", "Applications", "Pictures", ".npm-global", ".bun", ".deno", ".local",
    ".vscode", ".cursor", ".gem", ".pyenv", ".conda", "miniconda3", "anaconda3", ".android",
    ".gradle", ".dartServer", ".pub-cache", ".swiftpm", "go", ".expo", ".nvm-cache",
]
TOOL_REF_PREFIXES = ["refs/codex/", "refs/stash", "refs/notes/", "refs/original/", "refs/prefetch/",
                     "refs/jj/", "refs/git-butler/", "refs/gitbutler/", "refs/claude/snapshots/",
                     "refs/aider/", "refs/cursor/", "refs/bundle-head"]
TAR_EXT = (".tar", ".tar.gz", ".tgz", ".tar.xz", ".txz", ".tar.bz2", ".tbz2", ".tar.zst")

# --------------------------------------------------------------------------- identities
AGENT_PATTERNS = [
    ("claude", re.compile(r"\bclaude\b|anthropic\.com|claude[-_ ]?code", re.I)),
    ("codex", re.compile(r"\bcodex\b|openai\.com|chatgpt|\bgpt-?\d", re.I)),
    ("cursor", re.compile(r"cursoragent|cursor\.(com|sh)|\bcursor\b", re.I)),
    ("copilot", re.compile(r"copilot", re.I)),
    ("pi", re.compile(r"^pi$|\bpi[-_ ]?(coding[-_ ]?)?agent\b|pi\.dev", re.I)),
    ("aider", re.compile(r"\baider\b", re.I)),
    ("devin", re.compile(r"\bdevin\b", re.I)),
    ("jules", re.compile(r"\bjules\b|google-labs-jules", re.I)),
    ("gemini", re.compile(r"\bgemini\b", re.I)),
    ("windsurf", re.compile(r"windsurf|codeium|\bcascade\b", re.I)),
    ("amp", re.compile(r"\bampcode\b|\bamp\b", re.I)),
    ("opencode", re.compile(r"opencode", re.I)),
    ("kimi", re.compile(r"\bkimi\b|moonshot", re.I)),
    ("other-llm", re.compile(r"\bdeepseek\b|\bqwen\b|\bglm-?\d|zhipu|\bgrok\b|\bmistral\b|\bllama\b", re.I)),
]
BOT_RE = re.compile(r"\[bot\]|dependabot|renovate|github-actions|actions@github\.com|semantic-release|greenkeeper", re.I)
GITHUB_WEB_RE = re.compile(r"^noreply@github\.com$|^web-flow", re.I)
AGENT_TRAILER_KEYS = {"co-authored-by", "implemented-by", "agent-author", "agent", "executor", "executed-by",
                      "generated-by", "assisted-by", "ai-assisted-by", "ai-agent", "made-with", "written-by",
                      "claude-session", "codex-session", "session"}
TRAILER_KEY_RE = re.compile(r"^[A-Za-z][A-Za-z0-9-]{1,40}$")
MODEL_RE = re.compile(r"((?:claude|opus|sonnet|haiku|fable|gpt|o\d|codex|gemini|deepseek|kimi|qwen|glm)"
                      r"[\w .\-]{0,24}?\d+(?:[.\-]\d+)*)", re.I)


# Is this commit identity an agent, or a person who happens to be called Claude or Devin? Only an address on
# an agent's own domain, or a name made of nothing but agent words, is an agent.
AGENT_MAIL_RE = re.compile(r"@(.*\.)?(anthropic\.com|openai\.com|cursor\.(com|sh)|aider\.chat|devin\.ai|cognition\.ai|"
                           r"codeium\.com|windsurf\.com|ampcode\.com|opencode\.ai|pi\.dev)$|cursoragent|devin-ai|"
                           r"google-labs-jules|copilot.*@users\.noreply\.github\.com$", re.I)
AGENT_NAME_RE = re.compile(
    r"^(openai|anthropic|google|github|microsoft)?\s*(claude|codex|chatgpt|gpt|cursor|copilot|pi|aider|devin|jules|gemini|"
    r"windsurf|cascade|ampcode|amp|opencode|kimi|deepseek|qwen|glm|grok|mistral|llama)"
    r"([\s\-_.()\[\]/:]|code|agent|ai|bot|cli|swe|coding|coder|assistant|integration|opus|sonnet|haiku|fable|mythos|max|pro|"
    r"flash|mini|codex|gpt|claude|gemini|deepseek|reasoner|chat|context|via|with|sol|terra|luna|astra|v?\d+k?m?)*$", re.I)


def agent_identity(name, email):
    if email and AGENT_MAIL_RE.search(email):
        return agent_of(name) or agent_of(email) or "other-llm"
    return (agent_of(name) or "other-llm") if name and AGENT_NAME_RE.match(name.strip()) else None


def agent_of(text):
    if not text:
        return None
    for name, rx in AGENT_PATTERNS:
        if rx.search(text):
            return name
    return None


def h(s, n=12):
    return hashlib.sha256((s or "").encode("utf-8", "replace")).hexdigest()[:n]


def ph(path):
    return hashlib.sha1(path.encode("utf-8", "replace")).hexdigest()[:12]


# --------------------------------------------------------------------------- skills and custom commands
SKILL_RE = re.compile(r"(?:^|/)([^/]+)/skill\.md$", re.I)
COMMAND_RE = re.compile(r"(?:^|/)\.(?:claude|codex|cursor|gemini|opencode)/(?:commands?|prompts)/(.+)\.(?:md|toml)$", re.I)
NOT_OWN_DIRS = {"node_modules", "vendor", "third_party", "fixtures", "test", "tests", "__tests__", "template", "templates", "marketplaces", "cache"}
INSTALLED_RE = re.compile(r"(?:^|/)\.?skills?-lock\.json$", re.I)  # an installer brought the skills of this commit


def skills_in(files):
    """[{"id", "new", "also", "name"}] for the skills and custom commands a commit touches. files: (path, new) pairs.
    id and also are fingerprints of the names one can be called by, made as in collect_claude_code.skill_key. The name is for asking the
    user, and stays in the private folder until they say it may be shown."""
    found, installed = {}, any(INSTALLED_RE.search(p) for p, _ in files)
    for path, new in files:
        parts = path.split("/")
        m, c = SKILL_RE.search(path), COMMAND_RE.search(path)
        if not (m or c) or NOT_OWN_DIRS & {x.lower() for x in parts[:-1]}:
            continue
        if m:
            name = m.group(1)
            above = parts[:-2]                       # kit/skills/name/SKILL.md is called kit:name
            more = [above[-2]] if len(above) > 1 and above[-1].lower() == "skills" and not above[-2].startswith(".") else []
        else:
            *more, name = c.group(1).split("/")      # commands/ops/ship.md is called ops:ship, or ship
        s = found.setdefault(name.lower(), {"id": ph("skill:" + name.lower()), "new": 1, "also": set(), "name": name})
        s["new"] &= bool(new) and not installed      # edited in one place and copied to another: that is an edit
        if more:
            s["also"].add(ph("skill:" + ":".join(more + [name]).lower()))
    return [{"id": s["id"], "new": int(s["new"]), "name": s["name"], **({"also": sorted(s["also"])} if s["also"] else {})}
            for s in found.values()] or None


# --------------------------------------------------------------------------- file classes
LANG = {
    "py": "Python", "pyi": "Python", "ipynb": "Jupyter", "js": "JavaScript", "mjs": "JavaScript",
    "cjs": "JavaScript", "jsx": "JavaScript", "ts": "TypeScript", "mts": "TypeScript", "cts": "TypeScript",
    "tsx": "TypeScript", "vue": "Vue", "svelte": "Svelte", "astro": "Astro", "swift": "Swift",
    "kt": "Kotlin", "kts": "Kotlin", "java": "Java", "go": "Go", "rs": "Rust", "rb": "Ruby", "php": "PHP",
    "c": "C", "h": "C/C++", "cpp": "C++", "cc": "C++", "cxx": "C++", "hpp": "C++", "hh": "C++",
    "m": "Objective-C", "mm": "Objective-C", "cs": "C#", "fs": "F#", "dart": "Dart", "lua": "Lua",
    "sh": "Shell", "bash": "Shell", "zsh": "Shell", "fish": "Shell", "ps1": "PowerShell", "sql": "SQL",
    "html": "HTML", "htm": "HTML", "css": "CSS", "scss": "SCSS", "sass": "SCSS", "less": "Less",
    "r": "R", "jl": "Julia", "scala": "Scala", "ex": "Elixir", "exs": "Elixir", "erl": "Erlang",
    "hs": "Haskell", "clj": "Clojure", "zig": "Zig", "nim": "Nim", "gd": "GDScript", "glsl": "Shader",
    "wgsl": "Shader", "hlsl": "Shader", "metal": "Shader", "shader": "Shader", "sol": "Solidity",
    "proto": "Protobuf", "graphql": "GraphQL", "gql": "GraphQL", "tf": "HCL", "hcl": "HCL", "nix": "Nix",
    "vim": "Vim script", "el": "Emacs Lisp", "groovy": "Groovy", "gradle": "Groovy", "cmake": "CMake",
    "md": "Markdown", "mdx": "MDX", "rst": "reStructuredText", "tex": "TeX", "txt": "Text",
    "json": "JSON", "jsonc": "JSON", "json5": "JSON", "yaml": "YAML", "yml": "YAML", "toml": "TOML",
    "xml": "XML", "plist": "XML", "ini": "INI", "cfg": "INI", "conf": "Config", "env": "Config",
    "applescript": "AppleScript", "bat": "Batch", "wxml": "WXML", "wxss": "WXSS", "pug": "Pug",
    "hbs": "Handlebars", "ejs": "EJS", "njk": "Nunjucks", "liquid": "Liquid", "abc": "ABC notation",
    "ly": "LilyPond", "musicxml": "MusicXML", "storyboard": "XML", "xib": "XML", "pbxproj": "Xcode project",
}
CODE_LANGS = {v for k, v in LANG.items() if k not in (
    "md", "mdx", "rst", "tex", "txt", "json", "jsonc", "json5", "yaml", "yml", "toml", "xml", "plist",
    "ini", "cfg", "conf", "env", "storyboard", "xib", "pbxproj")}
SPECIAL_NAMES = {"dockerfile": "Dockerfile", "makefile": "Makefile", "gemfile": "Ruby", "rakefile": "Ruby",
                 "podfile": "Ruby", "fastfile": "Ruby", "procfile": "Config", "justfile": "Just",
                 "caddyfile": "Config", "brewfile": "Ruby", "vagrantfile": "Ruby"}
GEN_DIRS = {"node_modules", "vendor", "vendors", "third_party", "thirdparty", "third-party", "dist", "build",
            "out", ".next", ".nuxt", ".output", ".svelte-kit", "target", "coverage", "__pycache__", ".venv",
            "venv", "pods", "deriveddata", "bower_components", ".gradle", ".dart_tool", "generated",
            "__generated__", ".turbo", ".vercel", ".expo", "storybook-static", ".cache", "site-packages",
            "__snapshots__", "snapshots", ".yarn", ".pnpm-store", "unpackage", "miniprogram_npm", ".parcel-cache",
            "release", "releases", "artifacts", ".wrangler", "htmlcov", ".pytest_cache", ".mypy_cache"}
LOCKFILES = {"package-lock.json", "yarn.lock", "pnpm-lock.yaml", "bun.lockb", "bun.lock", "cargo.lock",
             "poetry.lock", "pipfile.lock", "uv.lock", "gemfile.lock", "composer.lock", "go.sum", "podfile.lock",
             "package.resolved", "flake.lock", "pubspec.lock", "mix.lock", "packages.lock.json",
             "gradle.lockfile", "npm-shrinkwrap.json", "deno.lock", "pdm.lock", "conda-lock.yml"}
ASSET_EXT = {"png", "jpg", "jpeg", "gif", "webp", "ico", "icns", "svg", "bmp", "tiff", "tif", "heic", "avif",
             "psd", "ai", "sketch", "fig", "mp3", "wav", "ogg", "flac", "m4a", "aac", "mid", "midi", "mp4", "mov",
             "webm", "avi", "mkv", "ttf", "otf", "woff", "woff2", "eot", "pdf", "zip", "gz", "tgz", "tar", "7z",
             "rar", "dmg", "pkg", "exe", "dll", "so", "dylib", "a", "o", "bin", "wasm", "jar", "class", "onnx",
             "pt", "pth", "ckpt", "safetensors", "pkl", "npy", "npz", "h5", "parquet", "sqlite", "sqlite3", "db",
             "xlsx", "xls", "docx", "doc", "pptx", "ppt", "key", "numbers", "pages", "glb", "gltf", "fbx", "obj",
             "blend", "usdz", "aar", "ipa", "apk", "map", "lockb", "car", "mobileprovision", "p12", "der",
             "stl", "step", "stp", "3mf", "gcode", "ply", "dae", "skp", "dwg", "dxf", "iges", "igs"}
DATA_EXT = {"csv", "tsv", "jsonl", "ndjson", "log", "dat", "geojson"}
DOC_EXT = {"md", "mdx", "rst", "txt", "adoc", "asciidoc", "org", "tex", "rtf"}
CONFIG_EXT = {"json", "jsonc", "json5", "yaml", "yml", "toml", "ini", "cfg", "conf", "env", "plist",
              "properties", "xcconfig", "entitlements", "editorconfig", "pbxproj", "xcscheme", "lock",
              "gitignore", "gitattributes", "npmrc", "nvmrc", "dockerignore", "prettierrc", "eslintrc",
              "babelrc", "browserslistrc", "xcworkspacedata"}
TEST_DIRS = {"test", "tests", "__tests__", "spec", "specs", "e2e", "testing", "cypress", "playwright",
             "fixtures", "__mocks__", "uitests", "unittests", "integration_tests", "testdata"}
TEST_FILE_RE = re.compile(r"(^test_.*\.py$|_test\.(py|go|rb|exs?|dart)$|\.(test|spec)\.[a-z0-9]+$|"
                          r"tests?\.(swift|kt|java|cs)$|_spec\.rb$)", re.I)
CONFIG_FILE_RE = re.compile(r"(^\.|config\.[mc]?[jt]s$|\.config\.[a-z]+$|^tsconfig.*\.json$|^package\.json$|"
                            r"^pyproject\.toml$|^setup\.(py|cfg)$|^cargo\.toml$|^go\.mod$|^podfile$|^gemfile$|"
                            r"^procfile$|^dockerfile|^docker-compose|^compose\.ya?ml$|^makefile$|^justfile$|"
                            r"^requirements.*\.txt$|^manifest\.json$|^app\.json$|^eas\.json$|^vercel\.json$|"
                            r"^wrangler\.(toml|jsonc?)$|^fly\.toml$|^netlify\.toml$)", re.I)
GENERATED_FILE_RE = re.compile(r"(\.min\.(js|css|mjs)$|\.bundle\.js$|\.chunk\.js$|\.snap$|\.pb\.go$|_pb2\.py$|"
                               r"\.g\.dart$|\.freezed\.dart$|\.generated\.|\.gen\.[a-z]+$|-lock\.json$)", re.I)
CLASSES = ("source", "test", "docs", "config", "data", "generated", "other")
CONFIGISH_JSON_RE = re.compile(r"(config|settings|rc$|^\.|manifest|package|composer|lint|prettier|babel|renovate|"
                               r"vercel|wrangler|^app\.json|^eas\.json|firebase|turbo|lerna|^nx\.json|^project\.json|"
                               r"deno|biome|launch|tasks|extensions|devcontainer|schema|pom\.xml|androidmanifest)", re.I)
# a commit is "bulk" (import/vendoring/mass reformat) when its non-generated diff is huge
BULK_ADDED, BULK_CHURN, BULK_CREATED = 20000, 40000, 500


def file_ext(path):
    base = path.rsplit("/", 1)[-1]
    low = base.lower()
    if low in SPECIAL_NAMES:
        return low
    if low.startswith(".") and low.count(".") == 1:
        return low[1:]
    if "." in low:
        return low.rsplit(".", 1)[-1][:12]
    return ""


def kept_ext(path):
    """What is written down of it."""
    low = path.rsplit("/", 1)[-1].lower()
    return low if low in SPECIAL_NAMES else ext_of(path)


def classify(path, added, deleted):
    """Return (class, language). class in CLASSES; 'generated' = generated-or-vendored/binary/data/asset."""
    low = path.lower()
    parts = low.split("/")
    base = parts[-1]
    ext = file_ext(path)
    lang = SPECIAL_NAMES.get(base) or LANG.get(ext, "")
    if added is None:  # binary numstat
        return "generated", lang or "binary"
    if base in LOCKFILES or GENERATED_FILE_RE.search(base) or ext in ASSET_EXT:
        return "generated", lang
    if any(p in GEN_DIRS for p in parts[:-1]):
        return "generated", lang
    churn = (added or 0) + (deleted or 0)
    if ext in DATA_EXT or (churn > 5000 and ext in ("json", "txt", "xml", "yaml", "yml", "csv", "html", "htm", "svg",
                                                    "ipynb", "sql", "lock", "plist", "pbxproj")) or \
            (churn > 10000 and ext in ("js", "mjs", "cjs", "css", "ts")):
        return "generated", lang   # single-file mega-diffs: data dumps, reports, bundles
    if TEST_FILE_RE.search(base) or any(p in TEST_DIRS for p in parts[:-1]):
        return "test", lang
    if ext in ("json", "jsonc", "json5", "xml") and parts[0] not in (".github", ".vscode", ".devcontainer") and \
            not CONFIGISH_JSON_RE.search(base.rsplit(".", 1)[0]) and not CONFIGISH_JSON_RE.search(base):
        return "data", lang   # app data / i18n / content / fixtures-outside-test-dirs
    if ext in DOC_EXT or base.startswith(("readme", "changelog", "license", "contributing", "agents.md",
                                          "claude.md", "handoff")) or (parts[0] in ("docs", "doc") and ext not in LANG):
        return "docs", lang
    if CONFIG_FILE_RE.search(base) or ext in CONFIG_EXT or ext == "xml" or \
            parts[0] in (".github", ".circleci", ".husky", ".vscode"):
        return "config", lang
    if lang in CODE_LANGS:
        return "source", lang
    return "other", lang


# --------------------------------------------------------------------------- git helpers
class GitError(Exception):
    pass


def git(gitdir, args, check=True, text=True, stdin=None, timeout=1800):
    cmd = GIT_BASE + ["--git-dir=" + gitdir] + args if gitdir else GIT_BASE + args
    try:
        p = subprocess.run(cmd, input=stdin, capture_output=True, env=GIT_ENV, timeout=timeout,
                           text=False, cwd=gitdir if gitdir and os.path.isdir(gitdir) else None)
    except subprocess.TimeoutExpired:
        raise GitError("timeout: git " + " ".join(args[:3]))
    out = p.stdout.decode("utf-8", "replace") if text else p.stdout
    if check and p.returncode != 0:
        raise GitError("git %s rc=%d %s" % (" ".join(args[:2]), p.returncode,
                                            p.stderr.decode("utf-8", "replace")[:200].replace("\n", " ")))
    return out


def normalize_remote(url):
    """-> 'host/owner/name' without credentials or .git suffix; None if not parseable."""
    if not url:
        return None
    u = re.split(r"[?#]", url.strip())[0]   # a token may stand behind the address
    u = re.sub(r"^[a-z+]+://", "", u, flags=re.I)
    u = re.sub(r"^[^/]*@", "", u)  # strip user[:password]@, and the user may be an e-mail address
    u = u.replace(":", "/", 1) if re.match(r"^[^/]+:[^/]", u) and not re.match(r"^[^/]+:\d+/", u) else u
    u = re.sub(r":\d+/", "/", u)
    u = re.sub(r"\.git/?$", "", u).rstrip("/")
    if os.path.isabs(url) or url.startswith("file:") or url.startswith("."):
        return "local:" + h(url, 10)
    return u.lower()


def is_bare_repo(path, names):
    # a real bare repo always has a config file; empty tool scratch dirs (HEAD/objects/refs only) are skipped
    return "HEAD" in names and "objects" in names and "refs" in names and "config" in names and \
        os.path.isfile(os.path.join(path, "HEAD"))


def resolve_dotgit(worktree):
    """Return (common_dir, worktree_gitdir, kind) for a .git dir/file; kind in checkout/worktree/orphan."""
    dg = os.path.join(worktree, ".git")
    if os.path.isdir(dg):
        return os.path.realpath(dg), os.path.realpath(dg), "checkout"
    try:
        with open(dg, "r", encoding="utf-8", errors="replace") as f:
            line = f.readline().strip()
    except OSError:
        return None, None, "orphan"
    if not line.startswith("gitdir:"):
        return None, None, "orphan"
    gd = line.split(":", 1)[1].strip()
    if not os.path.isabs(gd):
        gd = os.path.normpath(os.path.join(worktree, gd))
    if not os.path.isdir(gd):
        return None, gd, "orphan"
    common = gd
    cf = os.path.join(gd, "commondir")
    if os.path.isfile(cf):
        with open(cf) as f:
            c = f.read().strip()
        common = os.path.normpath(os.path.join(gd, c)) if not os.path.isabs(c) else c
    if not os.path.isdir(common):
        return None, gd, "orphan"
    return os.path.realpath(common), os.path.realpath(gd), ("worktree" if common != gd else "checkout")


def is_this_skill(folder):
    return all(os.path.isfile(os.path.join(folder, *f.split("/"))) for f in ("SKILL.md", "scripts/vcw/run.py"))


# --------------------------------------------------------------------------- discovery
def discover(roots, max_depth, prune_globs, prune_paths, explicit_repos, anomalies):
    only = [os.path.realpath(p) for p in os.environ.get("VCW_ONLY", "").split(os.pathsep) if p]

    def allowed(gitdir):
        """With run.py --home, git itself must stay inside too: no worktree pointer or alternate store may lead out."""
        if not only:
            return True
        paths = [gitdir]
        try:
            with open(os.path.join(gitdir, "objects", "info", "alternates")) as f:
                paths += [os.path.join(gitdir, "objects", ln.strip()) for ln in f if ln.strip()]
        except OSError:
            pass
        return all(any(os.path.realpath(p) == o or os.path.realpath(p).startswith(o + os.sep) for o in only) for p in paths)

    repos = {}      # common_dir -> {"paths": set(worktree paths), "kind":..., "origin": root}
    orphans = []    # worktrees whose gitdir no longer exists
    bundles, tarballs = [], []
    prune_paths = [os.path.realpath(p) for p in prune_paths]
    seen_dirs = set()

    def pruned(name, full):
        if name.startswith("._"):
            return True
        low = name.lower()
        if any(fnmatch.fnmatchcase(low, g.lower()) for g in prune_globs):
            return True
        rp = os.path.realpath(full)
        return any(rp == p or rp.startswith(p + os.sep) for p in prune_paths)

    def add_repo(path, origin, explicit=False):
        if os.path.isdir(os.path.join(path, ".git")) or os.path.isfile(os.path.join(path, ".git")):
            common, wgd, kind = resolve_dotgit(path)
            if kind == "orphan" or not common:
                main_name = None
                if wgd and "/.git/worktrees/" in wgd:
                    main_name = os.path.basename(wgd.split("/.git/worktrees/")[0])
                orphans.append({"path": path, "origin": origin, "gitdir_hash": h(wgd or "", 10),
                                "main_repo_name": main_name})
                return
            if not allowed(common):
                anomalies["repos_outside_home_skipped"] = anomalies.get("repos_outside_home_skipped", 0) + 1
                return
            r = repos.setdefault(common, {"paths": set(), "kind": "checkout", "origin": origin,
                                          "explicit": explicit})
            r["paths"].add(path)
            r["explicit"] = r["explicit"] or explicit
        else:
            common = os.path.realpath(path)
            if not allowed(common):
                return
            r = repos.setdefault(common, {"paths": set(), "kind": "bare", "origin": origin,
                                          "explicit": explicit})

    for p in explicit_repos:
        add_repo(os.path.abspath(os.path.expanduser(p)), "explicit", explicit=True)

    for root in roots:
        root = os.path.abspath(os.path.expanduser(root))
        if not os.path.isdir(root):
            continue
        stack = [(root, 0)]
        while stack:
            d, depth = stack.pop()
            rd = os.path.realpath(d)
            if rd in seen_dirs:
                continue
            seen_dirs.add(rd)
            try:
                entries = list(os.scandir(d))
            except OSError as e:
                anomalies["scandir_errors"] = anomalies.get("scandir_errors", 0) + 1
                continue
            names = {e.name for e in entries}
            if ".git" in names and d != os.path.expanduser("~"):
                add_repo(d, root)
                continue  # do not walk working trees; linked worktrees enumerated via git
            if is_bare_repo(d, names):
                add_repo(d, root)
                continue
            for e in entries:
                if e.name.startswith("._"):
                    continue
                try:
                    if e.is_file(follow_symlinks=False):
                        low = e.name.lower()
                        if low.endswith(".bundle"):
                            bundles.append({"path": e.path, "origin": root, "size": e.stat().st_size})
                        elif low.endswith(TAR_EXT):
                            st = e.stat()
                            tarballs.append({"path": e.path, "origin": root, "size": st.st_size,
                                             "mtime": dt.datetime.fromtimestamp(st.st_mtime, dt.timezone.utc)
                                             .strftime("%Y-%m-%dT%H:%M:%SZ")})
                    elif e.is_dir(follow_symlinks=False) and depth < max_depth:
                        if e.name == ".git" or pruned(e.name, e.path):
                            continue
                        stack.append((e.path, depth + 1))
                except OSError:
                    continue
    return repos, orphans, bundles, tarballs


def import_bundle(bundle_path, cache_dir, anomalies):
    """Fetch every head listed in a bundle into a fresh bare repo under cache_dir (never the source)."""
    dest = os.path.join(cache_dir, "bundle-" + h(os.path.realpath(bundle_path), 12) + ".git")
    if os.path.isdir(dest):
        return dest
    prereq = 0
    try:
        with open(bundle_path, "rb") as bf:
            for _ in range(100000):
                line = bf.readline()
                if not line or line in (b"\n", b"\r\n"):
                    break
                if line.startswith(b"-"):
                    prereq += 1
    except OSError:
        pass
    try:
        heads = git(None, ["bundle", "list-heads", bundle_path], timeout=600)
    except GitError as e:
        anomalies.setdefault("bundle_errors", []).append(str(e)[:120])
        return None
    git(None, ["init", "--bare", "--quiet", dest])
    specs, head_target = [], None
    for i, line in enumerate(heads.splitlines()):
        parts = line.split(" ", 1)
        if len(parts) != 2:
            continue
        sha, name = parts
        if name == "HEAD":
            head_target = sha
            specs.append("+HEAD:refs/bundle-head/HEAD")
        elif name.startswith("refs/"):
            specs.append("+%s:%s" % (name, name))
        else:  # e.g. worktrees/<x>/HEAD in some bundles
            specs.append("+%s:refs/bundle-head/extra/%d" % (name, i))
    try:
        git(dest, ["fetch", "--quiet", "--no-tags", "--no-write-fetch-head", bundle_path] + specs, timeout=1800)
    except GitError:
        # retry ref by ref so one odd name does not lose the bundle
        ok = 0
        for s in specs:
            try:
                git(dest, ["fetch", "--quiet", "--no-tags", "--no-write-fetch-head", bundle_path, s], timeout=1800)
                ok += 1
            except GitError:
                pass
        if not ok:
            anomalies.setdefault("bundle_errors", []).append(
                "fetch failed %s (prerequisite commits in header: %d; bundle is incomplete or needs a base repo)"
                % (os.path.basename(bundle_path), prereq))
            shutil.rmtree(dest, ignore_errors=True)
            return None
    # point HEAD at the branch the bundle's HEAD matched, if any
    if head_target:
        for line in git(dest, ["for-each-ref", "--format=%(objectname) %(refname)", "refs/heads"]).splitlines():
            sha, ref = line.split(" ", 1)
            if sha == head_target:
                git(dest, ["symbolic-ref", "HEAD", ref], check=False)
                break
    return dest


def list_tarball(t, max_bytes):
    """Listing only: member count, whether it contains a .git dir / bundle. Never extracts."""
    info = {"size": t["size"], "mtime": t["mtime"], "origin_hash": h(t["origin"], 8),
            "name_ext": t["path"].rsplit(".", 2)[-1]}
    if t["size"] > max_bytes:
        info["listed"] = False
        info["reason"] = "size>%d" % max_bytes
        return info
    n = 0
    has_git = False
    git_dirs = set()
    try:
        with tarfile.open(t["path"], "r|*") as tf:
            for m in tf:
                n += 1
                nm = m.name
                if "/.git/" in nm or nm.startswith(".git/"):
                    has_git = True
                    git_dirs.add(nm.split("/.git/")[0] if "/.git/" in nm else ".")
    except Exception as e:  # noqa: BLE001
        info["listed"] = False
        info["reason"] = type(e).__name__
        return info
    info.update({"listed": True, "members": n, "contains_git_dir": has_git, "git_dirs": len(git_dirs)})
    return info


# --------------------------------------------------------------------------- per-repo phase 1
def ref_class(ref, tool_prefixes):
    if any(ref == p.rstrip("/") or ref.startswith(p) for p in tool_prefixes):
        return "tool"
    if ref.startswith("refs/heads/"):
        return "branch"
    if ref.startswith("refs/remotes/"):
        return "remote"
    if ref.startswith("refs/tags/"):
        return "tag"
    return "archive"   # refs/archive, refs/backups, refs/cleanup, refs/<custom>/... preserved real history


def phase1(gitdir, tool_prefixes):
    """Metadata only: refs, default branch, roots, remotes, local identity."""
    info = {"gitdir": gitdir, "ok": True, "anomalies": []}
    try:
        refs = git(gitdir, ["for-each-ref", "--format=%(objectname) %(objecttype) %(refname)"])
    except GitError as e:
        return {"gitdir": gitdir, "ok": False, "error": str(e)[:200]}
    reflist = []
    ns = collections.Counter()
    for line in refs.splitlines():
        try:
            sha, typ, ref = line.split(" ", 2)
        except ValueError:
            continue
        c = ref_class(ref, tool_prefixes)
        reflist.append((sha, typ, ref, c))
        ns[c] += 1
    info["ref_classes"] = dict(ns)
    info["refs"] = reflist
    head = git(gitdir, ["symbolic-ref", "-q", "HEAD"], check=False).strip()
    names = {r[2] for r in reflist}
    default = None
    if head and head in names and head.rsplit("/", 1)[-1] in ("main", "master", "trunk", "develop", "dev"):
        default = head
    if not default:
        oh = git(gitdir, ["symbolic-ref", "-q", "refs/remotes/origin/HEAD"], check=False).strip()
        if oh and oh in names:
            default = "refs/heads/" + oh.rsplit("/", 1)[-1] if ("refs/heads/" + oh.rsplit("/", 1)[-1]) in names else oh
    if not default:
        for cand in ("refs/heads/main", "refs/heads/master", "refs/heads/trunk", "refs/remotes/origin/main",
                     "refs/remotes/origin/master"):
            if cand in names:
                default = cand
                break
    if not default and head and head in names:
        default = head
    if not default and "refs/bundle-head/HEAD" in names:
        default = "refs/bundle-head/HEAD"
    info["default_ref"] = default
    short = default.rsplit("/", 1)[-1] if default else None
    info["default_refs"] = [r for r in (default, "refs/remotes/origin/%s" % short if short else None) if r and r in names]
    roots = set()
    if info["default_refs"]:
        roots.update(git(gitdir, ["rev-list", "--max-parents=0"] + info["default_refs"], check=False).split())
    nontool = [r[2] for r in reflist if r[3] != "tool" and r[1] in ("commit", "tag")]
    all_roots = set(git(gitdir, ["rev-list", "--max-parents=0"] + nontool, check=False).split()) if nontool else set()
    info["roots_default"] = sorted(roots)
    info["roots_all"] = sorted(all_roots)
    remotes = {}
    for line in git(gitdir, ["config", "--get-regexp", r"^remote\..*\.url$"], check=False).splitlines():
        k, _, v = line.partition(" ")
        remotes[k.split(".")[1]] = normalize_remote(v)
    info["remotes"] = remotes
    info["local_email"] = git(gitdir, ["config", "--local", "--get", "user.email"], check=False).strip().lower()
    info["local_name"] = git(gitdir, ["config", "--local", "--get", "user.name"], check=False).strip()
    return info


# --------------------------------------------------------------------------- per-repo phase 2
CC_TYPES = {"feat", "fix", "docs", "style", "refactor", "perf", "test", "tests", "build", "ci", "chore",
            "revert", "wip", "release", "deps", "security", "i18n", "ui", "hotfix", "infra", "init", "merge"}
CC_RE = re.compile(r"^\s*([A-Za-z]+)(\([^)]{0,60}\))?(!)?\s*[:：]")
SEP_C, SEP_F = "\x01", "\x02"


def parse_log_stream(raw, numeric_only):
    """Yield dicts parsed from a `git log -z --numstat --summary` stream."""
    for chunk in raw.split(SEP_C):
        if not chunk.strip("\n\0"):
            continue
        hdr_end = chunk.find("\0")
        if hdr_end < 0:
            hdr, body = chunk, ""
        else:
            hdr, body = chunk[:hdr_end], chunk[hdr_end + 1:]
        f = hdr.split(SEP_F)
        rec = {"sha": f[0], "parents": f[1].split() if len(f) > 1 else [],
               "ae": f[2].lower() if len(f) > 2 else "", "an": f[3] if len(f) > 3 else "",
               "ad": f[4] if len(f) > 4 else "", "cd": f[5] if len(f) > 5 else "",
               "ce": f[6].lower() if len(f) > 6 else "", "cn": f[7] if len(f) > 7 else ""}
        if not numeric_only:
            rec["subject"] = f[8] if len(f) > 8 else ""
            rec["trailers"] = f[9] if len(f) > 9 else ""
        files, created = [], set()
        pos, n = 0, len(body)
        while pos < n:
            ch = body[pos]
            if ch in "\n\0":
                pos += 1
                continue
            if ch == " " and body.startswith((" create mode", " delete mode", " rename ", " mode change",
                                               " copy "), pos):
                end = body.find("\n", pos)
                end = n if end < 0 else end
                line = body[pos:end]
                if line.startswith(" create mode"):
                    p = line.split(" ", 4)
                    if len(p) == 5:
                        created.add(p[4])
                pos = end + 1
                continue
            t1 = body.find("\t", pos)
            t2 = body.find("\t", t1 + 1) if t1 >= 0 else -1
            if t1 < 0 or t2 < 0:
                break
            a, d = body[pos:t1], body[t1 + 1:t2]
            pos = t2 + 1
            if pos < n and body[pos] == "\0":  # rename: \0old\0new\0
                e1 = body.find("\0", pos + 1)
                e2 = body.find("\0", e1 + 1)
                path = body[e1 + 1:e2] if e1 >= 0 and e2 >= 0 else ""
                pos = (e2 + 1) if e2 >= 0 else n
                renamed = True
            else:
                e = body.find("\0", pos)
                e = n if e < 0 else e
                path = body[pos:e]
                pos = e + 1
                renamed = False
            ai = None if a == "-" else int(a or 0)
            di = None if d == "-" else int(d or 0)
            files.append([path, ai, di, renamed])
        rec["files"] = [(p, a, d, r, (p in created)) for p, a, d, r in files]
        yield rec


def phase2(gitdir, p1, numeric_only, tool_prefixes, do_fsck):
    """Full commit stream for one repository. Returns raw records (identities still clear, in memory only)."""
    out = {"gitdir": gitdir, "anomalies": [], "commits": []}
    reflist = p1["refs"]
    commit_refs = [r for r in reflist if r[1] in ("commit", "tag")]
    nontool = [r[2] for r in commit_refs if r[3] != "tool"]
    tool = [r[2] for r in commit_refs if r[3] == "tool"]
    branchish = [r[2] for r in commit_refs if r[3] in ("branch", "remote", "tag")]

    def revset(refs):
        if not refs:
            return set()
        try:
            return set(git(gitdir, ["rev-list", "--stdin"], stdin="\n".join(refs).encode()).split())
        except GitError as e:  # e.g. a tag pointing at a tree: retry ref by ref
            out["anomalies"].append("revset:" + str(e)[:80])
            acc = set()
            for r_ in refs:
                acc.update(git(gitdir, ["rev-list", r_], check=False).split())
            return acc

    s_default = revset(p1["default_refs"])
    s_branch = revset(branchish)
    s_nontool = revset(nontool)
    s_all = revset(nontool + tool)
    # stash internals (index/untracked helper commits) are never work
    stash_internal = set()
    if any(r[2] == "refs/stash" for r in reflist):
        for line in git(gitdir, ["rev-list", "--no-walk", "--parents", "-g", "refs/stash"], check=False).splitlines():
            parts = line.split()
            if parts:
                stash_internal.add(parts[0])
                stash_internal.update(parts[2:])
    # unreachable: reflog-only + dangling
    unreach = set(git(gitdir, ["rev-list", "--reflog", "--not", "--all"], check=False).split())
    if do_fsck:
        try:
            for line in git(gitdir, ["fsck", "--unreachable", "--no-reflogs", "--connectivity-only", "--no-progress"],
                            check=False, timeout=900).splitlines():
                p = line.split()
                if len(p) == 3 and p[1] == "commit":
                    unreach.add(p[2])
        except GitError as e:
            out["anomalies"].append("fsck:" + str(e)[:80])
    unreach -= s_all
    unreach -= stash_internal

    fmt = SEP_C + SEP_F.join(["%H", "%P", "%ae", "%an", "%aI", "%cI", "%ce", "%cn"])
    if not numeric_only:
        fmt += SEP_F + "%s" + SEP_F + "%(trailers:only,unfold,separator=%x03)"
    base_args = ["log", "-z", "-M", "--numstat", "--summary", "--no-color", "--no-show-signature", "--no-ext-diff", "--no-textconv",
                 "--format=" + fmt]
    raw = ""
    if nontool or tool:
        try:
            raw = git(gitdir, base_args + ["--stdin"], stdin="\n".join(nontool + tool).encode(), timeout=3600)
        except GitError as e:
            if "promisor" not in str(e) and "lazy" not in str(e):
                raise
            # partial clone (blobs missing, lazy fetch disabled on purpose): commits without numstat
            out["anomalies"].append("partial-clone: numstat unavailable")
            base_args = [a for a in base_args if a not in ("-M", "--numstat", "--summary")]
            raw = git(gitdir, base_args + ["--stdin"], stdin="\n".join(nontool + tool).encode(), timeout=3600)
    raw_un = ""
    if unreach:
        raw_un = git(gitdir, base_args + ["--no-walk=unsorted", "--stdin"], stdin="\n".join(sorted(unreach)).encode(),
                     check=False, timeout=3600)
    for rec in list(parse_log_stream(raw, numeric_only)) + list(parse_log_stream(raw_un, numeric_only)):
        sha = rec["sha"]
        if sha in stash_internal:
            rec["bucket"] = "stash"
        elif sha in s_default:
            rec["bucket"] = "default"
        elif sha in s_branch:
            rec["bucket"] = "branch"
        elif sha in s_nontool:
            rec["bucket"] = "archive"
        elif sha in s_all:
            rec["bucket"] = "tool"
        else:
            rec["bucket"] = "unreachable"
        out["commits"].append(rec)
    out["counts"] = {"default": len(s_default), "branch_reachable": len(s_branch), "nontool": len(s_nontool),
                     "all_refs": len(s_all), "unreachable": len(unreach), "stash_internal": len(stash_internal)}
    # net LOC at HEAD of default branch: numstat vs empty tree (no blob content read)
    head = p1["default_refs"][0] if p1["default_refs"] else None
    net = collections.Counter()
    net_lang = collections.Counter()
    nfiles = collections.Counter()
    if head:
        txt = git(gitdir, ["diff", "--no-ext-diff", "--no-textconv", "--numstat", "-z", "--no-renames", EMPTY_TREE, head], check=False, timeout=1800)
        for ent in txt.split("\0"):
            if not ent:
                continue
            parts = ent.split("\t", 2)
            if len(parts) != 3:
                continue
            a = None if parts[0] == "-" else int(parts[0] or 0)
            cls, lang = classify(parts[2], a, 0)
            net[cls] += a or 0
            nfiles[cls] += 1
            if cls in ("source", "test") and lang:
                net_lang[lang] += a or 0
        # tree listing for stacks / deploy evidence (names only, never stored raw)
        if not numeric_only:
            names = git(gitdir, ["ls-tree", "-r", "--name-only", "-z", head], check=False, timeout=600).split("\0")
            out["stack"] = detect_stack(gitdir, head, names)
            out["launch"] = sorted(launch_signs(names, tree_reader(gitdir, head)))
        last = git(gitdir, ["log", "-1", "--format=%cI", head], check=False).strip()
        out["head_commit_date"] = last
    out["net_head"] = {"lines_by_class": dict(net), "files_by_class": dict(nfiles), "lines_by_lang": dict(net_lang)}
    tags = [r for r in reflist if r[3] == "tag"]
    out["tags"] = {"count": len(tags),
                   "version_like": sum(1 for r in tags if VERSION_TAG_RE.search(r[2].split("refs/tags/", 1)[-1]))}
    if not numeric_only:
        # first/last tag dates (dates only)
        if tags:
            dates = git(gitdir, ["for-each-ref", "--format=%(creatordate:iso-strict)", "refs/tags"], check=False).split()
            out["tags"]["first"] = min(dates) if dates else None
            out["tags"]["last"] = max(dates) if dates else None
    return out


# --------------------------------------------------------------------------- stacks
JS_STACK = {
    "react": "React", "next": "Next.js", "vue": "Vue", "nuxt": "Nuxt", "svelte": "Svelte", "@sveltejs/kit": "SvelteKit",
    "solid-js": "Solid", "astro": "Astro", "@angular/core": "Angular", "electron": "Electron",
    "react-native": "React Native", "expo": "Expo", "@tauri-apps/api": "Tauri", "@tauri-apps/cli": "Tauri",
    "vite": "Vite", "webpack": "webpack", "tailwindcss": "Tailwind CSS", "express": "Express", "fastify": "Fastify",
    "hono": "Hono", "koa": "Koa", "@nestjs/core": "NestJS", "prisma": "Prisma", "@prisma/client": "Prisma",
    "drizzle-orm": "Drizzle", "@supabase/supabase-js": "Supabase", "firebase": "Firebase", "three": "three.js",
    "pixi.js": "PixiJS", "phaser": "Phaser", "@anthropic-ai/sdk": "Anthropic SDK",
    "@anthropic-ai/claude-agent-sdk": "Claude Agent SDK", "@anthropic-ai/claude-code": "Claude Code SDK",
    "openai": "OpenAI SDK", "ai": "Vercel AI SDK", "langchain": "LangChain", "@langchain/core": "LangChain",
    "@modelcontextprotocol/sdk": "MCP SDK", "@playwright/test": "Playwright", "playwright": "Playwright",
    "vitest": "Vitest", "jest": "Jest", "typescript": "TypeScript", "zod": "Zod", "@trpc/server": "tRPC",
    "stripe": "Stripe", "wrangler": "Cloudflare Workers", "@cloudflare/workers-types": "Cloudflare Workers",
    "mongoose": "MongoDB", "pg": "PostgreSQL", "better-sqlite3": "SQLite", "sqlite3": "SQLite",
    "socket.io": "Socket.IO", "d3": "D3", "echarts": "ECharts", "chart.js": "Chart.js", "tone": "Tone.js",
    "vexflow": "VexFlow", "abcjs": "abcjs", "@tarojs/taro": "Taro", "@dcloudio/uni-app": "uni-app",
    "remotion": "Remotion", "puppeteer": "Puppeteer", "pinia": "Pinia", "redux": "Redux", "zustand": "Zustand",
    "@tanstack/react-query": "TanStack Query", "element-plus": "Element Plus", "antd": "Ant Design",
    "@mui/material": "MUI", "shadcn": "shadcn/ui", "storybook": "Storybook", "eslint": "ESLint", "biome": "Biome",
    "@biomejs/biome": "Biome", "electron-builder": "electron-builder", "capacitor": "Capacitor",
    "@capacitor/core": "Capacitor", "ws": "WebSocket", "axios": "axios", "lit": "Lit", "preact": "Preact",
    "@vitejs/plugin-react": "Vite", "turbo": "Turborepo", "nx": "Nx", "bun-types": "Bun", "@types/bun": "Bun",
}
PY_STACK = {
    "django": "Django", "flask": "Flask", "fastapi": "FastAPI", "streamlit": "Streamlit", "gradio": "Gradio",
    "pandas": "pandas", "numpy": "NumPy", "torch": "PyTorch", "tensorflow": "TensorFlow",
    "transformers": "Transformers", "anthropic": "Anthropic SDK", "openai": "OpenAI SDK", "langchain": "LangChain",
    "pytest": "pytest", "playwright": "Playwright", "requests": "requests", "httpx": "httpx",
    "sqlalchemy": "SQLAlchemy", "pydantic": "Pydantic", "celery": "Celery", "scrapy": "Scrapy", "mlx": "MLX",
    "pyobjc": "PyObjC", "ccxt": "ccxt", "web3": "web3.py", "uvicorn": "Uvicorn", "polars": "Polars",
    "scikit-learn": "scikit-learn", "matplotlib": "matplotlib", "mcp": "MCP SDK", "claude-agent-sdk": "Claude Agent SDK",
    "rich": "Rich", "typer": "Typer", "click": "Click", "aiohttp": "aiohttp", "beautifulsoup4": "BeautifulSoup",
    "selenium": "Selenium", "opencv-python": "OpenCV", "pillow": "Pillow", "ruff": "Ruff", "mypy": "mypy",
}
RUST_STACK = {"tokio": "Tokio", "axum": "Axum", "actix-web": "Actix", "serde": "Serde", "tauri": "Tauri",
              "bevy": "Bevy", "wasm-bindgen": "WebAssembly", "clap": "clap", "reqwest": "reqwest"}
GO_STACK = {"github.com/gin-gonic/gin": "Gin", "github.com/labstack/echo": "Echo", "github.com/gofiber/fiber": "Fiber",
            "github.com/spf13/cobra": "Cobra", "gorm.io/gorm": "GORM"}
FILE_STACK = [
    (re.compile(r"(^|/)podfile$", re.I), "CocoaPods"), (re.compile(r"(^|/)package\.swift$", re.I), "SwiftPM"),
    (re.compile(r"\.xcodeproj/project\.pbxproj$", re.I), "Xcode app"), (re.compile(r"(^|/)build\.gradle(\.kts)?$", re.I), "Gradle/Android"),
    (re.compile(r"(^|/)pubspec\.yaml$", re.I), "Flutter/Dart"), (re.compile(r"(^|/)gemfile$", re.I), "Ruby/Bundler"),
    (re.compile(r"(^|/)composer\.json$", re.I), "PHP/Composer"), (re.compile(r"(^|/)dockerfile[^/]*$", re.I), "Docker"),
    (re.compile(r"(^|/)(docker-)?compose\.ya?ml$", re.I), "Docker Compose"),
    (re.compile(r"^\.github/workflows/[^/]+\.ya?ml$", re.I), "GitHub Actions"),
    (re.compile(r"(^|/)wrangler\.(toml|jsonc?)$", re.I), "Cloudflare Workers"), (re.compile(r"(^|/)vercel\.json$", re.I), "Vercel"),
    (re.compile(r"(^|/)fly\.toml$", re.I), "Fly.io"), (re.compile(r"(^|/)netlify\.toml$", re.I), "Netlify"),
    (re.compile(r"(^|/)project\.godot$", re.I), "Godot"), (re.compile(r"\.uproject$", re.I), "Unreal"),
    (re.compile(r"(^|/)projectsettings/projectversion\.txt$", re.I), "Unity"),
    (re.compile(r"(^|/)eas\.json$", re.I), "Expo EAS"), (re.compile(r"(^|/)fastlane/", re.I), "fastlane"),
    (re.compile(r"(^|/)project\.config\.json$", re.I), "WeChat Mini Program"), (re.compile(r"(^|/)chart\.yaml$", re.I), "Helm"),
    (re.compile(r"\.tf$", re.I), "Terraform"), (re.compile(r"(^|/)deno\.jsonc?$", re.I), "Deno"),
    (re.compile(r"(^|/)bun\.lockb?$", re.I), "Bun"), (re.compile(r"(^|/)pnpm-lock\.yaml$", re.I), "pnpm"),
    (re.compile(r"(^|/)uv\.lock$", re.I), "uv"), (re.compile(r"(^|/)\.claude/", re.I), "Claude Code config"),
    (re.compile(r"(^|/)agents\.md$", re.I), "AGENTS.md"), (re.compile(r"(^|/)claude\.md$", re.I), "CLAUDE.md"),
    (re.compile(r"(^|/)\.codex/", re.I), "Codex config"), (re.compile(r"(^|/)\.cursor(rules|/)", re.I), "Cursor rules"),
    (re.compile(r"(^|/)skill\.md$", re.I), "Agent skills"), (re.compile(r"(^|/)electron-builder\.", re.I), "electron-builder"),
    (re.compile(r"(^|/)zeabur\.json$", re.I), "Zeabur"), (re.compile(r"(^|/)render\.yaml$", re.I), "Render"),
    (re.compile(r"(^|/)railway\.(json|toml)$", re.I), "Railway"), (re.compile(r"(^|/)procfile$", re.I), "Procfile"),
    (re.compile(r"(^|/)firebase\.json$", re.I), "Firebase"), (re.compile(r"(^|/)serverless\.ya?ml$", re.I), "Serverless"),
    (re.compile(r"(^|/)app\.ya?ml$", re.I), "App Engine-style"), (re.compile(r"(^|/)caddyfile$", re.I), "Caddy"),
    (re.compile(r"(^|/)tauri\.conf\.json$", re.I), "Tauri"), (re.compile(r"(^|/)manifest\.json$", re.I), "Web/Extension manifest"),
    (re.compile(r"\.entitlements$", re.I), "Apple entitlements"), (re.compile(r"(^|/)appxmanifest\.xml$|\.appxmanifest$", re.I), "MSIX/Store"),
]
DEPLOY_LABELS = {"Docker", "Docker Compose", "Cloudflare Workers", "Vercel", "Fly.io", "Netlify", "Expo EAS", "fastlane",
                 "Helm", "Terraform", "Zeabur", "Render", "Railway", "Procfile", "Firebase", "Serverless",
                 "App Engine-style", "Caddy", "electron-builder", "WeChat Mini Program", "MSIX/Store"}
RELEASE_WORKFLOW_RE = re.compile(r"^\.github/workflows/[^/]*(deploy|release|publish|pages|ship|store|testflight)[^/]*\.ya?ml$", re.I)
SKIP_MANIFEST_DIRS = re.compile(r"(^|/)(node_modules|vendor|dist|build|\.venv|venv|third_party|fixtures?|examples?|tmp|"
                                r"\.claude/worktrees|\.worktrees|archive|backup)/", re.I)


# --------------------------------------------------------------------------- launched or not
# A project counts as launched on ANY sign that it was put in front of someone: one more counts
# as one more.  File signs are read from the default branch, at most three folders deep, and
# never inside vendored, sample or reference material.
LAUNCH_FILES = [
    (re.compile(r"(^|/)(vercel|now)\.json$", re.I), "Vercel"), (re.compile(r"(^|/)netlify\.toml$", re.I), "Netlify"),
    (re.compile(r"(^|/)fly\.toml$", re.I), "Fly.io"), (re.compile(r"(^|/)wrangler\.(toml|jsonc?)$", re.I), "Cloudflare"),
    (re.compile(r"(^|/)zeabur\.(json|ya?ml|toml)$", re.I), "Zeabur"), (re.compile(r"(^|/)render\.ya?ml$", re.I), "Render"),
    (re.compile(r"(^|/)railway\.(json|toml)$", re.I), "Railway"), (re.compile(r"(^|/)(procfile|captain-definition)$", re.I), "Procfile"),
    (re.compile(r"(^|/)firebase\.json$", re.I), "Firebase"), (re.compile(r"(^|/)serverless\.(ya?ml|ts|js)$", re.I), "Serverless"),
    (re.compile(r"^app\.ya?ml$", re.I), "App Engine-style"), (re.compile(r"(^|/)caddyfile$", re.I), "Caddy"),
    (re.compile(r"(^|/)chart\.ya?ml$", re.I), "Helm"), (re.compile(r"(^|/)amplify\.ya?ml$", re.I), "Amplify"),
    (re.compile(r"(^|/)(ecosystem|pm2)\.config\.(c?js|json)$", re.I), "PM2"),
    (re.compile(r"(^|/)(kamal/|config/)deploy\.ya?ml$", re.I), "Kamal"),
    (re.compile(r"(^|/)CNAME$"), "CNAME"), (re.compile(r"(^|/)eas\.json$", re.I), "Expo EAS"),
    (re.compile(r"(^|/)fastlane/(fastfile|deliverfile|appfile)$", re.I), "fastlane"),
    (re.compile(r"(^|/)exportoptions[^/]*\.plist$", re.I), "App Store export"),
    (re.compile(r"(^|/)electron-builder\.(json5?|ya?ml|toml|c?js|ts)$", re.I), "electron-builder"),
    (re.compile(r"(^|/)forge\.config\.(c?js|ts)$", re.I), "Electron Forge"),
    (re.compile(r"\.appxmanifest$|(^|/)appxmanifest\.xml$", re.I), "MSIX/Store"),
    (re.compile(r"(^|/)(project\.config|mini\.project|project\.tt)\.json$", re.I), "Mini program"),
    # a script, not a source file that happens to be about deploying something
    (re.compile(r"^([^/]+/)*?((scripts?|bin|tools?|ops|infra|ci|deploy(ment)?)/([^/]+/)?)([a-z0-9]+[-_.])*(deploy|publish)([-_.][^/]*)?"
                r"\.(sh|bash|zsh|ps1|m?js|cjs|ts|py)$|^(deploy|publish)([-_.][^/]*)?\.(sh|bash|zsh|ps1|m?js|cjs|ts|py)$", re.I), "Deploy script"),
    (re.compile(r"\.service$", re.I), "Service unit"),
    (re.compile(r"^\.claude-plugin/marketplace\.json$", re.I), "Plugin marketplace"),
]
# left in a checkout by a hosting CLI once the folder was linked or deployed (only their existence is checked)
HOST_LINKS = [(".vercel/project.json", "Vercel"), (".netlify/state.json", "Netlify"), (".wrangler/cache/pages.json", "Cloudflare")]
WORKFLOW_RE = re.compile(r"^\.github/workflows/[^/]+\.ya?ml$", re.I)
WORKFLOW_SHIPS_RE = re.compile(
    r"actions/deploy-pages|gh-pages|(npm|pnpm|yarn|bun|cargo|poetry|uv|flutter pub|vsce|ovsx)\s+publish|twine upload|"
    r"gh-action-pypi-publish|changesets/action|semantic-release|gh release (create|upload)|action-gh-release|"
    r"upload-release-asset|goreleaser|electron-builder[^\n]*--publish|wrangler-action|"
    r"wrangler[^\n]*\b(deploy|publish)\b|vercel[^\n]*(deploy|--prod)|vercel-action|netlify[^\n]*deploy|flyctl|"
    r"firebase[^\n]*deploy|\beas (submit|build|update)|fastlane|docker/build-push-action|docker push|"
    r"kubectl apply|helm upgrade|kamal deploy|railway up|miniprogram-ci|\b(run|run:)\s+(deploy|publish)\b", re.I)
LAUNCH_SKIP_DIRS = re.compile(r"(^|/)(templates?|research|references?|samples?|demos?|__tests__|tests?)/", re.I)
# "x", "x-dev" and "x-legacy" are one product kept in several repositories, so one project
VARIANT_RE = re.compile(r"[-_.](dev|develop|legacy|old|archived?|backup|bak|copy|next|prod|private|public|releases?)$", re.I)
VERSION_TAG_RE = re.compile(r"(^|[/@])v?\d+\.\d+|[-_]v\d+\.\d+|^v\d+$", re.I)


def product_key(name):
    """The name a product's sibling repositories share.  Two different products stay apart."""
    name = name.lower()
    while VARIANT_RE.search(name):
        name = VARIANT_RE.sub("", name)
    return name


def count_products(projects, confirmed=None):
    """projects: [(name or None, fallback key, launched)] -> (products, launched products).
    Sibling repositories of one product count once.  `confirmed` is what the user said when asked, and wins over
    every guess: {"launched": [name], "same": [[name, name]], "products": {name: how many launched products it holds}}."""
    c = confirmed or {}
    alias = {product_key(n): product_key(g[0]) for g in c.get("same", []) for n in g}
    def key(n):
        return alias.get(product_key(n), product_key(n))
    said = {key(n) for n in c.get("launched", [])}
    holds = {key(n): max(1, int(k)) for n, k in c.get("products", {}).items()}
    found = {}
    for name, fallback, launched in projects:
        k = key(name) if name else fallback
        found[k] = found.get(k, False) or bool(launched)
    for k in said | set(holds):  # also one that left no repository behind
        found[k] = True
    return sum(holds.get(k, 1) for k in found), sum(holds.get(k, 1) for k, up in found.items() if up)


def launch_signs(names, read):
    """names: paths in the tree; read(path) -> text or None.  Returns labels only."""
    names = [n for n in names if n and n.count("/") <= 3 and not SKIP_MANIFEST_DIRS.search(n) and not LAUNCH_SKIP_DIRS.search(n)]
    out = {lab for n in names for rx, lab in LAUNCH_FILES if rx.search(n)}
    base = {n.rsplit("/", 1)[-1].lower() for n in names}
    if any(b.startswith("dockerfile") for b in base) and any(re.match(r"(docker-)?compose[^/]*\.ya?ml$", b) for b in base):
        out.add("Docker + Compose")
    flows = [n for n in names if WORKFLOW_RE.match(n)]
    if any(RELEASE_WORKFLOW_RE.match(n) for n in flows):
        out.add("Release workflow")
    if out:
        return out  # one sign is enough: nothing needs to be opened
    if any(WORKFLOW_SHIPS_RE.search(read(n) or "") for n in flows[:12]):
        out.add("Release workflow")
    for n in [n for n in names if n.rsplit("/", 1)[-1].lower() == "package.json" and n.count("/") <= 2][:8]:
        try:
            j = json.loads(read(n) or "{}")
        except ValueError:
            continue
        if not isinstance(j, dict):
            continue
        scripts = j.get("scripts") if isinstance(j.get("scripts"), dict) else {}
        if isinstance(j.get("publishConfig"), dict) and not j.get("private"):
            out.add("Published package")
        if any(re.match(r"(deploy|publish)(:|$)", k, re.I) for k in scripts):
            out.add("Deploy script")
        if isinstance(j.get("build"), dict) and j["build"].get("appId"):
            out.add("electron-builder")
    return out


def tree_reader(gitdir, head):
    def read(n):
        try:
            return git(gitdir, ["cat-file", "-p", "%s:%s" % (head, n)], timeout=60)[:400_000]
        except GitError:
            return None
    return read


def detect_stack(gitdir, head, names):
    labels = collections.Counter()
    deps_known = collections.Counter()
    dep_total = 0
    manifests = collections.Counter()
    deploy = set()
    for n in names:
        if not n or SKIP_MANIFEST_DIRS.search(n):
            continue
        for rx, lab in FILE_STACK:
            if rx.search(n):
                labels[lab] += 1
                if lab in DEPLOY_LABELS:
                    deploy.add(lab)
        if RELEASE_WORKFLOW_RE.search(n):
            deploy.add("release/deploy workflow")
        depth = n.count("/")
        base = n.rsplit("/", 1)[-1].lower()
        if depth > 3:
            continue
        if base in ("package.json", "pyproject.toml", "requirements.txt", "cargo.toml", "go.mod", "pubspec.yaml",
                    "podfile", "package.swift", "gemfile", "composer.json"):
            manifests[base] += 1
            if sum(manifests.values()) > 60:
                continue
            try:
                txt = git(gitdir, ["cat-file", "-p", "%s:%s" % (head, n)], timeout=60)
            except GitError:
                continue
            if len(txt) > 2_000_000:
                continue
            found = []
            if base == "package.json":
                try:
                    j = json.loads(txt)
                except Exception:  # noqa: BLE001
                    continue
                for k in ("dependencies", "devDependencies", "peerDependencies", "optionalDependencies"):
                    d = j.get(k) or {}
                    if isinstance(d, dict):
                        dep_total += len(d)
                        found += [JS_STACK[x] for x in d if x in JS_STACK]
                        found += ["Anthropic SDK" for x in d if x.startswith("@anthropic-ai/") and x not in JS_STACK]
                labels["Node.js"] += 1
            elif base in ("pyproject.toml", "requirements.txt"):
                labels["Python packaging"] += 1
                for m in re.finditer(r"(?im)^[\s\"']*([A-Za-z0-9_.\-]+)\s*(?:\[[^\]]*\])?\s*(?:[<>=!~;\"',]|$)", txt):
                    nm = m.group(1).lower()
                    if nm in PY_STACK:
                        found.append(PY_STACK[nm])
                dep_total += len(re.findall(r"(?m)^[A-Za-z0-9_.\-]+\s*[<>=~!]", txt))
            elif base == "cargo.toml":
                labels["Rust/Cargo"] += 1
                for m in re.finditer(r"(?m)^([A-Za-z0-9_\-]+)\s*=", txt):
                    if m.group(1) in RUST_STACK:
                        found.append(RUST_STACK[m.group(1)])
            elif base == "go.mod":
                labels["Go modules"] += 1
                for k, v in GO_STACK.items():
                    if k in txt:
                        found.append(v)
            for f_ in found:
                deps_known[f_] += 1
    return {"labels": dict(labels), "frameworks": dict(deps_known), "dep_count": dep_total,
            "manifests": dict(manifests), "deploy": sorted(deploy)}


# --------------------------------------------------------------------------- gh (optional, read-only)
def gh_json(args, timeout=60):
    if not shutil.which("gh"):
        return None
    try:
        p = subprocess.run(["gh"] + args, capture_output=True, text=True, timeout=timeout, env=dict(os.environ, GH_PROMPT_DISABLED="1", NO_COLOR="1"))
    except Exception:  # noqa: BLE001
        return None
    if p.returncode != 0:
        return None
    try:
        return json.loads(p.stdout)
    except Exception:  # noqa: BLE001
        return None


def gh_rows(args, timeout=180):
    """`gh api ... --jq` that prints one JSON value per line -> list, or None when the call failed."""
    if not shutil.which("gh"):
        return None
    try:
        p = subprocess.run(["gh", "api"] + args, capture_output=True, text=True, timeout=timeout,
                           env=dict(os.environ, GH_PROMPT_DISABLED="1", NO_COLOR="1"))
        return [json.loads(l) for l in p.stdout.splitlines() if l.strip()] if p.returncode == 0 else None
    except Exception:  # noqa: BLE001
        return None


GH_OWNED_QUERY = """query($endCursor:String){viewer{repositories(first:50,after:$endCursor,ownerAffiliations:OWNER){
 pageInfo{hasNextPage endCursor} nodes{nameWithOwner isFork isEmpty isArchived visibility createdAt pushedAt homepageUrl
 stargazerCount releases(first:30){nodes{isDraft}} deployments{totalCount}
 refs(refPrefix:"refs/tags/",first:100){nodes{name}} defaultBranchRef{target{oid}}}}}}"""


def gh_owned():
    """The user's own repositories with every remote launch sign.  Of those with commits in the window but no copy here the address is kept."""
    rows = gh_rows(["graphql", "--paginate", "-f", "query=" + GH_OWNED_QUERY, "--jq", ".data.viewer.repositories.nodes[]|@json"])
    if rows is None:
        return None
    pages = set(gh_rows(["--paginate", "user/repos?affiliation=owner&per_page=100", "--jq",
                         ".[]|select(.has_pages)|.full_name|ascii_downcase|@json"]) or [])
    packaged = set()  # needs the read:packages scope; without it the call fails and the sign is simply absent
    for kind in ("npm", "container", "maven", "nuget", "rubygems"):
        packaged.update(gh_rows(["--paginate", "user/packages?package_type=%s&per_page=100" % kind, "--jq",
                                 ".[].repository.full_name//empty|ascii_downcase|@json"]) or [])
    out = {}
    for r in rows:
        slug = r["nameWithOwner"].lower()
        signs = set()
        if any(not x.get("isDraft") for x in r["releases"]["nodes"]):
            signs.add("GitHub release")
        if any(VERSION_TAG_RE.search(x["name"]) for x in r["refs"]["nodes"]):
            signs.add("Version tag")
        if r["deployments"]["totalCount"]:
            signs.add("GitHub deployment")
        if (r.get("homepageUrl") or "").strip():
            signs.add("Homepage")
        if slug in pages:
            signs.add("GitHub Pages")
        if slug in packaged:
            signs.add("Published package")
        out[slug] = {"signs": signs, "head": ((r.get("defaultBranchRef") or {}).get("target") or {}).get("oid"),
                     **{k: r.get(k) for k in ("isFork", "isEmpty", "isArchived", "visibility", "createdAt", "pushedAt", "stargazerCount")}}
    return out


def gh_tree_signs(slug):
    names = gh_rows(["repos/%s/git/trees/HEAD?recursive=1" % slug, "--jq", '.tree[]|select(.type=="blob")|.path|@json'])
    if names is None:
        return None

    def read(n):
        r = gh_rows(["repos/%s/contents/%s" % (slug, urllib.parse.quote(n)), "--jq", ".content//empty|@json"], timeout=60)
        try:
            return base64.b64decode(r[0]).decode("utf-8", "replace") if r else None
        except ValueError:
            return None
    return launch_signs(names, read)


def gh_pull_requests(since, until, without=""):
    """Totals over every repository, for pull requests the user opened inside the window.  Outcomes are
    as of the end of the window, so opened = merged + closed + open.  without: " -repo:a/b -user:c"."""
    def stamp(x, end):
        if x is None:
            return "*"
        if isinstance(x, str):  # a plain date
            return x + ("T23:59:59Z" if end else "T00:00:00Z")
        return x.astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    a, b = stamp(since, False), stamp(until, True)
    made = "" if a == b == "*" else " created:%s..%s" % (a, b)
    by = "" if b == "*" else ":<=" + b
    qs = {"opened": "is:pr author:@me" + made,
          "merged": "is:pr author:@me is:merged" + made + (" merged" + by if by else ""),
          "closed": "is:pr author:@me is:unmerged is:closed" + made + (" closed" + by if by else "")}
    q = "{%s}" % " ".join('%s:search(type:ISSUE,query:"%s"){issueCount}' % (k, v + without) for k, v in qs.items())
    r = gh_rows(["graphql", "-f", "query=" + q, "--jq", ".data|map_values(.issueCount)|@json"])
    if not r:
        return None
    out = dict(r[0])
    out["open"] = max(0, out["opened"] - out["merged"] - out["closed"])
    return dict(out, window={"from": a, "to": b})


def gh_collect(remotes, anomalies):
    res = {"authenticated": False}
    user = gh_json(["api", "user"])
    if not user:
        return res, {}
    res["authenticated"] = True
    login = user.get("login") or ""
    owned = gh_owned()
    if owned is None:
        anomalies["gh_owned_list_failed"] = True
    by_remote = {}
    for rem in sorted(remotes):
        if not rem or not rem.startswith("github.com/"):
            continue
        slug = rem.split("github.com/", 1)[1]
        if slug.count("/") != 1:
            continue
        v = gh_json(["repo", "view", slug, "--json",
                     "nameWithOwner,visibility,createdAt,pushedAt,isArchived,stargazerCount,isFork,homepageUrl"])
        if not v:
            by_remote[rem] = {"reachable": False}
            continue
        now_slug = (v.get("nameWithOwner") or slug).lower()  # follows renames
        rel = gh_json(["release", "list", "-R", slug, "--limit", "200", "--json", "tagName,publishedAt,isDraft,isPrerelease"]) or []
        pub = [r for r in rel if not r.get("isDraft")]
        dep = gh_rows(["repos/%s/deployments?per_page=1" % now_slug, "--jq", "length"]) or [0]
        pages = gh_rows(["repos/%s" % now_slug, "--jq", ".has_pages"]) or [False]
        by_remote[rem] = {
            "_slug": now_slug,
            "reachable": True, "visibility": v.get("visibility"), "createdAt": v.get("createdAt"),
            "pushedAt": v.get("pushedAt"), "isArchived": v.get("isArchived"), "stars": v.get("stargazerCount"),
            "isFork": v.get("isFork"), "has_homepage": bool(v.get("homepageUrl")), "has_deployment": bool(dep[0]),
            "has_pages": bool(pages[0]),
            "owner_is_user": now_slug.split("/")[0] == login.lower(),
            "releases": len(pub), "prereleases": sum(1 for r in pub if r.get("isPrerelease")),
            "first_release": min((r.get("publishedAt") for r in pub if r.get("publishedAt")), default=None),
            "last_release": max((r.get("publishedAt") for r in pub if r.get("publishedAt")), default=None),
        }
    res["_login"] = login  # in-memory only; stripped before writing
    res["_id"] = user.get("id")
    res["_owned"] = owned
    return res, by_remote


# --------------------------------------------------------------------------- identity resolution
def resolve_identities(all_ids, seeds_email, seeds_name, extra_email_re, extra_name_re, gh_login, gh_id, os_user):
    """all_ids: Counter[(name, email)] -> dict email -> class, plus evidence."""
    agent_label = agent_identity
    # an agent can leave its own address in a repository's config: that is still not the user
    self_emails = {e.lower() for e in seeds_email if e and not AGENT_MAIL_RE.search(e)}
    self_names = {n for n in seeds_name if n and not agent_label(n, "")}
    evidence = collections.Counter()
    if gh_login:
        for (n, e) in all_ids:
            if e.endswith("@users.noreply.github.com") and (e.split("@")[0].split("+")[-1] == gh_login.lower()
                                                           or e.split("@")[0].split("+")[0] == str(gh_id)):
                self_emails.add(e)
                evidence["gh-noreply"] += 1
    for (n, e) in all_ids:
        if any(re.search(rx, e, re.I) for rx in extra_email_re) or any(re.search(rx, n, re.I) for rx in extra_name_re):
            self_emails.add(e)
            evidence["override"] += 1
    # one hop: emails -> names (non-agent) -> emails
    for (n, e) in all_ids:
        if e in self_emails and n and not agent_label(n, ""):
            self_names.add(n)
    for (n, e) in all_ids:
        if n in self_names and not agent_label(n, e) and not BOT_RE.search(n + " " + e):
            if e not in self_emails:
                evidence["name-link"] += 1
            self_emails.add(e)
    # OS login fallback (commits made before git identity was configured)
    for (n, e) in all_ids:
        if os_user and (n == os_user or e.startswith(os_user.lower() + "@")) and \
                (e.endswith(".local") or e.endswith(".lan") or n == os_user):
            if e not in self_emails:
                evidence["os-user"] += 1
            self_emails.add(e)

    def cls(name, email):
        if email in self_emails:
            return "self"
        a = agent_label(name, email)
        if a:
            return "agent:" + a
        if BOT_RE.search((name or "") + " " + (email or "")):
            return "bot"
        return "other"
    return cls, self_emails, dict(evidence)


# --------------------------------------------------------------------------- helpers
def parse_iso(s):
    try:
        return dt.datetime.fromisoformat(s.replace("Z", "+00:00"))
    except Exception:  # noqa: BLE001
        return None


def tz_minutes(d):
    off = d.utcoffset()
    return int(off.total_seconds() // 60) if off is not None else 0


class UF:
    def __init__(self):
        self.p = {}

    def f(self, x):
        self.p.setdefault(x, x)
        while self.p[x] != x:
            self.p[x] = self.p[self.p[x]]
            x = self.p[x]
        return x

    def u(self, a, b):
        ra, rb = self.f(a), self.f(b)
        if ra != rb:
            self.p[max(ra, rb)] = min(ra, rb)


def default_roots(home):
    return [os.path.join(home, x) for x in (
        "Documents", "Movies", "Music", "Desktop", "Developer", "Projects", "code", "src", "repos", "work", "dev", "git",
        "GitHub", ".codex/worktrees")] + [home]


# --------------------------------------------------------------------------- main
def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", required=True)
    ap.add_argument("--scan-root", "--root", action="append", default=None, dest="scan_root",
                    help="folder to search as well as the default places (repeatable)")
    ap.add_argument("--repo", action="append", default=[], help="add a repo explicitly (bypasses prune)")
    ap.add_argument("--max-depth", type=int, default=5)
    ap.add_argument("--prune-name", action="append", default=[], help="extra dir-name glob to skip (repeatable)")
    ap.add_argument("--prune-path", action="append", default=[])
    ap.add_argument("--numeric-only", action="append", default=[],
                    help="repo path whose project group gets numbers only (no subject/trailer/manifest reads)")
    ap.add_argument("--author-email", action="append", default=[], help="regex: extra self identities")
    ap.add_argument("--author-name", action="append", default=[])
    ap.add_argument("--tool-ref-prefix", action="append", default=[])
    ap.add_argument("--no-gh", action="store_true")
    ap.add_argument("--leave-out", metavar="FILE", help="left-out.json: projects the user wants no trace of (vcw/leave_out.py)")
    ap.add_argument("--projects-confirmed", help="private JSON with what the user confirmed: "
                    '{"launched": ["name"], "same": [["name", "old-name"]], "products": {"name": 2}}')
    ap.add_argument("--no-fsck", action="store_true")
    ap.add_argument("--no-bundles", action="store_true")
    ap.add_argument("--tar-list-max-bytes", type=int, default=256 * 1024 * 1024)
    ap.add_argument("--year", type=int, default=None)
    ap.add_argument("--since", default=None, help="first day (YYYY-MM-DD) or ISO timestamp to count")
    ap.add_argument("--until", default=None, help="last day (YYYY-MM-DD) or ISO timestamp to count")
    ap.add_argument("--now", default=None, help="ISO date used as 'today' for lifecycle status")
    ap.add_argument("--workers", type=int, default=4)
    args = ap.parse_args()
    confirmed = None
    if args.projects_confirmed:
        with open(os.path.expanduser(args.projects_confirmed)) as f:
            confirmed = json.load(f)

    home = os.path.expanduser("~")
    roots = unique(os.path.expanduser(r) for r in (args.scan_root or []) + default_roots(home))
    now = parse_iso(args.now + "T23:59:59+00:00") if args.now else dt.datetime.now(dt.timezone.utc)
    year = args.year or now.year

    def bound(x):  # a plain date stays a string; a timestamp becomes an aware datetime
        if not x or re.match(r"^\d{4}-\d{2}-\d{2}$", x):
            return x or None
        d = parse_iso(x)
        if not d:
            ap.error("--since/--until: not a date or timestamp: " + x)
        return d if d.tzinfo else d.astimezone()
    since, until = bound(args.since), bound(args.until)

    def in_window(ad):
        d = parse_iso(ad) if ad else None
        if not d:
            return False
        if since is not None and (ad[:10] < since if isinstance(since, str) else d < since):
            return False
        return not (until is not None and (ad[:10] > until if isinstance(until, str) else d > until))
    os.makedirs(args.out, exist_ok=True)
    anomalies = {}
    tool_prefixes = TOOL_REF_PREFIXES + args.tool_ref_prefix
    t0 = dt.datetime.now()

    # ---- discovery
    repos, orphans, bundles, tarballs = discover(roots, args.max_depth, DEFAULT_PRUNE + args.prune_name,
                                                 args.prune_path, args.repo, anomalies)
    cache = tempfile.mkdtemp(prefix="vcw-git-bundles-", dir=args.out)
    bundle_map = {}
    if not args.no_bundles:
        for b in bundles:
            dest = import_bundle(b["path"], cache, anomalies)
            if dest:
                repos.setdefault(dest, {"paths": set(), "kind": "bundle", "origin": b["origin"], "explicit": False,
                                        "bundle": b["path"]})
                bundle_map[dest] = b
    numeric_paths = [os.path.realpath(os.path.expanduser(p)) for p in args.numeric_only]

    def under_numeric(paths):
        for p in paths:
            rp = os.path.realpath(p)
            if any(rp == n or rp.startswith(n + os.sep) for n in numeric_paths):
                return True
        return False

    # linked worktrees (counts + paths) via git, not by walking
    for common, r in repos.items():
        if r["kind"] in ("checkout",):
            wt = git(common, ["worktree", "list", "--porcelain"], check=False)
            r["worktrees"] = sum(1 for l in wt.splitlines() if l.startswith("worktree "))
            r["worktrees_prunable"] = sum(1 for l in wt.splitlines() if l.startswith("prunable"))
            main_wt = os.path.dirname(common) if os.path.basename(common) == ".git" else None
            if main_wt:
                r["paths"].add(main_wt)

    # ---- phase 1
    items = sorted(repos.items())
    p1s = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=max(1, min(4, args.workers))) as ex:
        futs = {ex.submit(phase1, common, tool_prefixes): common for common, _ in items}
        for fu in concurrent.futures.as_completed(futs):
            p1s[futs[fu]] = fu.result()

    # ---- group into projects: shared default-root commit or shared remote
    uf = UF()
    for common, p in p1s.items():
        uf.f(common)
        if not p.get("ok"):
            continue
        for r in p.get("roots_default") or p.get("roots_all") or []:
            uf.u(common, "root:" + r)
        for rem in (p.get("remotes") or {}).values():
            if rem and not rem.startswith("local:"):
                uf.u(common, "remote:" + rem)
    groups = collections.defaultdict(list)
    for common in p1s:
        groups[uf.f(common)].append(common)
    numeric_groups = set()
    for g, members in groups.items():
        if any(under_numeric(repos[m]["paths"] | {m}) for m in members):
            numeric_groups.add(g)
    left_rules, left_known = [], []
    if args.leave_out:   # not one commit of these is read, and GitHub is not asked about them
        from vcw.leave_out import load, rules_of, settle
        left_rules = rules_of(load(args.leave_out)["asked"], home)
        for g, members in groups.items():
            folders = sorted(set().union(*(repos[m]["paths"] or {repos[m].get("bundle") or m} for m in members)))
            left_known.append({"group": g, "names": sorted({os.path.basename(f) for f in folders}), "folders": folders,
                               "remotes": sorted({r for m in members for r in (p1s[m].get("remotes") or {}).values() if r})})
        took = settle(left_rules, left_known)
        for i, r in took.items():
            left_known[i]["asked"] = r.asked
            for m in groups[left_known[i].pop("group")]:
                del p1s[m], repos[m]
        left_known = [p for p in left_known if "asked" in p]

    # ---- phase 2
    p2s = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=max(1, min(4, args.workers))) as ex:
        futs = {}
        for common, p in p1s.items():
            if not p.get("ok"):
                continue
            num = uf.f(common) in numeric_groups
            futs[ex.submit(phase2, common, p, num, tool_prefixes, not args.no_fsck)] = common
        for fu in concurrent.futures.as_completed(futs):
            c = futs[fu]
            try:
                p2s[c] = fu.result()
            except Exception as e:  # noqa: BLE001
                anomalies.setdefault("phase2_errors", []).append("%s: %s" % (h(c, 8), str(e)[:160]))
    shutil.rmtree(cache, ignore_errors=True)

    # ---- identities
    gh_info, gh_by_remote = ({"authenticated": False}, {})
    all_remotes = {rem for c_, p in p1s.items() if uf.f(c_) not in numeric_groups
                   for rem in (p.get("remotes") or {}).values() if rem}
    if not args.no_gh:
        gh_info, gh_by_remote = gh_collect(all_remotes, anomalies)
    id_counter = collections.Counter()
    for p2 in p2s.values():
        for c in p2["commits"]:
            id_counter[(c["an"], c["ae"])] += 1
    seeds_e = [git(None, ["config", "--global", "--get", "user.email"], check=False).strip()]
    seeds_n = [git(None, ["config", "--global", "--get", "user.name"], check=False).strip()]
    for p in p1s.values():
        if agent_identity(p.get("local_name"), p.get("local_email")):
            continue   # an agent configured itself in this repository
        if p.get("local_email"):
            seeds_e.append(p["local_email"])
        if p.get("local_name"):
            seeds_n.append(p["local_name"])
    try:
        os_user = getpass.getuser()
    except Exception:  # noqa: BLE001
        os_user = ""
    id_cls, self_emails, id_evidence = resolve_identities(
        id_counter, seeds_e, seeds_n, args.author_email, args.author_name,
        gh_info.get("_login"), gh_info.get("_id"), os_user)
    gh_info.pop("_login", None)
    gh_info.pop("_id", None)
    for common in [c for c, r in repos.items() if c in p2s and any(is_this_skill(p) for p in r["paths"])]:
        if not any(id_cls(c["an"], c["ae"]) == "self" for c in p2s[common]["commits"]):   # installed, and nothing the user has worked on
            del repos[common], p1s[common], p2s[common]
    owned = gh_info.pop("_owned", None)
    for slug in list(owned or {}) if left_rules else []:   # their repositories on GitHub that have no copy here
        r = next((r for r in left_rules if r.takes({"names": [slug.split("/", 1)[1]], "folders": [], "remotes": ["github.com/" + slug]})), None)
        if r:
            del owned[slug]
            if not any("github.com/" + slug in p["remotes"] for p in left_known):
                left_known.append({"asked": r.asked, "names": [], "folders": [], "remotes": ["github.com/" + slug]})

    # ---- repo records
    repo_ids = {}
    repo_recs = []
    for common, r in sorted(repos.items()):
        p = p1s.get(common, {})
        rid = h(common, 10)
        repo_ids[common] = rid
        g = uf.f(common)
        num = g in numeric_groups
        paths = sorted(r["paths"])
        if paths:
            name = os.path.basename(paths[0])
        elif r["kind"] == "bundle":
            name = os.path.basename(r["bundle"])[:-len(".bundle")]
            if name.lower() in ("repository", "repo", "backup", "bundle", "git", "all", "full", "mirror"):
                name = os.path.basename(os.path.dirname(r["bundle"]))
            name = re.sub(r"[-_.]?(\d{8}(T\d{6}Z?)?|\d{4}-\d{2}-\d{2})$", "", name) or name
            name = re.sub(r"[-_](final|backup|archive|freeze|snapshot)$", "", name, flags=re.I) or name
        else:
            name = os.path.basename(common.rstrip("/"))
            name = name[:-4] if name.endswith(".git") else name
        on_external = (paths[0] if paths else r.get("bundle", common)).startswith("/Volumes/")
        rec = {"id": rid, "name": name, "kind": r["kind"], "numeric_only": num,
               "location": "external" if on_external else ("home" if (paths[0] if paths else common).startswith(home) else "other"),
               "origin": "explicit" if r.get("explicit") else ("backup" if on_external or r["kind"] == "bundle" else "live"),
               "worktrees": r.get("worktrees", 0), "worktrees_prunable": r.get("worktrees_prunable", 0),
               "ok": p.get("ok", False), "error": p.get("error"),
               "ref_classes": p.get("ref_classes"), "default_ref_class": (p.get("default_ref") or "").split("/")[1] if p.get("default_ref") else None,
               "remotes": sorted(set(v for v in (p.get("remotes") or {}).values() if v)) if not num else
               ["(numeric-only)"] * len(p.get("remotes") or {}),
               "roots_default": [x[:12] for x in p.get("roots_default", [])],
               "project_key": h(g, 10)}
        if not num:
            rec["path"] = paths[0] if paths else (r.get("bundle") or common)
            rec["folders"] = paths or [rec["path"]]
        p2 = p2s.get(common)
        if p2:
            rec["counts"] = p2["counts"]
            rec["net_head"] = p2["net_head"]
            rec["tags"] = p2["tags"]
            rec["anomalies"] = p2["anomalies"]
            if "stack" in p2:
                rec["stack"] = p2["stack"]
            rec["launch"] = sorted(set(p2.get("launch", [])) | ({lab for x in paths for f_, lab in HOST_LINKS
                                                                 if os.path.exists(os.path.join(x, f_))} if not num else set()))
        repo_recs.append(rec)

    # ---- unique commits, dedupe by sha then by rewrite signature
    BUCKET_RANK = {"default": 0, "branch": 1, "archive": 2, "tool": 3, "unreachable": 4, "stash": 5}
    uniq = {}
    observations = 0
    for common, p2 in p2s.items():
        rid = repo_ids[common]
        num = uf.f(common) in numeric_groups
        for c in p2["commits"]:
            observations += 1
            u = uniq.get(c["sha"])
            if u:
                u["repos"].append(rid)
                if BUCKET_RANK[c["bucket"]] < BUCKET_RANK[u["bucket"]]:
                    u["bucket"] = c["bucket"]
                    u["repo"] = rid
                u["numeric_only"] = u["numeric_only"] or num
                continue
            ad = parse_iso(c["ad"])
            cd = parse_iso(c["cd"])
            files = []
            sig_parts = []
            for path, a, d, renamed, new in c["files"]:
                cls, lang = classify(path, a, d)
                files.append([ph(path), kept_ext(path), cls, lang, a, d, 1 if new else 0])
                sig_parts.append("%s,%s,%s" % (a, d, path))
            aclass = id_cls(c["an"], c["ae"])
            cclass = id_cls(c["cn"], c["ce"])
            if GITHUB_WEB_RE.search(c["ce"]) or c["cn"] == "GitHub":
                cclass = "github-web"
            agents, models, tkeys = set(), set(), collections.Counter()
            if aclass.startswith("agent:"):
                agents.add(aclass[6:])
            if cclass.startswith("agent:"):
                agents.add(cclass[6:])
            for t in (c.get("trailers") or "").split("\x03"):
                if ":" not in t:
                    continue
                k, v = t.split(":", 1)
                k = k.strip()
                kl = k.lower()
                if not TRAILER_KEY_RE.match(k):
                    continue
                tkeys[kl if kl in AGENT_TRAILER_KEYS or kl in ("signed-off-by", "refs", "fixes", "closes",
                                                                "reviewed-by", "change-id") else "other"] += 1
                if kl in AGENT_TRAILER_KEYS:
                    who = re.match(r"\s*(.*?)\s*<([^>]*)>", v) if kl == "co-authored-by" else None
                    a_ = (agent_identity(*who.groups()) if who else agent_of(v)) or ("claude" if kl == "claude-session" else ("codex" if kl == "codex-session" else None))
                    if a_:
                        agents.add(a_)
                        m = MODEL_RE.search(v)
                        if m and kl not in ("claude-session", "codex-session", "session"):
                            models.add(re.sub(r"\s+", " ", m.group(1)).strip()[:32])
            subj = c.get("subject")
            cc = None
            if subj is not None:
                m = CC_RE.match(subj)
                if m:
                    t = m.group(1).lower()
                    cc = t if t in CC_TYPES else "other-prefix"
            sig = None
            if len(c["parents"]) <= 1:
                sig = hashlib.sha1(("%s|%s|%s|%s" % (c["ae"], c["ad"], subj or "",
                                                       ";".join(sorted(sig_parts)))).encode("utf-8", "replace")).hexdigest()[:16]
            ng_a = sum((f_[4] or 0) for f_ in files if f_[2] != "generated")
            ng_d = sum((f_[5] or 0) for f_ in files if f_[2] != "generated")
            bulk = ng_a >= BULK_ADDED or ng_a + ng_d >= BULK_CHURN or sum(f_[6] for f_ in files) >= BULK_CREATED
            uniq[c["sha"]] = {
                "sha": c["sha"], "repo": rid, "repos": [rid], "bucket": c["bucket"], "numeric_only": num,
                "np": len(c["parents"]), "merge": len(c["parents"]) > 1,
                "ae": h(c["ae"]), "aid": aclass, "cid": cclass,
                "ad": c["ad"], "cd": c["cd"], "tz": tz_minutes(ad) if ad else None,
                "subj_len": len(subj) if subj is not None else None, "cc": cc,
                "tr": dict(tkeys) if tkeys else None, "ai": sorted(agents) or None, "ai_models": sorted(models) or None,
                "files": files, "sig": sig, "bulk": True if bulk else None,
                "skills": skills_in([(f_[0], f_[4]) for f_, g_ in zip(c["files"], files) if g_[2] != "generated" or INSTALLED_RE.search(f_[0])]),
            }
    # numeric-only purge (a commit seen in any numeric-only group loses subject-derived fields)
    for u in uniq.values():
        if u["numeric_only"]:
            u["subj_len"] = None
            u["cc"] = None
            u["tr"] = None
            u["ai_models"] = None
            u["skills"] = None
    # rewritten duplicates
    by_sig = collections.defaultdict(list)
    for u in uniq.values():
        if u["sig"] and u["files"]:
            by_sig[u["sig"]].append(u)
    rw_dups = 0
    for sig, lst in by_sig.items():
        if len(lst) < 2:
            continue
        lst.sort(key=lambda x: (BUCKET_RANK[x["bucket"]], x["cd"] or ""))
        for x in lst[1:]:
            x["rw_dup_of"] = lst[0]["sha"]
            rw_dups += 1

    # project-level self-dominance (for medium: agent-authored commits count when user owns the repo)
    proj_of_repo = {repo_ids[c]: h(uf.f(c), 10) for c in repos}
    proj_self = collections.Counter()
    proj_total = collections.Counter()
    proj_mine = collections.Counter()  # own commits inside the window
    outside = set()
    for u in uniq.values():
        pk = proj_of_repo.get(u["repo"])
        proj_total[pk] += 1
        if not in_window(u["ad"]):
            outside.add(u["sha"])
        if u["aid"] == "self":
            proj_self[pk] += 1
            proj_mine[pk] += u["sha"] not in outside
        u["proj"] = pk

    def user_dominant(pk):
        return proj_total[pk] and proj_self[pk] / proj_total[pk] >= 0.5

    # ---- write commits
    with atomic_open(os.path.join(args.out, "git.commits.jsonl.gz")) as f:
        for u in sorted(uniq.values(), key=lambda x: x["ad"] or ""):
            o = {k: v for k, v in u.items() if v is not None and k not in ("sig",)}
            o["sig"] = u["sig"]
            f.write(json.dumps(o, ensure_ascii=False, separators=(",", ":")) + "\n")

    # ---- tiers
    def in_tier(u, tier):
        if u["sha"] in outside:
            return False
        if tier == "conservative":
            return (u["bucket"] == "default" and u["aid"] == "self" and not u["merge"] and not u.get("rw_dup_of"))
        if tier == "medium":
            if u["bucket"] not in ("default", "branch", "archive") or u["merge"] or u.get("rw_dup_of"):
                return False
            return u["aid"] == "self" or (u["aid"].startswith("agent:") and user_dominant(u["proj"]))
        if tier == "aggressive":
            if u["bucket"] == "stash":
                return False
            return u["aid"] == "self" or (u["aid"].startswith("agent:") and user_dominant(u["proj"]))
        if tier == "all_authors":   # context only: every author, but only in projects the user committed to
            return (u["bucket"] in ("default", "branch", "archive") and not u["merge"] and not u.get("rw_dup_of")
                    and proj_self[u["proj"]] > 0)
        return False

    proj_name = {}
    for rec in repo_recs:
        pk = rec["project_key"]
        # prefer live checkout name
        if pk not in proj_name or (rec["origin"] == "live" and rec["kind"] == "checkout"):
            proj_name[pk] = rec["name"]

    def local_date(u):
        d = parse_iso(u["ad"])
        return d.date() if d else None

    def summarize(tier, year_filter=None):
        S = {"commits": 0, "commits_merge": 0, "by_month": collections.Counter(), "by_year": collections.Counter(),
             "by_project": collections.Counter(), "lines": collections.Counter(), "by_class_added": collections.Counter(),
             "by_class_deleted": collections.Counter(), "lang_added": collections.Counter(),
             "lang_commits": collections.Counter(), "hour": collections.Counter(), "weekday": collections.Counter(),
             "ai_commits": 0, "ai_by_agent": collections.Counter(), "ai_by_month": collections.Counter(),
             "ai_models": collections.Counter(), "cc": collections.Counter(), "tz": collections.Counter(),
             "days": collections.Counter(), "day_lines": collections.Counter(), "week": collections.Counter(),
             "touched": set(), "created": set(), "first": None, "last": None, "proj_lines": collections.Counter(),
             "subj_len": [], "excluded_tz_web": 0, "bulk_commits": 0, "ai_unknown": 0, "by_bucket": collections.Counter(), "by_author_class": collections.Counter()}
        tz_days = collections.defaultdict(set)
        for u in uniq.values():
            if not in_tier(u, tier):
                continue
            d = parse_iso(u["ad"])
            if not d:
                continue
            if year_filter and d.year != year_filter:
                continue
            S["commits"] += 1
            S["by_bucket"][u["bucket"]] += 1
            S["by_author_class"][u["aid"].split(":")[0]] += 1
            if u["merge"]:
                S["commits_merge"] += 1
            mon = d.strftime("%Y-%m")
            S["by_month"][mon] += 1
            S["by_year"][d.year] += 1
            pn = proj_name.get(u["proj"], u["proj"])
            S["by_project"][pn] += 1
            iso = d.isocalendar()
            S["week"]["%d-W%02d" % (iso[0], iso[1])] += 1
            S["days"][d.date().isoformat()] += 1
            web = u["cid"] == "github-web" or u["aid"].startswith("agent:") and u.get("tz") == 0
            if not web:
                S["hour"][d.hour] += 1
                S["weekday"][d.strftime("%a")] += 1
                S["tz"][u["tz"]] += 1
                tz_days[d.date().isoformat()].add(u["tz"])
            else:
                S["excluded_tz_web"] += 1
            if S["first"] is None or u["ad"] < S["first"]["ad"]:
                S["first"] = {"ad": u["ad"], "project": pn}
            if S["last"] is None or u["ad"] > S["last"]["ad"]:
                S["last"] = {"ad": u["ad"], "project": pn}
            if u["numeric_only"] and not u.get("ai"):
                S["ai_unknown"] += 1   # trailers not read for numeric-only projects
            if u.get("ai"):
                S["ai_commits"] += 1
                S["ai_by_month"][mon] += 1
                for a in u["ai"]:
                    S["ai_by_agent"][a] += 1
            for m in u.get("ai_models") or []:
                S["ai_models"][m] += 1
            if u.get("cc"):
                S["cc"][u["cc"]] += 1
            elif u.get("subj_len") is not None:
                S["cc"]["(none)"] += 1
            if u.get("subj_len") is not None:
                S["subj_len"].append(u["subj_len"])
            langs = set()
            dl = 0
            if u.get("bulk"):
                S["bulk_commits"] += 1
            for fph, ext, cls, lang, a, dd, new in u["files"]:
                a0, d0 = a or 0, dd or 0
                S["lines"]["added_raw"] += a0
                S["lines"]["deleted_raw"] += d0
                S["by_class_added"][cls] += a0
                S["by_class_deleted"][cls] += d0
                key = u["proj"] + ":" + fph
                S["touched"].add(key)
                if new:
                    S["created"].add(key)
                if cls != "generated":
                    S["lines"]["added"] += a0
                    S["lines"]["deleted"] += d0
                    if not u.get("bulk"):
                        r = min(a0, d0)
                        S["lines"]["added_nobulk"] += a0
                        S["lines"]["deleted_nobulk"] += d0
                        S["lines"]["replaced_nobulk"] += r
                        S["lines"]["pure_added_nobulk"] += a0 - r
                        S["lines"]["pure_deleted_nobulk"] += d0 - r
                        if cls in ("source", "test"):
                            S["lines"]["code_added_nobulk"] += a0
                            S["lines"]["code_deleted_nobulk"] += d0
                            S["lines"]["code_replaced_nobulk"] += r
                    dl += a0 + d0
                    S["proj_lines"][pn] += a0
                    if lang and cls in ("source", "test"):
                        S["lang_added"][lang] += a0
                        langs.add(lang)
            S["day_lines"][d.date().isoformat()] += dl
            for l in langs:
                S["lang_commits"][l] += 1
        # streaks
        days = sorted(dt.date.fromisoformat(x) for x in S["days"])
        best = cur = 0
        best_end = None
        prev = None
        for dday in days:
            cur = cur + 1 if prev and (dday - prev).days == 1 else 1
            if cur > best:
                best, best_end = cur, dday
            prev = dday
        travel = {k: sorted(v) for k, v in tz_days.items() if len(v) > 1}
        tz_by_month = collections.defaultdict(collections.Counter)
        for k, v in tz_days.items():
            for z in v:
                tz_by_month[k[:7]][z] += 1
        subj = sorted(S["subj_len"])
        out = {
            "commits": S["commits"], "merges_included": S["commits_merge"],
            "by_bucket": dict(S["by_bucket"]), "by_author_class": dict(S["by_author_class"]),
            "by_year": dict(sorted(S["by_year"].items())), "by_month": dict(sorted(S["by_month"].items())),
            "by_project": dict(S["by_project"].most_common()),
            "lines": dict(S["lines"]), "bulk_commits": S["bulk_commits"],
            "lines_by_class": {c: {"added": S["by_class_added"][c], "deleted": S["by_class_deleted"][c]} for c in CLASSES},
            "files_touched": len(S["touched"]), "files_created": len(S["created"]),
            "languages_added_lines": dict(S["lang_added"].most_common(25)),
            "languages_commits": dict(S["lang_commits"].most_common(25)),
            "hour_hist_local": {str(k): S["hour"][k] for k in range(24)},
            "weekday_hist_local": dict(S["weekday"]),
            "tz_offsets_minutes": {str(k): v for k, v in sorted(S["tz"].items())},
            "tz_by_month": {k: {str(z): n for z, n in v.items()} for k, v in sorted(tz_by_month.items())},
            "days_with_multiple_tz": len(travel), "multi_tz_days_sample": dict(list(sorted(travel.items()))[-20:]),
            "excluded_from_hour_tz": S["excluded_tz_web"],
            "ai_coauthored_commits": S["ai_commits"],
            "ai_share": round(S["ai_commits"] / (S["commits"] - S["ai_unknown"]), 4) if S["commits"] > S["ai_unknown"] else None,
            "ai_share_denominator_excludes_numeric_only": S["ai_unknown"],
            "ai_by_agent": dict(S["ai_by_agent"].most_common()),
            "ai_by_month": {m: {"ai": S["ai_by_month"][m], "all": S["by_month"][m],
                                "share": round(S["ai_by_month"][m] / S["by_month"][m], 3)} for m in sorted(S["by_month"])},
            "ai_models_in_trailers": dict(S["ai_models"].most_common(30)),
            "conventional_commit_types": dict(S["cc"].most_common()),
            "subject_length_median": subj[len(subj) // 2] if subj else None,
            "active_days": len(days), "longest_streak_days": best,
            "longest_streak_end": best_end.isoformat() if best_end else None,
            "biggest_day_commits": max(S["days"].items(), key=lambda kv: kv[1]) if S["days"] else None,
            "biggest_day_lines": max(S["day_lines"].items(), key=lambda kv: kv[1]) if S["day_lines"] else None,
            "biggest_week_commits": max(S["week"].items(), key=lambda kv: kv[1]) if S["week"] else None,
            "biggest_month_commits": max(S["by_month"].items(), key=lambda kv: kv[1]) if S["by_month"] else None,
            "first_commit": S["first"], "last_commit": S["last"],
            "lines_added_by_project": dict(S["proj_lines"].most_common()),
        }
        return out

    summary = {"generated_at": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
               "collector_version": VERSION, "year": year,
               "tier_definitions": {
                   "conservative": "user-authored (self identity), reachable from each repo's default branch "
                                   "(local+origin), non-merge, deduped by sha and rewritten-duplicate signature; "
                                   "lines exclude generated/vendored/binary/data/assets",
                   "medium": "conservative + commits only on other branches, remote-tracking refs, tags and "
                             "archive/backup refs (not tool snapshot refs) + commits authored by an AI-agent "
                             "identity in projects where the user authored >=50% of commits; still non-merge, deduped",
                   "aggressive": "medium + tool snapshot refs (refs/codex/*, stash tops, notes...) + unreachable "
                                 "(reflog-only/dangling) commits + merges + rewritten duplicates; lines also "
                                 "reported raw (lines.added_raw) incl. generated/vendored",
                   "all_authors": "every author (team repos included), default+branch+archive refs, non-merge, deduped; "
                                  "context only, never a user headline",
                   "modified_lines_formula": "replaced = sum over (commit,file) of min(added, deleted); "
                                             "pure_added = added - replaced; pure_deleted = deleted - replaced",
               },
               "tiers": {}, "tiers_year": {}}
    for tier in ("conservative", "medium", "aggressive", "all_authors"):
        summary["tiers"][tier] = summarize(tier)
        summary["tiers_year"][tier] = summarize(tier, year)

    def headline(T):
        c, m, a = T["conservative"], T["medium"], T["aggressive"]
        L = lambda t, k: t["lines"].get(k, 0)
        return {
            "conservative": {"commits": c["commits"], "lines_added": L(c, "code_added_nobulk"),
                             "lines_deleted": L(c, "code_deleted_nobulk"), "lines_modified": L(c, "code_replaced_nobulk"),
                             "active_days": c["active_days"], "ai_share": c["ai_share"],
                             "lines_scope": "source+test files only, bulk commits excluded"},
            "medium": {"commits": m["commits"], "lines_added": L(m, "added_nobulk"), "lines_deleted": L(m, "deleted_nobulk"),
                       "lines_modified": L(m, "replaced_nobulk"), "active_days": m["active_days"], "ai_share": m["ai_share"],
                       "lines_scope": "all non-generated files (source/test/docs/config/data/other), bulk commits excluded"},
            "aggressive": {"commits": a["commits"], "lines_added": L(a, "added_raw"), "lines_deleted": L(a, "deleted_raw"),
                           "lines_modified": None, "active_days": a["active_days"], "ai_share": a["ai_share"],
                           "lines_scope": "every file incl. generated/vendored/lockfiles/data, bulk commits included"},
        }
    summary["headline_all_time"] = headline(summary["tiers"])
    summary["headline_year"] = headline(summary["tiers_year"])
    summary["tier_definitions"]["bulk_commit"] = ("non-generated added >= %d, or added+deleted >= %d, or files created >= %d"
                                                  % (BULK_ADDED, BULK_CHURN, BULK_CREATED))

    # ---- projects
    proj = {}
    for rec in repo_recs:
        pk = rec["project_key"]
        P = proj.setdefault(pk, {"project_key": pk, "name": proj_name.get(pk), "repos": [], "kinds": set(),
                                 "origins": set(), "numeric_only": rec["numeric_only"], "remotes": set(),
                                 "worktrees": 0, "tags": 0, "version_tags": 0, "deploy": set(), "launch": set(), "stack": collections.Counter(),
                                 "frameworks": collections.Counter(), "net_head": None})
        P["repos"].append(rec["id"])
        P["kinds"].add(rec["kind"])
        P["origins"].add(rec["origin"])
        P["remotes"].update(r for r in rec.get("remotes", []) if r != "(numeric-only)")
        P["worktrees"] = max(P["worktrees"], rec.get("worktrees", 0))
        if rec.get("tags"):
            P["tags"] = max(P["tags"], rec["tags"]["count"])
            P["version_tags"] = max(P["version_tags"], rec["tags"]["version_like"])
        st = rec.get("stack") or {}
        P["deploy"].update(st.get("deploy", []))
        P["launch"].update(rec.get("launch") or [])
        P["stack"].update(st.get("labels", {}).keys())
        P["frameworks"].update(st.get("frameworks", {}).keys())
        nh = rec.get("net_head")
        if nh and (P["net_head"] is None or (rec["origin"] == "live" and sum(nh["lines_by_class"].values()) > 0)):
            P["net_head"] = nh
    pcommits = collections.defaultdict(list)
    for u in uniq.values():
        pcommits[u["proj"]].append(u)
    # which of the user's own GitHub repositories is which local project: by remote (renames followed),
    # then by a shared head commit, then by name for local projects that have no remote at all
    def flat(x):
        return re.sub(r"[^a-z0-9]", "", (x or "").lower())
    own_repos = {k: r for k, r in (owned or {}).items() if not r["isFork"] and not r["isEmpty"]}
    slug_proj, how = {}, {}
    mem_remotes = collections.defaultdict(set)
    for common, p in p1s.items():
        for rem in (p.get("remotes") or {}).values():
            if rem and not rem.startswith("local:"):
                mem_remotes[h(uf.f(common), 10)].add((gh_by_remote.get(rem) or {}).get("_slug") or rem.split("github.com/", 1)[-1])
    for pk, rems in mem_remotes.items():
        for x in rems:
            if x in own_repos:
                slug_proj.setdefault(x, pk)
                how[x] = "remote"
    no_remote = {}
    for rec in repo_recs:
        if not mem_remotes.get(rec["project_key"]) and proj_mine[rec["project_key"]]:
            for n in (rec["name"], proj_name.get(rec["project_key"])):
                if flat(n):
                    no_remote.setdefault(flat(n), rec["project_key"])
    for slug, r in own_repos.items():
        if slug in slug_proj:
            continue
        if r["head"] in uniq:
            slug_proj[slug], how[slug] = uniq[r["head"]]["proj"], "head commit"
        elif flat(slug.split("/", 1)[1]) in no_remote:
            slug_proj[slug], how[slug] = no_remote[flat(slug.split("/", 1)[1])], "name"
    gh_of_proj = collections.defaultdict(list)
    for slug, pk in slug_proj.items():
        gh_of_proj[pk].append(own_repos[slug])

    projects_out = []
    empty_projects = 0
    for pk, P in proj.items():
        cs = pcommits.get(pk, [])
        mine = [u for u in cs if in_tier(u, "medium")]
        allc = [u for u in cs if in_tier(u, "all_authors")]
        def span(lst):
            ds = sorted(u["ad"] for u in lst if u["ad"])
            return (ds[0], ds[-1]) if ds else (None, None)
        f_me, l_me = span(mine)
        f_all, l_all = span(allc)
        last_any = l_all or l_me
        days_idle = max(0, (now - parse_iso(last_any)).days) if last_any else None
        ghs = [gh_by_remote[r] for r in P["remotes"] if r in gh_by_remote]
        gh_rel = sum(g.get("releases", 0) for g in ghs)
        gh_arch = any(g.get("isArchived") for g in ghs)
        added = sum((a or 0) for u in mine for (_, _, cls, _, a, _, _) in u["files"] if cls != "generated")
        deleted = sum((d or 0) for u in mine for (_, _, cls, _, _, d, _) in u["files"] if cls != "generated")
        self_share = (proj_self[pk] / proj_total[pk]) if proj_total[pk] else 0
        live = "live" in P["origins"] or "explicit" in P["origins"]
        ev = {"commits_user_medium": len(mine), "commits_all_authors": len(allc), "self_share": round(self_share, 3),
              "first_user_commit": f_me, "last_user_commit": l_me, "first_commit_any": f_all, "last_commit_any": l_all,
              "days_since_last_commit": days_idle, "active_days_user": len({u["ad"][:10] for u in mine}),
              "tags": P["tags"], "version_tags": P["version_tags"], "github_releases": gh_rel,
              "github_archived": gh_arch, "deploy_config": sorted(P["deploy"]), "has_remote": bool(P["remotes"]),
              "github": [{k: v for k, v in g.items() if not k.startswith("_")} for g in ghs] if not P["numeric_only"] else None,
              "live_checkout": live, "copies": sorted(P["kinds"]), "origins": sorted(P["origins"])}
        if not proj_total[pk]:
            status, why = "empty/unreadable", "no commits read"
            empty_projects += 1
            continue
        elif self_share == 0 and proj_self[pk] == 0:
            status, why = "third-party", "no commit by a self identity"
        elif gh_arch:
            status, why = "archived/closed", "GitHub repo archived"
        elif not live:
            status, why = "archived/closed", "only present in backups/bundles (no live checkout)"
        elif len(mine) < 10 and not (gh_rel or P["version_tags"]):
            status, why = "experiment", "<10 user commits and no release"
        elif gh_rel or P["version_tags"]:
            status, why = "shipped/released", "GitHub releases=%d, version tags=%d" % (gh_rel, P["version_tags"])
        elif days_idle is not None and days_idle <= 30:
            status, why = "active", "last commit %d days ago" % days_idle
        elif days_idle is not None and days_idle <= 90:
            status, why = "paused", "last commit %d days ago" % days_idle
        else:
            status, why = "dormant/abandoned", "last commit %s days ago, no release" % days_idle
        # someone else's repository is a project of yours once you have really worked in it, not after one patch
        foreign = bool(mem_remotes.get(pk)) and not gh_of_proj.get(pk) and not any(g.get("owner_is_user") for g in ghs)
        yours = bool(gh_of_proj.get(pk) or (proj_mine[pk] and (not foreign or proj_mine[pk] >= 10 or self_share >= .1)))
        signs = set(P["launch"])
        for g in gh_of_proj.get(pk, []):
            signs |= g["signs"]
        for g in ghs:
            for k, lab in (("releases", "GitHub release"), ("has_deployment", "GitHub deployment"), ("has_homepage", "Homepage"), ("has_pages", "GitHub Pages")):
                if g.get(k):
                    signs.add(lab)
        if P["version_tags"]:
            signs.add("Version tag")
        activity = None if days_idle is None else ("active" if days_idle <= 30 else "paused" if days_idle <= 90 else "dormant")
        out = {"project_key": pk, "name": P["name"], "yours": yours,
               "launched": bool(signs), "launch_signs": sorted(signs), "own_github_repos": len(gh_of_proj.get(pk, [])),
               "status": status, "status_reason": why, "activity": activity,
               "deployable": bool(P["deploy"]), "numeric_only": P["numeric_only"], "repos": P["repos"],
               "worktrees": P["worktrees"], "remote_hosts": sorted({r.split("/")[0] for r in P["remotes"]}),
               "lines_added_user": added, "lines_deleted_user": deleted,
               "lines_added_user_nobulk": sum((a or 0) for u in mine if not u.get("bulk")
                                              for (_, _, cls, _, a, _, _) in u["files"] if cls != "generated"),
               "bulk_commits_user": sum(1 for u in mine if u.get("bulk")),
               "ai_share_user": (round(sum(1 for u in mine if u.get("ai")) / len(mine), 3)
                                 if mine and not P["numeric_only"] else None),
               "net_loc_head": P["net_head"], "evidence": ev}
        if not P["numeric_only"]:
            out["remotes"] = sorted(P["remotes"])
            out["stack"] = sorted(P["stack"])
            out["frameworks"] = sorted(P["frameworks"])
        projects_out.append(out)
    projects_out.sort(key=lambda x: -(x["evidence"]["commits_user_medium"]))

    # own GitHub repositories with no local copy: projects too, kept under a hashed name
    def touched_in_window(r):
        made, pushed = parse_iso(r["createdAt"] or ""), parse_iso(r["pushedAt"] or "")
        hi = (made.date().isoformat() <= until if isinstance(until, str) else made <= until) if until is not None and made else True
        lo = (pushed.date().isoformat() >= since if isinstance(since, str) else pushed >= since) if since is not None and pushed else True
        return hi and lo
    known = {p["project_key"] for p in projects_out}
    remote_only = {k: r for k, r in own_repos.items() if slug_proj.get(k) not in known and touched_in_window(r)}
    need_tree = [k for k, r in remote_only.items() if not r["signs"]]
    tree_failed = 0
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as ex:
        for k, found in zip(need_tree, ex.map(gh_tree_signs, need_tree)):
            tree_failed += found is None
            remote_only[k]["signs"] |= found or set()
    gh_projects = [{"project_key": "gh:" + h(k, 10), "yours": True, "status": "github-only", "launched": bool(r["signs"]),
                    "launch_signs": sorted(r["signs"]), "own_github_repos": 1, "remotes": ["github.com/" + k], "visibility": r["visibility"], "createdAt": r["createdAt"],
                    "pushedAt": r["pushedAt"], "isArchived": r["isArchived"]} for k, r in sorted(remote_only.items())]
    mine_all = [p for p in projects_out if p["yours"]] + gh_projects
    gh_name = {"gh:" + h(k, 10): k.split("/", 1)[1] for k in remote_only}  # in memory only
    own_name = {pk: slug.split("/", 1)[1] for slug, pk in slug_proj.items()}
    for p in mine_all:  # what the user calls it; stays in the private data folder with the other names
        p["label"] = gh_name.get(p["project_key"]) or own_name.get(p["project_key"]) or p.get("name")
    products_n, launched_n = count_products([(p["label"], p["project_key"], p["launched"]) for p in mine_all], confirmed)
    projects_total = {
        "total": products_n, "launched": launched_n, "explorations": products_n - launched_n,
        "repositories": len(mine_all), "launched_repositories": sum(1 for p in mine_all if p["launched"]),
        "with_local_copy": len(mine_all) - len(gh_projects), "github_only": len(gh_projects),
        "own_github_repos": len(own_repos) if owned is not None else None,
        "matched_by": dict(collections.Counter(how[k] for k in slug_proj)),
        "launch_signs": dict(collections.Counter(x for p in mine_all for x in p["launch_signs"]).most_common()),
        "trees_unreadable": tree_failed}

    # ---- tarballs
    tar_out = [list_tarball(t, args.tar_list_max_bytes) for t in tarballs]

    # ---- stack totals
    stack_tot = collections.Counter()
    fw_tot = collections.Counter()
    for p in projects_out:
        if p["status"] in ("third-party", "empty/unreadable"):
            continue
        stack_tot.update(p.get("stack", []))
        fw_tot.update(p.get("frameworks", []))
    summary["stacks_projects"] = dict(stack_tot.most_common())
    summary["frameworks_projects"] = dict(fw_tot.most_common())
    summary["projects"] = projects_total
    if gh_info.get("authenticated"):
        first = summary["tiers"]["medium"]["first_commit"]
        prs = gh_pull_requests(since if since is not None else parse_iso(first["ad"]) if first else None, until)
        if prs:
            summary["pull_requests"] = prs
    summary["window"] = {"since": args.since, "until": args.until}
    summary["project_status_counts"] = dict(collections.Counter(p["status"] for p in projects_out))
    net_tot = collections.Counter()
    for p in projects_out:
        if p["status"] in ("third-party", "empty/unreadable") or not p["net_loc_head"]:
            continue
        for k, v in p["net_loc_head"]["lines_by_class"].items():
            net_tot[k] += v
    summary["net_loc_head_all_user_projects"] = dict(net_tot)
    summary["github"] = dict(gh_info)
    if owned is not None:
        items_ = list(owned.values())
        summary["github"]["owned_repos"] = {
            "count": len(items_), "non_fork": len(own_repos), "created_in_year": sum(1 for i in items_ if (i["createdAt"] or "")[:4] == str(year)),
            "pushed_in_year": sum(1 for i in items_ if (i["pushedAt"] or "")[:4] == str(year)),
            "archived": sum(1 for i in items_ if i["isArchived"]), "forks": sum(1 for i in items_ if i["isFork"]),
            "private": sum(1 for i in items_ if i["visibility"] == "PRIVATE"),
            "stars_total": sum(i["stargazerCount"] or 0 for i in items_)}

    # ---- dedup stats
    bucket_counts = collections.Counter(u["bucket"] for u in uniq.values())
    meta = {
        "collector": "collect_git.py", "version": VERSION, "generated_at": summary["generated_at"],
        "runtime_seconds": round((dt.datetime.now() - t0).total_seconds(), 1),
        "scan_roots": len(roots), "max_depth": args.max_depth,
        "repos_physical": len(repos), "repos_by_kind": dict(collections.Counter(r["kind"] for r in repos.values())),
        "orphan_worktrees": len(orphans), "bundles_found": len(bundles), "bundles_imported": len(bundle_map),
        "tarballs_found": len(tarballs), "projects": len(projects_out), "empty_projects_dropped": empty_projects,
        "orphan_worktrees_by_main_repo": dict(collections.Counter(o.get("main_repo_name") or "?" for o in orphans)),
        "numeric_only_projects": len(numeric_groups),
        "dedup": {"commit_observations_raw": observations, "unique_shas": len(uniq),
                  "cross_repo_duplicate_observations": observations - len(uniq),
                  "rewritten_duplicates": rw_dups, "unique_after_rewrite_dedup": len(uniq) - rw_dups,
                  "rewrite_signature": "sha1(author_email|author_date_with_tz|subject|sorted(added,deleted,path))[:16]; "
                                       "numeric-only repos omit subject; merges excluded"},
        "buckets": dict(bucket_counts),
        "identity": {"self_emails": len(self_emails), "self_email_hashes": sorted(h(e) for e in self_emails),
                     "detection_evidence": id_evidence,
                     "author_classes_all_commits": dict(collections.Counter(u["aid"] for u in uniq.values())),
                     "committer_classes_all_commits": dict(collections.Counter(u["cid"] for u in uniq.values()))},
        "coverage": {"first_commit": min((u["ad"] for u in uniq.values() if u["ad"]), default=None),
                     "last_commit": max((u["ad"] for u in uniq.values() if u["ad"]), default=None)},
        "anomalies": anomalies,
        "tool_ref_prefixes": tool_prefixes,
        "notes": [
            "Counts are per-commit numstat deltas (not cumulative). Merge commits carry no numstat (git default), "
            "so their lines are never double counted.",
            "net_loc_head = git diff --numstat <empty-tree> <default-branch>: lines present at HEAD by all authors; "
            "user-attributed surviving lines (blame) are NOT computed.",
            "Squash-merged PR branches: branch commits + the squash commit both exist; conservative tier (default "
            "branch only) avoids double count, medium may include both.",
            "Hour/timezone stats use the author-date offset as recorded; commits committed by GitHub web or "
            "authored by agents at +00:00 are excluded from hour/tz evidence.",
        ],
    }
    with open(os.path.join(args.out, "git.repos.json"), "w") as f:
        json.dump(repo_recs + [{"kind": "orphan-worktree", "gitdir_hash": o["gitdir_hash"],
                                "main_repo_name": o.get("main_repo_name"),
                                "origin_hash": h(o["origin"], 8)} for o in orphans], f, ensure_ascii=False, indent=1)
    if left_rules:
        with open(os.path.join(args.out, "git.left_out.json"), "w") as f:
            json.dump(left_known, f, ensure_ascii=False, indent=1)
    with open(os.path.join(args.out, "git.projects.json"), "w") as f:
        json.dump(projects_out + gh_projects, f, ensure_ascii=False, indent=1, default=list)
    with open(os.path.join(args.out, "git.summary.json"), "w") as f:
        json.dump(summary, f, ensure_ascii=False, indent=1, default=list)
    with open(os.path.join(args.out, "git.meta.json"), "w") as f:
        json.dump(meta, f, ensure_ascii=False, indent=1, default=list)
    with open(os.path.join(args.out, "git.tarballs.json"), "w") as f:
        json.dump(tar_out, f, ensure_ascii=False, indent=1)
    print(json.dumps({"repos": len(repos), "projects": len(mine_all), "launched": launched_n, "unique_commits": len(uniq),
                      "runtime_s": meta["runtime_seconds"]}))


if __name__ == "__main__":
    main()
