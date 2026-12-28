#!/usr/bin/env python3
"""Turns LaTeX projects into PDFs for Scriptandria.

Speaks the part of the LaTeX-on-HTTP interface the studio uses (POST /builds/sync), so the
studio only has to change the address. Needs nothing but Python's standard library.

The documents come from strangers. Every run therefore happens in its own bubblewrap sandbox:
no network, no view of the server's files or of other runs, limits on time, memory and disk.
Nothing about a document or a visitor is logged or kept.
"""

import base64
import binascii
import ipaddress
import json
import os
import select
import shutil
import signal
import socket
import stat
import subprocess
import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


def number(name: str, default: int) -> int:
    return int(os.environ.get(name, default))


MB = 1024 * 1024
PORT = number("PORT", 8090)
ORIGINS = set(os.environ.get("ORIGINS", "https://latexmo5.lovable.app").split())
JOBS = os.environ.get("JOBS_DIR", tempfile.gettempdir())
FONT_CACHE = os.environ.get("FONT_CACHE", "/var/cache/latex-pdf")

RUNNING = number("MAX_RUNNING", 2)
"""Documents typeset at the same time: one per processor core."""
ADMITTED = RUNNING + number("MAX_WAITING", 6)
PER_VISITOR = number("MAX_PER_VISITOR", 2)
"""Requests one visitor may have open at the same time."""
BURST = number("BURST", 20)
REFILL_SECONDS = number("REFILL_SECONDS", 10)
"""A visitor may make BURST PDFs in a row, then one more every REFILL_SECONDS."""
TIME_LIMIT = number("TIME_LIMIT", 120)
QUEUE_LIMIT = number("QUEUE_LIMIT", 90)
UPLOAD_LIMIT = number("UPLOAD_LIMIT_MB", 50) * MB
UPLOAD_SECONDS = 60
FOLDER_LIMIT = number("FOLDER_LIMIT_MB", 200) * MB
MEMORY_LIMIT = number("MEMORY_LIMIT_MB", 2048) * MB
MAX_FILES = 1000
LOG_LIMIT = 2 * MB

JOB = "__main_document__"
"""The studio knows the main file by this name (MAIN_JOB in src/services/latex-log.ts)."""
COMPILERS = {"pdflatex": "-pdf", "xelatex": "-pdfxe", "lualatex": "-pdflua"}


class Refused(Exception):
    def __init__(self, status: int, error: str, log: str = ""):
        super().__init__(error)
        self.status, self.error, self.log = status, error, log


class Gone(Exception):
    """The visitor cancelled."""


class Gate:
    """Decides who may start: a total limit, and limits per visitor kept in memory only."""

    def __init__(self) -> None:
        self.lock = threading.Lock()
        self.open: dict[str, int] = {}
        self.budget: dict[str, tuple[float, float]] = {}

    def enter(self, visitor: str) -> None:
        now = time.monotonic()
        with self.lock:
            full = BURST * REFILL_SECONDS
            self.budget = {k: v for k, v in self.budget.items() if now - v[1] < full}
            left, since = self.budget.get(visitor, (float(BURST), now))
            left = min(BURST, left + (now - since) / REFILL_SECONDS)
            if left < 1 or self.open.get(visitor, 0) >= PER_VISITOR:
                raise Refused(429, "too_many_requests")
            if sum(self.open.values()) >= ADMITTED:
                raise Refused(503, "busy")
            self.budget[visitor] = (left - 1, now)
            self.open[visitor] = self.open.get(visitor, 0) + 1

    def leave(self, visitor: str) -> None:
        with self.lock:
            self.open[visitor] -= 1
            if not self.open[visitor]:
                del self.open[visitor]


gate = Gate()
slots = threading.BoundedSemaphore(RUNNING)


def visitor_of(address: str) -> str:
    """One home or office has a whole /64 of IPv6 addresses, so that counts as one visitor."""
    try:
        ip = ipaddress.ip_address(address.strip())
    except ValueError:
        return "unknown"
    return str(ipaddress.ip_network(f"{ip}/64", strict=False)) if ip.version == 6 else str(ip)


