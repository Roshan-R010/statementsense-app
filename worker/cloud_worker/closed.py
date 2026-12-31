"""The closed box around the process that opens strangers' files. If a file takes that process over, it still has no
network, sees only programs and its own folder, and nothing of it is left running for the next person's file.

Linux only: on another system `close` does nothing. If the box cannot be closed on Linux, nothing is read.
Try it: python -m cloud_worker.closed
"""
from __future__ import annotations

import ctypes
import os
import signal
import socket
import stat
import sys
import tempfile
from pathlib import Path

LINUX = sys.platform == "linux"
MB = 2**20
CPU_SECONDS, LARGEST_FILE = 600, 200 * MB

# Landlock: what a folder may be used for (linux/landlock.h). The number is how many of them each version knows
READ, WRITE = 1 | 4 | 8, 2 | 16384
KNOWN = {1: 13, 2: 14, 3: 15, 4: 15}  # 5 and later: 16
PROGRAMS = ("/usr", "/bin", "/sbin", "/lib", "/lib64", "/etc", "/proc", "/sys", "/dev", "/var/cache/fontconfig")

# seccomp: architecture, socket, and what is refused altogether: connect, ptrace, reading or writing another process,
# taking its open files, and io_uring, which would go around these rules
CALLS = {"x86_64": (0xC000003E, 41, (42, 101, 310, 311, 438, 425)), "aarch64": (0xC00000B7, 198, (203, 117, 270, 271, 438, 425))}


def close(folder: Path) -> None:
    """From here on this process, and all it starts, can write only in `folder`."""
    if not LINUX:
        return
    import resource
    os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", str(Path.home() / ".cache/ms-playwright"))
    os.environ["HOME"] = os.environ["TMPDIR"] = str(folder)
    tempfile.tempdir = None
    for what, most in ((resource.RLIMIT_CPU, CPU_SECONDS), (resource.RLIMIT_FSIZE, LARGEST_FILE), (resource.RLIMIT_CORE, 0)):
        resource.setrlimit(what, (most, most))
    libc = ctypes.CDLL(None, use_errno=True)
    libc.syscall.restype = ctypes.c_long
    _prctl(libc, 38, 1)  # PR_SET_NO_NEW_PRIVS
    # Where our own programs are. Python also lists the folder it was started in, which can be any: never that one, and
    # never a folder that holds the box itself
    here = os.path.realpath(os.getcwd())
    ours = [str(Path(__file__).resolve().parents[1]), sys.prefix, sys.base_prefix, os.environ["PLAYWRIGHT_BROWSERS_PATH"],
            *(p for p in sys.path if p and os.path.realpath(p) != here)]
    ours = [p for p in ours if not folder.resolve().is_relative_to(os.path.realpath(p))]
    _close_files(libc, [*PROGRAMS, *ours], folder)
    _close_network(libc)


def _prctl(libc, *args: int) -> None:
    if libc.prctl(*[ctypes.c_ulong(a) for a in (*args, 0, 0, 0, 0)[:5]]):
        raise OSError(ctypes.get_errno(), "prctl")


def _close_files(libc, readable: list[str], folder: Path) -> None:
    class Rule(ctypes.Structure):
        _pack_ = 1
        _fields_ = [("allowed", ctypes.c_uint64), ("fd", ctypes.c_int32)]

    def call(number: int, *args) -> int:
        got = libc.syscall(ctypes.c_long(number), *args)
        if got < 0:
            raise OSError(ctypes.get_errno(), "landlock")
        return got

    version = call(444, None, ctypes.c_size_t(0), ctypes.c_uint32(1))
    everything = 2 ** KNOWN.get(version, 16) - 1
    # files; from version 4: no TCP; from version 6: no signals to, or hidden sockets of, processes outside
    handled = (ctypes.c_uint64 * 3)(everything, 3 if version >= 4 else 0, 3 if version >= 6 else 0)
    size = 24 if version >= 6 else 16 if version >= 4 else 8
    rules = call(444, ctypes.byref(handled), ctypes.c_size_t(size), ctypes.c_uint32(0))

    def allow(path: str, what: int) -> None:
        try:
            fd = os.open(path, os.O_PATH | os.O_CLOEXEC)
        except (FileNotFoundError, NotADirectoryError, PermissionError):  # not there, or closed to us already
            return
        try:
            if not stat.S_ISDIR(os.fstat(fd).st_mode):
                what &= 1 | 2 | 4 | 16384 | 32768  # the others are for folders
            call(445, ctypes.c_int(rules), ctypes.c_int(1), ctypes.byref(Rule(what & everything, fd)), ctypes.c_uint32(0))
        finally:
            os.close(fd)

    for path in dict.fromkeys(readable):
        allow(path, READ)
    allow("/dev/null", READ | WRITE)
    allow(str(folder), everything)
    call(446, ctypes.c_int(rules), ctypes.c_uint32(0))
    os.close(rules)


