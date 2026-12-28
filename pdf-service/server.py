#!/usr/bin/env python3
"""Turns LaTeX projects into PDFs for Scriptandria.

Speaks the part of the LaTeX-on-HTTP interface the studio uses (POST /builds/sync), so the
studio only has to change the address. What only this service can do is asked for in `options`:

  texlive   the year of an installed TeX Live, see GET /info
  cache     a secret of the project; intermediate files then make the next run faster
  before    the resources of an older state; the PDF then shows the differences (latexdiff)
  result    "bundle" answers with JSON: the PDF, its SyncTeX record and the log

The documents come from strangers, and LaTeX may start programs here (shell escape), which
minted, svg, TikZ and knitr need. Every document therefore counts as a hostile program and runs
in its own bubblewrap sandbox: no network, no view of the server's files or of other runs, no
dangerous system calls, limits on time, memory, processes and disk. Nothing about a document or
a visitor is logged; only the intermediate files stay in memory for a while.
"""

import base64
import binascii
import errno
import hashlib
import ipaddress
import json
import os
import re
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
from collections import OrderedDict
from collections.abc import Callable, Iterator
from dataclasses import dataclass, field
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import seccomp  # Debian and Ubuntu: python3-seccomp


def number(name: str, default: int) -> int:
    return int(os.environ.get(name, default))


MB = 1024 * 1024
PORT = number("PORT", 8090)
ORIGINS = set(os.environ.get("ORIGINS", "https://latexmo5.lovable.app").split())
JOBS = os.environ.get("JOBS_DIR", tempfile.gettempdir())
FONT_CACHE = os.environ.get("FONT_CACHE", "/var/cache/latex-pdf")
TEXLIVE = os.environ.get("TEXLIVE_DIR", "/opt/texlive")
"""Further TeX Live versions, one folder per year; the one of the system is always there."""
CGROUPS = os.environ.get("CGROUPS") == "yes"
"""Whether systemd lets the service limit memory and processes per document."""

RUNNING = number("MAX_RUNNING", 2)
"""Documents typeset at the same time: one per processor core."""
ADMITTED = RUNNING + number("MAX_WAITING", 6)
PER_VISITOR = number("MAX_PER_VISITOR", 2)
"""Requests one visitor may have open at the same time."""
BURST = number("BURST", 20)
REFILL_SECONDS = number("REFILL_SECONDS", 10)
"""A visitor may make BURST PDFs in a row, then one more every REFILL_SECONDS."""
TIME_LIMIT = number("TIME_LIMIT", 240)
QUEUE_LIMIT = number("QUEUE_LIMIT", 45)
"""Browsers give up after 5 minutes without an answer, so both together stay below that."""
UPLOAD_LIMIT = number("UPLOAD_LIMIT_MB", 50) * MB
UPLOAD_SECONDS = 60
FOLDER_LIMIT = number("FOLDER_LIMIT_MB", 200) * MB
MEMORY_LIMIT = number("MEMORY_LIMIT_MB", 2048) * MB
PROCESS_LIMIT = number("PROCESS_LIMIT", 200)
JOB_MEMORY = number("JOB_MEMORY_MB", 1400) * MB
"""For all programs and files of one document together, when CGROUPS is on."""
CACHE_LIMIT = number("CACHE_LIMIT_MB", 256) * MB
CACHE_PROJECT = number("CACHE_PROJECT_MB", 32) * MB
CACHE_SECONDS = number("CACHE_MINUTES", 30) * 60
MAX_FILES = 1000
LOG_LIMIT = 2 * MB

JOB = "__main_document__"
"""The studio knows the main file by this name (MAIN_JOB in src/services/latex-log.ts)."""
COMPILERS = {"pdflatex": "-pdf", "xelatex": "-pdfxe", "lualatex": "-pdflua"}
BEFORE = "__before__"
"""The folder for the older state of a project while latexdiff compares the two."""
CHUNK = re.compile(rb"^<<.*>>=\s*$", re.MULTILINE)
"""R code for knitr."""


class Refused(Exception):
    def __init__(self, status: int, error: str, log: str = "", knitr: dict | None = None):
        super().__init__(error)
        self.status, self.error, self.log, self.knitr = status, error, log, knitr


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