def safe_path(value: object) -> str:
    if not isinstance(value, str) or not value or len(value) > 500:
        raise Refused(400, "invalid_path")
    parts = value.split("/")
    if any(p in ("", ".", "..") or len(p.encode("utf-8", "replace")) > 250 for p in parts):
        raise Refused(400, "invalid_path")
    if any(ord(c) < 32 or c in "\\\x7f" for c in value):
        raise Refused(400, "invalid_path")
    return value


def read_request(body: bytes) -> tuple[str, bool, dict[str, bytes]]:
    """Checks a request: the LaTeX program, whether to stop at the first error, the files."""
    try:
        request = json.loads(body)
        compiler, resources = request["compiler"], request["resources"]
        if compiler not in COMPILERS or not 0 < len(resources) <= MAX_FILES:
            raise Refused(400, "invalid_request")
        options = request.get("options") or {}
        halt = (options.get("compiler") or {}).get("halt_on_error") is True
        files: dict[str, bytes] = {}
        for item in resources:
            path = f"{JOB}.tex" if item.get("main") else safe_path(item["path"])
            if path in files:
                raise Refused(400, "invalid_path")
            if "content" in item:
                files[path] = item["content"].encode("utf-8", "replace")
            else:
                files[path] = base64.b64decode(item["file"], validate=True)
    except (ValueError, KeyError, TypeError, AttributeError, RecursionError, binascii.Error):
        raise Refused(400, "invalid_request") from None
    if f"{JOB}.tex" not in files:
        raise Refused(400, "no_main_file")
    return compiler, halt, files


def write_files(folder: str, files: dict[str, bytes]) -> None:
    try:
        for path, data in files.items():
            target = Path(folder, path)
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)
    except (FileExistsError, NotADirectoryError, IsADirectoryError):
        raise Refused(400, "invalid_path") from None


def sandbox(folder: str, command: list[str]) -> list[str]:
    """The command inside a room that holds LaTeX, the project and nothing else."""
    limits = [
        "prlimit",
        f"--as={MEMORY_LIMIT}",
        f"--cpu={TIME_LIMIT}",
        f"--fsize={FOLDER_LIMIT // 2}",
        "--nproc=256",
        "--nofile=1024",
        "--core=0",
        "--",
    ]
    view = ["--ro-bind", "/usr", "/usr"]
    for link in ("bin", "sbin", "lib", "lib64"):
        view += ["--symlink", f"usr/{link}", f"/{link}"]
    for path in (
        "/etc/alternatives",
        "/etc/fonts",
        "/etc/ghostscript",
        "/etc/ld.so.cache",
        "/etc/paperspecs",
        "/etc/papersize",
        "/etc/texmf",
        "/var/cache/fontconfig",
        "/var/lib/ghostscript",
        "/var/lib/texmf",
    ):
        view += ["--ro-bind-try", path, path]
    view += ["--ro-bind-try", FONT_CACHE, "/fonts"]
    environment = {
        "PATH": "/usr/bin:/bin",
        "HOME": "/tmp",
        "LANG": "C.UTF-8",
        "TEXMFHOME": "/tmp/texmf",
        "TEXMFVAR": "/tmp/texmf-var",
        "TEXMFCONFIG": "/tmp/texmf-config",
        # Newer LuaTeX versions write outside the project only below TEXMFVAR.
        "TEXMFCACHE": "/tmp/texmf-var",
        # Only the few helpers TeX Live itself trusts may be started, for example for EPS figures.
        "shell_escape": "p",
        # LuaLaTeX from 2025 on cannot read its own data with the strict setting "p". What a
        # document must not read is not in the sandbox in the first place.
        "openin_any": "a",
        "openout_any": "p",
    }
    return [
        *limits,
        "bwrap",
        "--unshare-all",
        "--unshare-user",
        "--disable-userns",
        "--die-with-parent",
        "--new-session",
        "--cap-drop",
        "ALL",
        "--clearenv",
        *(part for name, value in environment.items() for part in ("--setenv", name, value)),
        *view,
        "--proc",
        "/proc",
        "--dev",
        "/dev",
        "--size",
        str(FOLDER_LIMIT),
        "--tmpfs",
        "/tmp",
        "--bind",
        folder,
        "/work",
        "--chdir",
        "/work",
        "--",
        *command,
    ]


