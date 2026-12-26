"""Reads the files of one report and makes it, in a process of its own: a bad file can only break this one.

Started by __main__.py with a folder. Names and passwords come on stdin as JSON, never on the command line.
Writes result.json, report.pdf, and the stage it is at. It is not given any of our keys except Claude's.
"""
from __future__ import annotations

import json
import os
import sys
from pathlib import Path


def run(folder: Path, files: list[dict]) -> dict:
    """files: [{"id", "path" (in the folder), "name" (the person's), "password"}]. One fails: all fail."""
    from analyser import service
    from analyser.analysis import analyse
    from analyser.report.render import write_report

    from cloud_worker.convert import different_banks, failed, ready

    def stage(now: str) -> None:
        (folder / "stage.new").write_text(now)
        (folder / "stage.new").replace(folder / "stage")

    reader = None
    if os.environ.get("ANTHROPIC_API_KEY"):
        from analyser.layout_ai import LayoutReader
        reader = LayoutReader()
        reader.on_call = lambda: stage("learning_format")
    state = {f["id"]: "waiting" for f in files}
    outcomes = []

    def result(**more) -> dict:
        spent = 0
        if reader is not None and reader.calls:
            from analyser.selffix_ask import price
            spent = int(price(reader.model, reader.tokens_in, reader.tokens_out) * 100) + 1
        return {**more, "files": [{"id": k, "state": v} for k, v in state.items()], "aiPaise": spent}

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
    where = Path(sys.argv[1])
    got = run(where, json.loads(sys.stdin.buffer.read()))
    (where / "result.json").write_text(json.dumps(got, ensure_ascii=False), encoding="utf-8")
