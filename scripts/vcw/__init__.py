"""Vibe Coding Wrapped: local logs in, facts.json out.

When VCW_ONLY holds a list of folders, this process may open nothing else (interpreter and system
files aside). run.py --home sets it, so a run on a sample home cannot touch the real one, not even
through a symlink. VCW_TRACE names a file that receives every path opened, for the tests.
"""
import os as _os


def _install_guard():
    import sys
    import threading
    real = _os.path.realpath
    allowed = [real(p) for p in _os.environ["VCW_ONLY"].split(_os.pathsep) if p]
    system = [real(p) for p in (sys.prefix, sys.base_prefix, sys.exec_prefix, "/usr", "/lib", "/lib64", "/System", "/bin",
                                "/Library/Frameworks", "/Library/Developer", "/opt", "/etc", "/dev", "/proc", "/sys",
                                "/var/db/timezone", _os.environ.get("SystemRoot", "/usr"))]
    trace = _os.environ.get("VCW_TRACE")
    local = threading.local()

    def under(p, roots):
        return any(p == r or p.startswith(r.rstrip(_os.sep) + _os.sep) for r in roots)

    def hook(event, args):
        if event not in ("open", "os.listdir", "os.scandir", "sqlite3.connect") or getattr(local, "busy", False):
            return
        p = args[0] if args else None
        if p is None:
            p = "."
        if isinstance(p, bytes):
            p = _os.fsdecode(p)
        if not isinstance(p, str) or p in ("", ":memory:"):
            return
        if event == "sqlite3.connect" and p.startswith("file:"):
            from urllib.parse import unquote
            p = unquote(p[5:].split("?")[0])
        local.busy = True
        try:
            full = real(real(p))   # twice: when the system fails to answer once, realpath takes a link for a plain file
            if under(full, allowed):
                if trace:
                    with open(trace, "a", encoding="utf-8") as f:
                        f.write(event + "\t" + full + "\n")
                return
        finally:
            local.busy = False
        if not under(full, system):
            raise PermissionError(13, "outside the folders this run may read", p)

    sys.addaudithook(hook)


if _os.environ.get("VCW_ONLY"):
    _install_guard()
