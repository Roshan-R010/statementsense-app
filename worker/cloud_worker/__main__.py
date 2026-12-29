"""The worker: takes one waiting report at a time, reads its files, stores it, and deletes old files.

It has no public address: it asks Supabase for work. Settings are in README.md.
"""
from __future__ import annotations

import base64
import ctypes
import json
import logging
import os
import signal
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import httpx
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding

from cloud_worker.store import Store
from cloud_worker.turn import my_turn, open_lock

log = logging.getLogger("cloud_worker")
IDLE_SECONDS = 3
CLEAN_EVERY = 300
ALIVE_EVERY = 30  # the database gives a job to someone else after 5 silent minutes
LONGEST = 15 * 60
KEPT_FROM_CHILD = ("SUPABASE_", "WORKER_", "DATABASE_URL")  # the process that opens strangers' files never sees our keys


class Worker:
    def __init__(self, store: Store, private_key, analyser: Path, ai_rupees_a_day: float = 0, longest: float = LONGEST,
                 command: list[str] | None = None, lock: str = ""):
        self.lock = lock
        self.store, self.key, self.analyser = store, private_key, analyser
        self.ai_rupees_a_day, self.longest = ai_rupees_a_day, longest
        self.command = command or [sys.executable, "-m", "cloud_worker.read_one"]

    def open_password(self, sealed: str | None) -> str:
        if not sealed:
            return ""
        return self.key.decrypt(base64.b64decode(sealed), padding.OAEP(padding.MGF1(hashes.SHA256()), hashes.SHA256(), None)).decode()

    def one(self) -> bool:
        """Does one waiting job. False: there was none."""
        job = self.store.run("take_job")
        if not job:
            return False
        me = {"p_job": job["job"], "p_attempt": job["attempt"]}
        with tempfile.TemporaryDirectory(prefix="statement-", ignore_cleanup_errors=True) as tmp:
            folder = Path(tmp)
            try:
                with my_turn(self.lock, lambda: self.store.run("job_alive", **me, p_stage=None)) as mine:
                    result = self.read(job, me, folder) if mine else None
            except httpx.HTTPError:
                raise  # Supabase cannot be reached: the job goes quiet and is tried again
            except TimeoutError:  # not offered again: it would only block everyone for as long once more
                log.error("job %s took too long", job["job"])
                result = {"status": "failed", "error": "STATEMENT_UNREADABLE"}
            except Exception as e:  # noqa: BLE001
                log.error("job %s failed: %s", job["job"], type(e).__name__)
                result = {"status": "failed", "error": "SERVICE_UNAVAILABLE"}
            if result is None:
                log.info("job %s: no longer wanted", job["job"])
                return True
            path = None
            if result["status"].startswith("ready"):
                path = result["reportPath"] = f"{job['user']}/reports/{job['report']}-{job['attempt']}.pdf"
                self.store.upload(path, folder / "report.pdf")
            # No: deleted while we were reading. Unless unsure: then our first call may have finished it, and clean_up
            # removes the PDF if no report knows it.
            if not self.store.run("finish_job", **me, p_result=result) and path and not self.store.unsure:
                self.store.delete([path])
            log.info("job %s: %s", job["job"], result["status"])
        return True

    def read(self, job: dict, me: dict, folder: Path) -> dict | None:
        files = []
        for i, f in enumerate(job["files"]):
            path = f"{i}{Path(f['path']).suffix}"
            self.store.download(f["path"], folder / path)
            files.append({"id": f["id"], "path": path, "name": f["fileName"], "password": self.open_password(f["sealed"])})
        env = {k: v for k, v in os.environ.items() if not k.startswith(KEPT_FROM_CHILD)}
        env["PYTHONPATH"] = os.pathsep.join([str(self.analyser), str(Path(__file__).parents[1])])
        env["PYTHONIOENCODING"] = "utf-8"
        if job["aiPaiseToday"] >= self.ai_rupees_a_day * 100:
            env.pop("ANTHROPIC_API_KEY", None)
        # Its output is thrown away: an error text can hold customer data
        child = subprocess.Popen([*self.command, str(folder)], cwd=folder, env=env, stdin=subprocess.PIPE,
                                 stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=os.name == "posix")
        try:
            child.stdin.write(json.dumps(files).encode())
            child.stdin.close()
            return self.wait(child, me, folder)
        finally:
            stop(child)

    def wait(self, child: subprocess.Popen, me: dict, folder: Path) -> dict | None:
        started = told = time.monotonic()
        shown = None
        while child.poll() is None:
            now = time.monotonic()
            if now - started > self.longest:
                raise TimeoutError
            stage = (folder / "stage").read_text() if (folder / "stage").exists() else None
            if stage != shown or now - told > ALIVE_EVERY:
                if not self.store.run("job_alive", **me, p_stage=stage):
                    return None
                shown, told = stage, now
            time.sleep(0.2)
        if child.returncode:
            raise RuntimeError
        return json.loads((folder / "result.json").read_text(encoding="utf-8"))

    def clean(self) -> None:
        for _ in range(20):  # the rest next time: a file that will not go must not stop the reading
            if not (paths := self.store.run("clean_up")):
                return
            self.store.delete(paths)
            self.store.run("files_deleted", p_paths=paths)

    def forever(self) -> None:
        cleaned = -CLEAN_EVERY
        while True:
            try:
                if time.monotonic() - cleaned >= CLEAN_EVERY:
                    cleaned = time.monotonic()
                    self.clean()
                if self.one():
                    continue
            except Exception as e:  # noqa: BLE001 - keep going: a job left halfway is given out again
                log.error("stopped halfway: %s", type(e).__name__)
                time.sleep(15)
            time.sleep(IDLE_SECONDS)


def stop(child: subprocess.Popen) -> None:
    """The process, and the browser it may have started."""
    if os.name == "posix":
        try:
            os.killpg(child.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
    elif child.poll() is None:
        child.kill()
    child.wait()


def hide_our_keys() -> None:
    """Linux lets programs of one user read each other's settings. Not ours: the process that opens strangers' files
    runs as the same user."""
    if sys.platform == "linux" and ctypes.CDLL(None, use_errno=True).prctl(4, 0, 0, 0, 0):  # PR_SET_DUMPABLE: off
        raise OSError(ctypes.get_errno(), "prctl")


def main() -> None:
    hide_our_keys()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)  # it logs addresses, and those hold file names
    key = serialization.load_der_private_key(base64.b64decode(os.environ["WORKER_PRIVATE_KEY"]), None)
    lock = os.environ["HEAVY_LOCK"]  # no setting, no start: the bot's server must never do two heavy jobs at once
    os.close(open_lock(lock))
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
    Worker(Store(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SECRET_KEY"]), key, Path(os.environ["ANALYSER_DIR"]),
           float(os.environ.get("AI_RUPEES_A_DAY", "0")), lock=lock).forever()


if __name__ == "__main__":
    main()