@dataclass
class Task:
    """One checked request."""

    compiler: str
    files: dict[str, bytes]
    halt: bool = False
    texlive: str = ""
    """A year in TEXLIVE, or empty for the system's own version."""
    cache: str = ""
    before: dict[str, bytes] = field(default_factory=dict)
    bundle: bool = False


def read_resources(resources: list) -> dict[str, bytes]:
    if not 0 < len(resources) <= MAX_FILES:
        raise Refused(400, "invalid_request")
    files: dict[str, bytes] = {}
    for item in resources:
        path = f"{JOB}.tex" if item.get("main") else safe_path(item["path"])
        if path in files or path.split("/")[0] == BEFORE:
            raise Refused(400, "invalid_path")
        if "content" in item:
            files[path] = item["content"].encode("utf-8", "replace")
        else:
            files[path] = base64.b64decode(item["file"], validate=True)
    if f"{JOB}.tex" not in files:
        raise Refused(400, "no_main_file")
    return files


def read_request(body: bytes) -> Task:
    try:
        request = json.loads(body)
        options = request.get("options") or {}
        task = Task(request["compiler"], read_resources(request["resources"]))
        task.halt = (options.get("compiler") or {}).get("halt_on_error") is True
        task.bundle = options.get("result") == "bundle"
        task.texlive = options.get("texlive") or ""
        if options.get("before"):
            task.before = read_resources(options["before"])
        cache = options.get("cache") or ""
        if task.compiler not in COMPILERS or not re.fullmatch(r"([\w-]{32,128})?", cache, re.ASCII):
            raise Refused(400, "invalid_request")
    except (ValueError, KeyError, TypeError, AttributeError, RecursionError, binascii.Error):
        raise Refused(400, "invalid_request") from None
    if task.texlive == SYSTEM_TEXLIVE:
        task.texlive = ""
    if task.texlive and task.texlive not in texlive_years():
        raise Refused(400, "unknown_texlive")
    if cache and not task.before:
        # The secret itself is not kept, and every way to typeset has files of its own.
        way = f"{cache} {task.compiler} {task.texlive}"
        task.cache = hashlib.sha256(way.encode()).hexdigest()
    return task


def texlive_years() -> list[str]:
    """Installed besides the system's own version, newest first."""
    try:
        names = os.listdir(TEXLIVE)
    except OSError:
        return []
    return sorted(
        (n for n in names if re.fullmatch(r"20\d\d", n) and Path(TEXLIVE, n, ".complete").exists()),
        reverse=True,
    )


def system_texlive() -> str:
    try:
        text = subprocess.run(["pdftex", "--version"], capture_output=True, text=True).stdout
    except OSError:
        return ""
    found = re.search(r"TeX Live (20\d\d)", text)
    return found[1] if found else ""


SYSTEM_TEXLIVE = system_texlive()


def write_files(folder: str, files: dict[str, bytes]) -> None:
    try:
        for path, data in files.items():
            target = Path(folder, path)
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)
    except (FileExistsError, NotADirectoryError, IsADirectoryError):
        raise Refused(400, "invalid_path") from None


def system_call_filter() -> bytes:
    """What no LaTeX program needs, but attacks on the system kernel do."""
    allowed = seccomp.SyscallFilter(seccomp.ALLOW)
    refuse, absent = seccomp.ERRNO(errno.EPERM), seccomp.ERRNO(errno.ENOSYS)
    for name in (
        "acct add_key bpf chroot delete_module fanotify_init finit_module fsconfig fsmount fsopen "
        "fspick init_module io_uring_enter io_uring_register io_uring_setup ioperm iopl kcmp "
        "kexec_file_load kexec_load keyctl lookup_dcookie mbind migrate_pages mount mount_setattr "
        "move_mount move_pages name_to_handle_at open_by_handle_at open_tree perf_event_open "
        "personality pidfd_getfd pivot_root process_vm_readv process_vm_writev ptrace quotactl "
        "reboot request_key set_mempolicy setns swapoff swapon syslog umount2 unshare "
        "userfaultfd uselib vhangup"
    ).split():
        try:
            allowed.add_rule(refuse, name)
        except (RuntimeError, ValueError, OSError):
            pass  # not a system call of this processor
    # No new namespaces. clone3 hides its flags, and programs fall back to clone without it.
    allowed.add_rule(absent, "clone3")
    for flag in (0x10000000, 0x20000000, 0x40000000, 0x00020000, 0x02000000, 0x04000000, 0x08000000):
        allowed.add_rule(refuse, "clone", seccomp.Arg(0, seccomp.MASKED_EQ, flag, flag))
    for family in range(3, 46):
        if family != socket.AF_INET6:
            allowed.add_rule(refuse, "socket", seccomp.Arg(0, seccomp.EQ, family))
    with tempfile.TemporaryFile() as file:
        allowed.export_bpf(file)
        file.seek(0)
        return file.read()