def folder_size(folder: str) -> int:
    total = 0
    for root, folders, names in os.walk(folder):
        total += 4096 * len(folders)
        for name in names:
            try:
                total += max(4096, os.lstat(os.path.join(root, name)).st_size)
            except OSError:
                pass
    return total


def read_result(folder: str, name: str, limit: int, tail: bool = False) -> bytes | None:
    """Reads a file the document made. It may be a trap, such as a link to somewhere else."""
    try:
        handle = os.open(
            os.path.join(folder, name), os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK | os.O_CLOEXEC
        )
    except OSError:
        return None
    with os.fdopen(handle, "rb") as file:
        info = os.fstat(handle)
        if not stat.S_ISREG(info.st_mode) or (info.st_size > limit and not tail):
            return None
        if info.st_size > limit:
            file.seek(-limit, os.SEEK_END)
        return file.read(limit)


def remove(folder: str) -> None:
    def unlock(action, path, _error):
        try:
            os.chmod(os.path.dirname(path), 0o700)
            if not os.path.islink(path):
                os.chmod(path, 0o700)
            if action in (os.unlink, os.rmdir):
                action(path)
            else:
                shutil.rmtree(path, ignore_errors=True)
        except OSError:
            pass

    shutil.rmtree(folder, onerror=unlock)