def _close_network(libc) -> None:
    class Step(ctypes.Structure):
        _fields_ = [("code", ctypes.c_ushort), ("jt", ctypes.c_ubyte), ("jf", ctypes.c_ubyte), ("k", ctypes.c_uint)]

    class Program(ctypes.Structure):
        _fields_ = [("len", ctypes.c_ushort), ("steps", ctypes.POINTER(Step))]

    arch, make_socket, refused = CALLS[os.uname().machine]
    load, equal, at_least, answer = 0x20, 0x15, 0x35, 0x06
    kill, allow, refuse = 0x80000000, 0x7FFF0000, 0x00050000 | 1  # EPERM
    steps = [Step(load, 0, 0, 4), Step(equal, 1, 0, arch), Step(answer, 0, 0, kill),
             Step(load, 0, 0, 0), Step(at_least, 0, 1, 0x40000000), Step(answer, 0, 0, refuse)]
    for number in refused:
        steps += [Step(equal, 0, 1, number), Step(answer, 0, 0, refuse)]
    # A socket only between programs on this computer: the browser is steered through those
    steps += [Step(equal, 0, 3, make_socket), Step(load, 0, 0, 16), Step(equal, 1, 0, socket.AF_UNIX), Step(answer, 0, 0, refuse),
              Step(answer, 0, 0, allow)]
    program = Program(len(steps), (Step * len(steps))(*steps))
    _prctl(libc, 22, 2, ctypes.addressof(program))  # PR_SET_SECCOMP, for every process it starts too


# ---------------------------------------------------------------- the worker's side

def read_plain(path: Path, most: int = 100 * MB) -> bytes:
    """A file made in the box. Never through a link or a pipe that a taken-over process put in its place."""
    fd = os.open(path, os.O_RDONLY | getattr(os, "O_BINARY", 0) | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_NONBLOCK", 0))
    with open(fd, "rb") as f:
        if not stat.S_ISREG(os.fstat(fd).st_mode):
            raise OSError("not a plain file")
        data = f.read(most + 1)
    if len(data) > most:
        raise OSError("too big")
    return data


def used(folder: Path) -> int:
    total = 0
    for where, _, names in os.walk(folder):
        for name in names:
            try:
                total += os.lstat(os.path.join(where, name)).st_size
            except OSError:
                pass
    return total


def children() -> set[int]:
    """Processes started by us, or left to us by one that ended."""
    found = set()
    if LINUX:
        for entry in os.listdir("/proc"):
            if entry.isdigit():
                try:
                    if int(Path("/proc", entry, "stat").read_text().rpartition(")")[2].split()[1]) == os.getpid():
                        found.add(int(entry))
                except (OSError, ValueError):
                    pass
    return found


def adopt() -> set[int]:
    """Processes that outlive the one that started them come to us, however they hide. Returns those there already."""
    if LINUX:
        _prctl(ctypes.CDLL(None, use_errno=True), 36, 1)  # PR_SET_CHILD_SUBREAPER
    return children()


def nothing_left(before: set[int]) -> None:
    for _ in range(1000):  # each that ends can leave us its own children
        if not (left := children() - before):
            return
        for pid in left:
            try:
                os.kill(pid, signal.SIGKILL)
                os.waitpid(pid, 0)
            except (ProcessLookupError, ChildProcessError):
                pass
    raise RuntimeError("the reading did not stop")


def try_it() -> None:
    with tempfile.TemporaryDirectory(prefix="closed-") as tmp:
        outside = Path(tmp, "outside.txt")
        outside.write_text("secret")
        folder = Path(tmp, "job")
        folder.mkdir()
        if not (pid := os.fork()):
            wrong = 1
            try:
                close(folder)
                wrong = _tries(folder, outside)
            finally:
                os._exit(wrong)
        if os.waitpid(pid, 0)[1]:
            raise SystemExit("STOP: the box around strangers' files does not close on this computer")


def _tries(folder: Path, outside: Path) -> int:
    def connect():
        socket.socket(socket.AF_UNIX).connect("/run/dbus/system_bus_socket")

    wrong = 0
    for name, attempt in {"the internet": lambda: socket.socket(socket.AF_INET), "the internet (IPv6)": lambda: socket.socket(socket.AF_INET6),
                          "another program": connect, "reading outside": outside.read_text, "writing outside": lambda: outside.write_text("x"),
                          "looking outside": lambda: os.listdir(outside.parent)}.items():
        try:
            attempt()
        except PermissionError:
            continue
        except OSError as e:
            print(f"{name}: {e}", file=sys.stderr)
        print(f"NOT closed: {name}", file=sys.stderr, flush=True)
        wrong = 1
    (folder / "inside.txt").write_text("x")
    return wrong


if __name__ == "__main__":
    if not LINUX:
        raise SystemExit("There is no box on this system, only on Linux.")
    try_it()
    print("    ok: no internet, no other program, no other folder")
