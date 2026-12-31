"""Reads the files of one report and makes it, in a process of its own: a bad file can only break this one.

Started by __main__.py with a folder. Names and passwords come on stdin as a line of JSON, never on the command line.
Writes result.json, report.pdf, and the stage it is at. It has none of our keys, and on Linux no network (closed.py):
its questions to Claude go through the worker (claude.py).
"""
from __future__ import annotations

import json
import os
import sys
from pathlib import Path

from cloud_worker.claude import Asking
from cloud_worker.closed import close


def run(folder: Path, files: list[dict], claude=None) -> dict:
    """files: [{"id", "path" (in the folder), "name" (the person's), "password"}]. One fails: all fail."""
    from analyser import service
    from analyser.analysis import analyse
    from analyser.report.render import write_report

    from cloud_worker.convert import different_banks, failed, ready

    def stage(now: str) -> None:
        (folder / "stage.new").write_text(now)
        (folder / "stage.new").replace(folder / "stage")

    reader = None
    if claude is not None:
        from analyser.layout_ai import LayoutReader
        reader = LayoutReader(claude)
        reader.on_call = lambda: stage("learning_format")
    state = {f["id"]: "waiting" for f in files}
    outcomes = []

    def result(**more) -> dict:
        return {**more, "files": [{"id": k, "state": v} for k, v in state.items()]}

    given = [f["password"] for f in files if f["password"]]
    for f in files:
        # Its own password first, then those given for the others: a bank often uses one for all
        for password in dict.fromkeys([f["password"] or None, *given]):
            outcome = service.read_file(folder / f["path"], password, layout_reader=reader)
            if outcome.status not in (service.NEEDS_PASSWORD, service.WRONG_PASSWORD):
                break
        else:
            state[f["id"]] = "wrong_password" if f["password"] else "needs_password"
            continue
        if not outcome.ok:
            state[f["id"]] = "failed"
            return result(status="failed", error=failed(outcome))
        state[f["id"]] = "ok"
        outcome.loaded.file_name = f["name"]
        outcomes.append(outcome)
    if len(outcomes) < len(files):
        wrong = "wrong_password" in state.values()
        names = ", ".join(f["name"] for f in files if state[f["id"]] != "ok")
        return result(status="needs_password", message=f"Password needed: {names}", **({"error": "WRONG_PASSWORD"} if wrong else {}))
    loaded = [o.loaded for o in outcomes]
    if different_banks(loaded):
        return result(status="failed", error="DIFFERENT_BANKS")
    stage("building_report")
    report = analyse(loaded)
    write_report(report, folder / "report.pdf")
    return result(**ready(outcomes, report))


if __name__ == "__main__":
    where = Path(sys.argv[1]).resolve()
    # The worker listens to our output for questions to Claude: anything else that is printed goes nowhere
    questions = os.fdopen(os.dup(1), "wb")
    os.dup2(os.open(os.devnull, os.O_WRONLY), 1)
    given = json.loads(sys.stdin.buffer.readline())
    close(where)
    got = run(where, given, Asking(sys.stdin.buffer, questions) if os.environ.get("ASK_CLAUDE") else None)
    (where / "result.json").write_text(json.dumps(got, ensure_ascii=False), encoding="utf-8")