def typeset(folder: str, compiler: str, halt: bool, cancelled=lambda: False) -> bytes:
    on_error = "-halt-on-error" if halt else "-f"
    command = ["latexmk", "-norc", COMPILERS[compiler], "-interaction=nonstopmode", on_error]
    command.append(f"{JOB}.tex")
    if compiler == "lualatex":
        # LuaLaTeX only accepts its prepared font list in a folder it may write to. Making the
        # list anew would take ten seconds for every document.
        command = ["sh", "-c", 'cp -r /fonts /tmp/texmf-var; exec "$@"', "sh", *command]
    process = subprocess.Popen(
        sandbox(folder, command),
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        start_new_session=True,
    )
    deadline = time.monotonic() + TIME_LIMIT
    stopped = None
    try:
        while stopped is None:
            try:
                process.wait(0.25)
                break
            except subprocess.TimeoutExpired:
                if cancelled():
                    raise Gone from None
                if time.monotonic() > deadline:
                    stopped = Refused(504, "time_limit")
                elif folder_size(folder) > FOLDER_LIMIT:
                    stopped = Refused(413, "too_much_output")
    finally:
        try:
            os.killpg(process.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
        process.wait()
    log = (read_result(folder, f"{JOB}.log", LOG_LIMIT, tail=True) or b"").decode("utf-8", "replace")
    if stopped:
        stopped.log = log
        raise stopped
    pdf = read_result(folder, f"{JOB}.pdf", FOLDER_LIMIT)
    if not pdf or not pdf.startswith(b"%PDF-"):
        raise Refused(400, "no_pdf", log)
    return pdf


class Handler(BaseHTTPRequestHandler):
    server_version = "latex-pdf"
    sys_version = ""
    timeout = 20

    def log_message(self, *_args) -> None:
        """No addresses and no paths in the log; see `note`."""

    def note(self, status: int, started: float) -> None:
        print(f"{status} {time.monotonic() - started:.1f}s", flush=True)

    def answer(self, status: int, kind: str, body: bytes) -> None:
        self.send_response(status)
        origin = self.headers.get("Origin", "")
        if origin in ORIGINS:
            self.send_header("Access-Control-Allow-Origin", origin)
        self.send_header("Vary", "Origin")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        if self.command == "OPTIONS":
            self.send_header("Access-Control-Allow-Methods", "POST")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Access-Control-Max-Age", "86400")
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def answer_json(self, status: int, value: dict) -> None:
        self.answer(status, "application/json", json.dumps(value).encode())

    def do_OPTIONS(self) -> None:
        self.answer(204 if self.headers.get("Origin") in ORIGINS else 403, "text/plain", b"")

    def do_GET(self) -> None:
        if self.path == "/health":
            self.answer(200, "text/plain", b"ok\n")
        else:
            self.answer_json(404, {"error": "not_found"})

    def do_POST(self) -> None:
        started = time.monotonic()
        self.close_connection = True
        try:
            pdf = self.build()
        except Refused as reason:
            status = reason.status
            answer = {"error": reason.error}
            if reason.log:
                answer["log_files"] = {f"{JOB}.log": reason.log}
            self.finish_with(lambda: self.answer_json(status, answer))
        except (Gone, OSError) as error:
            status = 499 if isinstance(error, (Gone, ConnectionError, TimeoutError)) else 500
            if status == 500:
                self.finish_with(lambda: self.answer_json(500, {"error": "server_error"}))
        else:
            status = 200
            self.finish_with(lambda: self.answer(200, "application/pdf", pdf))
        self.note(status, started)

    @staticmethod
    def finish_with(send) -> None:
        try:
            send()
        except OSError:
            pass

    def build(self) -> bytes:
        if self.path != "/builds/sync":
            raise Refused(404, "not_found")
        # Any program can claim an origin. This only keeps other websites from using the service.
        if self.headers.get("Origin") not in ORIGINS:
            raise Refused(403, "origin_not_allowed")
        try:
            size = int(self.headers.get("Content-Length", ""))
        except ValueError:
            raise Refused(411, "length_required") from None
        if not 0 < size <= UPLOAD_LIMIT:
            raise Refused(413, "too_large")
        # The web server in front sets the last entry itself; earlier ones could be invented.
        forwarded = self.headers.get("X-Forwarded-For", self.client_address[0])
        visitor = visitor_of(forwarded.split(",")[-1])
        gate.enter(visitor)
        folder = None
        try:
            compiler, halt, files = read_request(self.read_body(size))
            folder = tempfile.mkdtemp(prefix="job-", dir=JOBS)
            write_files(folder, files)
            del files
            self.wait_for_slot()
            try:
                return typeset(folder, compiler, halt, self.left)
            finally:
                slots.release()
        finally:
            if folder:
                remove(folder)
            gate.leave(visitor)

    def read_body(self, size: int) -> bytes:
        deadline = time.monotonic() + UPLOAD_SECONDS
        parts = []
        while size:
            if time.monotonic() > deadline:
                raise Refused(408, "upload_too_slow")
            part = self.rfile.read1(min(size, MB))
            if not part:
                raise Gone
            parts.append(part)
            size -= len(part)
        return b"".join(parts)

    def wait_for_slot(self) -> None:
        deadline = time.monotonic() + QUEUE_LIMIT
        while not slots.acquire(timeout=0.5):
            if self.left():
                raise Gone
            if time.monotonic() > deadline:
                raise Refused(503, "busy")

    def left(self) -> bool:
        """Whether the visitor closed the connection."""
        try:
            readable, _, _ = select.select([self.connection], [], [], 0)
            return bool(readable) and not self.connection.recv(1, socket.MSG_PEEK)
        except OSError:
            return True


class Server(ThreadingHTTPServer):
    daemon_threads = True

    def handle_error(self, _request, _address) -> None:
        print(f"error: {sys.exc_info()[0].__name__}", flush=True)


if __name__ == "__main__":
    Server(("127.0.0.1", PORT), Handler).serve_forever()
