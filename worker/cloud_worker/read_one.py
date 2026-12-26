"""Reads one statement and makes its report, in a process of its own: a bad file can only break this one.

Started by __main__.py with a folder holding the file. The password comes on stdin, never on the command line.
Writes result.json, report.pdf, and the stage it is at. It is not given any of our keys except Claude's.
"""
from __future__ import annotations

import json
import os
import sys
from pathlib import Path


def run(folder: Path, name: str, password: str | None) -> dict:
    from analyser import service
    from analyser.analysis import analyse
    from analyser.report.render import write_report

    from cloud_worker.convert import no_report, ready

    def stage(now: str) -> None:
        (folder / "stage.new").write_text(now)
        (folder / "stage.new").replace(folder / "stage")

    reader = None
    if os.environ.get("ANTHROPIC_API_KEY"):
        from analyser.layout_ai import LayoutReader
        reader = LayoutReader()
        reader.on_call = lambda: stage("learning_format")
    outcome = service.read_file(folder / name, password, layout_reader=reader)
    spent = 0
    if reader is not None and reader.calls:
        from analyser.selffix_ask import price
        spent = int(price(reader.model, reader.tokens_in, reader.tokens_out) * 100) + 1
    if not outcome.ok:
        return {**no_report(outcome), "aiPaise": spent}
    stage("building_report")
    report = analyse([outcome.loaded])
    result = {**ready(outcome, report), "aiPaise": spent}
    write_report(report, folder / "report.pdf")
    return result


if __name__ == "__main__":
    where = Path(sys.argv[1])
    given = sys.stdin.buffer.read().decode("utf-8")
    got = run(where, sys.argv[2], given or None)
    (where / "result.json").write_text(json.dumps(got, ensure_ascii=False), encoding="utf-8")
