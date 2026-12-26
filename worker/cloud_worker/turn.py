"""One heavy job at a time on this computer: the worker shares its server with the Telegram bot.

Whoever has HEAVY_LOCK's file locked is working. The bot locks the same file the same way
(Analyser: analyser/frontends/turn.py): change both together. The system frees it when a program ends or crashes.
"""
from __future__ import annotations

import os
import time
from collections.abc import Callable, Iterator
from contextlib import contextmanager

LOOK_EVERY = 1.0  # the bot looks more often, so it usually goes first
ALIVE_EVERY = 30

if os.name == "posix":
    import fcntl

    def take(fd: int) -> bool:
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return False
        return True

    def release(fd: int) -> None:
        fcntl.flock(fd, fcntl.LOCK_UN)
else:
    import msvcrt

    def take(fd: int) -> bool:
        try:
            msvcrt.locking(fd, msvcrt.LK_NBLCK, 1)
        except OSError:
            return False
        return True

    def release(fd: int) -> None:
        msvcrt.locking(fd, msvcrt.LK_UNLCK, 1)


def open_lock(path: str) -> int:
    """Raises when it cannot: the worker must not run beside the bot by accident."""
    try:
        return os.open(path, os.O_RDWR | os.O_CREAT, 0o644)
    except PermissionError:  # made by the bot's user: reading is enough to lock it
        return os.open(path, os.O_RDONLY)


@contextmanager
def my_turn(path: str, still_wanted: Callable[[], bool]) -> Iterator[bool]:
    """Waits as long as the bot works, and tells the database that the job is alive. False: deleted meanwhile."""
    if not path:
        yield True
        return
    fd = open_lock(path)
    mine = False
    try:
        told = time.monotonic()
        wanted = True
        while wanted and not (mine := take(fd)):
            time.sleep(LOOK_EVERY)
            if time.monotonic() - told > ALIVE_EVERY:
                wanted, told = still_wanted(), time.monotonic()
        yield mine
    finally:
        if mine:
            release(fd)
        os.close(fd)
