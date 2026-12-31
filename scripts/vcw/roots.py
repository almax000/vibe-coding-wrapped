"""Small helpers shared by the collectors: where to look, and how to write a result."""
from __future__ import annotations

import contextlib
import gzip
import os
import re

SKIP = {".git", "node_modules", "__pycache__", ".venv", "venv", ".Trash", "Caches", "site-packages"}


@contextlib.contextmanager
def atomic_open(path, gz=True):
    """Write to a temporary name and rename on success, so a crash never leaves half a file."""
    tmp = path + ".tmp"
    f = gzip.open(tmp, "wt", encoding="utf-8") if gz else open(tmp, "w", encoding="utf-8")
    try:
        with f:
            yield f
    except BaseException:
        with contextlib.suppress(OSError):
            os.remove(tmp)
        raise
    os.replace(tmp, path)


def ext_of(path):
    """The ending of a file name and nothing else of it: "" when there is none (notes, .npmrc), or when it is longer than an ending is or has more in it than letters and digits, because then it may well say something."""
    name = re.split(r"[/\\]", path)[-1] if isinstance(path, str) else ""
    end = name.rsplit(".", 1)[1].lower() if "." in name.strip(".") else ""
    return end if re.fullmatch(r"[a-z0-9]{1,12}", end) else ""


def unique(paths):
    seen, out = set(), []
    for p in paths:
        r = os.path.realpath(p)
        if r not in seen:
            seen.add(r)
            out.append(p)
    return out


def db_uri(path, extra=""):
    from urllib.parse import quote
    return "file:%s?mode=ro%s" % (quote(os.path.abspath(path)), extra)


def find_dirs(extra, names, is_home, depth=7):
    """Tool folders inside the extra roots: the root itself when is_home(root) is true, or any folder
    below it called one of `names`. Other tools' folders are never returned."""
    out = []
    for root in extra:
        root = os.path.abspath(os.path.expanduser(root))
        if os.path.basename(root) in names or (os.path.isdir(root) and is_home(root)):
            out.append(root)
            continue
        for dp, dns, _ in os.walk(root):
            hits = [d for d in dns if d in names]
            out += [os.path.join(dp, d) for d in hits]
            deep = dp[len(root):].count(os.sep) >= depth
            dns[:] = [] if deep else [d for d in dns if d not in SKIP and d not in hits]
    return out