FILTER = system_call_filter()


def sandbox(folder: str, command: list[str], filter_handle: int, texlive: str = "") -> list[str]:
    """The command inside a room that holds LaTeX, the project and nothing else."""
    fonts = os.path.join(FONT_CACHE, texlive or "system")
    programs = "/usr/bin:/bin"
    limits = [
        "prlimit",
        f"--as={MEMORY_LIMIT}",
        f"--cpu={TIME_LIMIT}",
        f"--fsize={FOLDER_LIMIT // 2}",
        f"--nproc={PROCESS_LIMIT * RUNNING + 100}",
        "--nofile=1024",
        "--core=0",
        "--",
    ]
    view = ["--ro-bind", "/usr", "/usr"]
    for link in ("bin", "sbin", "lib", "lib64"):
        view += ["--symlink", f"usr/{link}", f"/{link}"]
    for path in (
        "/etc/R",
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
    view += ["--ro-bind-try", fonts, "/fonts"]
    if texlive:
        tree = os.path.join(TEXLIVE, texlive)
        view += ["--ro-bind", tree, tree]
        programs = f"{tree}/bin/{os.uname().machine}-linux:{programs}"
    environment = {
        "PATH": programs,
        "HOME": "/tmp",
        "LANG": "C.UTF-8",
        "TEXMFHOME": "/tmp/texmf",
        "TEXMFVAR": "/tmp/texmf-var",
        "TEXMFCONFIG": "/tmp/texmf-config",
        # Newer LuaTeX versions write outside the project only below TEXMFVAR.
        "TEXMFCACHE": "/tmp/texmf-var",
        # minted, svg, TikZ and knitr start programs. The sandbox holds them all.
        "shell_escape": "t",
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
        "--seccomp",
        str(filter_handle),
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


def read_plain(name: str, limit: int, tail: bool = False, dir_fd: int | None = None) -> bytes | None:
    """Reads a file the document made. It may be a trap, such as a link to somewhere else."""
    flags = os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK | os.O_CLOEXEC
    try:
        handle = os.open(name, flags, dir_fd=dir_fd)
    except OSError:
        return None
    with os.fdopen(handle, "rb") as file:
        info = os.fstat(handle)
        if not stat.S_ISREG(info.st_mode) or (info.st_size > limit and not tail):
            return None
        if info.st_size > limit:
            file.seek(-limit, os.SEEK_END)
        return file.read(limit)


def read_result(folder: str, name: str, limit: int, tail: bool = False) -> bytes | None:
    return read_plain(os.path.join(folder, name), limit, tail)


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


class Cache:
    """Intermediate files of finished runs, in memory only and for a limited time."""

    def __init__(self) -> None:
        self.lock = threading.Lock()
        self.kept: OrderedDict[str, tuple[float, int, dict[str, bytes]]] = OrderedDict()

    def take(self, key: str) -> dict[str, bytes]:
        self.sweep()
        with self.lock:
            return self.kept[key][2] if key in self.kept else {}

    def drop(self, key: str) -> None:
        with self.lock:
            self.kept.pop(key, None)

    def keep(self, key: str, files: dict[str, bytes]) -> None:
        size = sum(len(data) + 200 for data in files.values())
        with self.lock:
            self.kept.pop(key, None)
            if size > CACHE_PROJECT:
                return
            self.kept[key] = (time.monotonic(), size, files)
            total = sum(entry[1] for entry in self.kept.values())
            while total > CACHE_LIMIT:
                total -= self.kept.popitem(last=False)[1][1]

    def sweep(self) -> None:
        oldest = time.monotonic() - CACHE_SECONDS
        with self.lock:
            while self.kept and next(iter(self.kept.values()))[0] < oldest:
                self.kept.popitem(last=False)

    def sweep_forever(self) -> None:
        while True:
            time.sleep(30)
            self.sweep()


cache = Cache()

KEEP = re.compile(
    rf"(^|/)[^/]+\.(aux|bbl|bcf|blg|run\.xml|toc|lof|lot|lol|loa|out|nav|snm|idx|ind|ilg|glo|gls|glg"
    rf"|acn|acr|alg|ist|xdy|thm|tdo|fdb_latexmk|fls|md5|dpth)$"
    rf"|^_minted[^/]*/|^svg-inkscape/|^cache/"
)
"""What makes the next run faster. Everything else is made anew."""
SVG = "svg-inkscape/"


def svg_state(files: dict[str, bytes]) -> bytes:
    """The svg package compares ages only, so its pictures count for exactly these sources."""
    state = hashlib.sha256()
    for path in sorted(path for path in files if path.lower().endswith(".svg")):
        state.update(path.encode() + b"\0" + hashlib.sha256(files[path]).digest())
    return state.digest()


def written_files(folder: str) -> Iterator[tuple[str, int, int]]:
    """Path, open folder and size of every plain file. Links are neither listed nor followed."""
    for root, _, names, handle in os.fwalk(folder, follow_symlinks=False):
        inside = os.path.relpath(root, folder)
        for name in names:
            try:
                info = os.stat(name, dir_fd=handle, follow_symlinks=False)
            except OSError:
                continue
            if stat.S_ISREG(info.st_mode):
                yield os.path.normpath(os.path.join(inside, name)), handle, info.st_size


def collect(folder: str, task: Task) -> dict[str, bytes]:
    """The intermediate files of a finished run, without those that belong to the project."""
    kept: dict[str, bytes] = {}
    pictures: dict[str, bytes] = {}
    size = 0
    for path, handle, length in written_files(folder):
        if path in task.files or size + length > CACHE_PROJECT or len(kept) > MAX_FILES * 5:
            continue
        # TikZ externalize: a picture is kept when its checksum is there too.
        picture = path.endswith(".pdf") and path != f"{JOB}.pdf"
        if not picture and not KEEP.search(path):
            continue
        try:
            path.encode()
        except UnicodeEncodeError:
            continue
        data = read_plain(os.path.basename(path), CACHE_PROJECT, dir_fd=handle)
        if data is not None:
            size += len(data)
            (pictures if picture and not KEEP.search(path) else kept)[path] = data
    kept.update((p, d) for p, d in pictures.items() if f"{p[:-4]}.md5" in kept)
    if any(path.startswith(SVG) for path in kept):
        kept[SVG + ".state"] = svg_state(task.files)
    return kept


def restore(folder: str, task: Task) -> None:
    files = cache.take(task.cache)
    same_svg = files.get(SVG + ".state") == svg_state(task.files)
    for path, data in files.items():
        if path in task.files or path == SVG + ".state":
            continue
        if path.startswith(SVG) and not same_svg:
            continue
        try:
            write_files(folder, {path: data})
        except Refused:
            pass  # a folder of the project has taken the name


@dataclass
class Result:
    pdf: bytes
    log: str
    synctex: bytes | None = None
    knitr: dict | None = None

    def bundle(self) -> dict:
        return {
            "pdf": base64.b64encode(self.pdf).decode(),
            "synctex": base64.b64encode(self.synctex).decode() if self.synctex else None,
            "log": self.log,
            **({"knitr": self.knitr} if self.knitr else {}),
        }


class Group:
    """A control group of the system kernel: limits a document as a whole and ends all of it."""

    root = ""

    @classmethod
    def prepare(cls) -> None:
        """systemd hands over the service's own group (Delegate=yes)."""
        own = Path("/proc/self/cgroup").read_text().strip().split("::", 1)[1]
        cls.root = f"/sys/fs/cgroup{own}"
        # A group with members of its own cannot limit groups below it.
        os.makedirs(f"{cls.root}/service", exist_ok=True)
        Path(cls.root, "service", "cgroup.procs").write_text(str(os.getpid()))
        Path(cls.root, "cgroup.subtree_control").write_text("+memory +pids")

    def __init__(self, name: str) -> None:
        self.path = f"{self.root}/{name}"

    def __enter__(self) -> list[str]:
        """What to put before a command, so that it starts inside the group."""
        if not self.root:
            return []
        os.mkdir(self.path)
        for limit, value in (
            ("memory.max", JOB_MEMORY),
            ("memory.oom.group", 1),
            ("pids.max", PROCESS_LIMIT),
        ):
            Path(self.path, limit).write_text(str(value))
        return ["sh", "-c", 'echo $$ > "$0" && exec "$@"', f"{self.path}/cgroup.procs"]

    def __exit__(self, *_error) -> None:
        if not self.root:
            return
        Path(self.path, "cgroup.kill").write_text("1")
        for _ in range(100):
            try:
                os.rmdir(self.path)
                return
            except OSError:
                time.sleep(0.05)
        print("error: a document could not be ended", flush=True)


KNIT = (
    "options(warn = 1); knitr::opts_knit$set(concordance = TRUE); "
    f"knitr::knit('{JOB}.Rnw', '{JOB}.tex', quiet = TRUE)"
)


def run(folder: str, task: Task, command: list[str], deadline: float, cancelled) -> int | None:
    """Runs one command in the sandbox and returns how it ended."""
    with os.fdopen(os.memfd_create("filter"), "wb") as filter_file:
        filter_file.write(FILTER)
        filter_file.flush()
        filter_file.seek(0)
        with Group(os.path.basename(folder)) as start:
            process = subprocess.Popen(
                [*start, *sandbox(folder, command, filter_file.fileno(), task.texlive)],
                stdin=subprocess.DEVNULL,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                start_new_session=True,
                pass_fds=[filter_file.fileno()],
            )
            try:
                while True:
                    try:
                        return process.wait(0.1)
                    except subprocess.TimeoutExpired:
                        if cancelled():
                            raise Gone from None
                        if time.monotonic() > deadline:
                            raise Refused(504, "time_limit") from None
                        if folder_size(folder) > FOLDER_LIMIT:
                            raise Refused(413, "too_much_output") from None
            finally:
                try:
                    os.killpg(process.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
                process.wait()


def helper_failed(folder: str, name: str) -> Refused:
    """A program before LaTeX gave up. Its last words look like an error in a TeX log."""
    said = (read_result(folder, "__helper__.txt", LOG_LIMIT, tail=True) or b"").decode("utf-8", "replace")
    lines = [line.strip() for line in said.splitlines() if line.strip()]
    start = next((i for i, line in enumerate(lines) if line.startswith("Error")), max(0, len(lines) - 3))
    return Refused(400, "no_pdf", f"! {name}: {' '.join(lines[start : start + 3])}\n\n{said}")


def knitr_lines(folder: str) -> dict | None:
    """The LaTeX knitr wrote, and for each of its lines the line of the source it comes from."""
    text = read_result(folder, f"{JOB}.tex", 10 * MB)
    notes = read_result(folder, f"{JOB}-concordance.tex", MB)
    if text is None or notes is None:
        return None
    found = re.search(rb"\.Rnw:(?:ofs \d+:)?%?\s*([\d\s%-]+)\}", notes)
    numbers = [int(n) for n in re.findall(rb"-?\d+", found[1])] if found else []
    if not numbers:
        return None
    line, lines = numbers[0], [numbers[0]]
    limit = text.count(b"\n") + 1
    for count, step in zip(numbers[1::2], numbers[2::2]):
        for _ in range(count):
            if len(lines) >= limit:
                break
            line += step
            lines.append(line)
    return {"tex": text.decode("utf-8", "replace"), "lines": lines}


def typeset(folder: str, task: Task, cancelled: Callable[[], bool] = lambda: False) -> Result:
    deadline = time.monotonic() + TIME_LIMIT
    write_files(folder, task.files)
    if task.cache:
        restore(folder, task)
        # Files of a run that fails or never ends must not spoil the next one.
        cache.drop(task.cache)

    def helper(name: str, command: str) -> None:
        shell = ["sh", "-c", f"exec 2> __helper__.txt; {command}"]
        if run(folder, task, shell, deadline, cancelled) != 0:
            raise helper_failed(folder, name)

    def knit(source: dict[str, bytes], inside: str) -> dict | None:
        if not CHUNK.search(source[f"{JOB}.tex"]):
            return None
        os.replace(f"{folder}/{inside}/{JOB}.tex", f"{folder}/{inside}/{JOB}.Rnw")
        script = KNIT.replace("$", "\\$")
        helper("knitr", f'cd {inside} && Rscript --vanilla -e "{script}"')
        return knitr_lines(folder) if inside == "." else None

    knitr = knit(task.files, ".")
    if task.before:
        write_files(folder, {f"{BEFORE}/{path}": data for path, data in task.before.items()})
        knit(task.before, BEFORE)
        helper(
            "latexdiff",
            f"latexdiff --flatten --encoding=utf8 {BEFORE}/{JOB}.tex {JOB}.tex > __diff__.tex"
            f" && mv __diff__.tex {JOB}.tex",
        )
        knitr = None  # its lines no longer fit

    command = ["latexmk", "-norc", COMPILERS[task.compiler], "-interaction=nonstopmode"]
    command += ["-synctex=1"] if task.bundle else []
    command += ["-shell-escape", "-halt-on-error" if task.halt else "-f", f"{JOB}.tex"]
    if task.compiler == "lualatex":
        # LuaLaTeX only accepts its prepared font list in a folder it may write to. Making the
        # list anew would take ten seconds for every document.
        command = ["sh", "-c", 'cp -r /fonts /tmp/texmf-var; exec "$@"', "sh", *command]

    def log() -> str:
        text = read_result(folder, f"{JOB}.log", LOG_LIMIT, tail=True) or b""
        return text.decode("utf-8", "replace")

    try:
        status = run(folder, task, command, deadline, cancelled)
    except Refused as reason:
        reason.log = log()
        raise
    pdf = read_result(folder, f"{JOB}.pdf", FOLDER_LIMIT)
    if not pdf or not pdf.startswith(b"%PDF-"):
        raise Refused(400, "no_pdf", log(), knitr)
    if task.cache and status == 0:
        cache.keep(task.cache, collect(folder, task))
    synctex = read_result(folder, f"{JOB}.synctex.gz", 50 * MB) if task.bundle else None
    return Result(pdf, log(), synctex, knitr)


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
        elif self.path == "/info":
            years = [year for year in (SYSTEM_TEXLIVE, *texlive_years()) if year]
            self.answer_json(200, {"texlive": sorted(set(years), reverse=True), "default": SYSTEM_TEXLIVE})
        else:
            self.answer_json(404, {"error": "not_found"})

    def do_POST(self) -> None:
        started = time.monotonic()
        self.close_connection = True
        try:
            task, result = self.build()
        except Refused as reason:
            status = reason.status
            answer: dict = {"error": reason.error}
            if reason.log:
                answer["log_files"] = {f"{JOB}.log": reason.log}
            if reason.knitr:
                answer["knitr"] = reason.knitr
            self.finish_with(lambda: self.answer_json(status, answer))
        except (Gone, OSError) as error:
            status = 499 if isinstance(error, (Gone, ConnectionError, TimeoutError)) else 500
            if status == 500:
                self.finish_with(lambda: self.answer_json(500, {"error": "server_error"}))
        else:
            status = 200
            if task.bundle:
                self.finish_with(lambda: self.answer_json(200, result.bundle()))
            else:
                self.finish_with(lambda: self.answer(200, "application/pdf", result.pdf))
        self.note(status, started)

    @staticmethod
    def finish_with(send) -> None:
        try:
            send()
        except OSError:
            pass

    def build(self) -> tuple[Task, Result]:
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
            task = read_request(self.read_body(size))
            folder = tempfile.mkdtemp(prefix="job-", dir=JOBS)
            self.wait_for_slot()
            try:
                return task, typeset(folder, task, self.left)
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
    if CGROUPS:
        Group.prepare()
    threading.Thread(target=cache.sweep_forever, daemon=True).start()
    Server(("127.0.0.1", PORT), Handler).serve_forever()
