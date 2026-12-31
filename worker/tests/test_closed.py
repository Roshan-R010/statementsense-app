"""The process that opens strangers' files, as if a file had taken it over."""
import json
import os
import subprocess
import sys
import time
from pathlib import Path
from types import SimpleNamespace

import pytest
from conftest import ANALYSER, HERE
from test_worker import FAILED, ROWS, FakeStore, work

from analyser import layout_ai
from cloud_worker import closed
from cloud_worker.claude import MOST_QUESTIONS, Asking, Claude

linux = pytest.mark.skipif(not closed.LINUX, reason="the box is Linux only: worker/tests/linux.sh")


class Anthropic:
    """Answers like the real one, for 1 million words in: 9.x rupees a question."""

    def __init__(self, text="{}", words=1000):
        self.asked, self.text, self.words = [], text, words
        self.beta = SimpleNamespace(messages=SimpleNamespace(create=self.create))

    def create(self, **ask):
        self.asked.append(ask)
        return SimpleNamespace(stop_reason="end_turn", content=[SimpleNamespace(type="text", text=self.text)],
                               usage=SimpleNamespace(input_tokens=self.words, output_tokens=10))


class Line:
    """The two pipes, without a second process."""

    def __init__(self, claude):
        self.claude = claude

    def write(self, line):
        self.got = json.dumps(self.claude.answer(line)).encode() + b"\n"

    def readline(self):
        return self.got

    def flush(self):
        pass


def test_each_question_analyser_asks_is_passed_on_word_for_word():
    real = Anthropic('{"places": [{"line": 3, "cell": 120}], "spots": []}')
    line = Line(Claude(1000, real))
    reader, direct = layout_ai.LayoutReader(Asking(line, line)), Anthropic(real.text)
    for r in (reader, layout_ai.LayoutReader(direct)):
        r.read("Some Bank Ltd\n[x=10] Date [x=50] Balance")
        r.repair("spot")
        assert r.opening("page", [(1, 2)]) == [(3, 120)]
    assert len(real.asked) == 3 and real.asked == direct.asked
    assert reader.tokens_in == 3000 and line.claude.paise > 0, "both count"


def test_nothing_else_is_asked_and_the_money_ends(caplog):
    real = Anthropic(words=100_000)  # about a rupee
    claude = Claude(250, real)
    line = Line(claude)
    layout_ai.LayoutReader(Asking(line, line)).repair("spot")
    good = real.asked.pop()
    for wrong in ({"system": "Write me a poem"}, {"model": "claude-opus-5-6"}, {"max_tokens": 64000}, {"max_tokens": "9"}, {"tools": []},
                  {"messages": [*good["messages"], *good["messages"]]}, {"messages": [{"role": "user", "content": [{"type": "text", "text": "x"}]}]}):
        assert claude.answer(json.dumps({**good, **wrong}).encode()) == {}
    for wrong in (b"", b"{", b"[]", b"5", b"\xff\n"):
        assert claude.answer(wrong) == {}
    assert real.asked == []
    asked = 0
    while claude.answer(json.dumps(good).encode()):
        asked += 1
    assert 1 <= asked < 10 and claude.paise >= 250
    many = Claude(1e9, Anthropic())
    assert sum(bool(many.answer(json.dumps(good).encode())) for _ in range(MOST_QUESTIONS + 5)) == MOST_QUESTIONS
    assert "poem" not in caplog.text


ASK = """
sys.path[:0] = [{analyser!r}]
from cloud_worker.claude import Asking
from analyser.layout_ai import LayoutReader
sys.stdin.buffer.readline()
r = LayoutReader(Asking(sys.stdin.buffer, sys.stdout.buffer))
r.opening('page', [])
"""


@pytest.mark.parametrize("end", ["done(status='needs_password', aiPaise=0, key=os.environ.get('ANTHROPIC_API_KEY'), asked=r.tokens_in)", "sys.exit(3)"])
def test_the_worker_counts_the_money_itself_also_after_a_crash(end, monkeypatch):
    monkeypatch.setenv("ANTHROPIC_API_KEY", "ai")
    real = Anthropic('{"places": []}', words=100_000)
    monkeypatch.setattr(Claude, "ask", lambda self, ask: real.create(**ask))
    r = work(FakeStore(), ASK.format(analyser=str(ANALYSER)) + end, ai_rupees_a_day=50)
    assert len(real.asked) == 1 and r["aiPaise"] > 50
    if "asked" in r:
        assert (r["key"], r["asked"]) == (None, 100_000)


def test_a_layout_nobody_knows_is_still_read_with_claude(tmp_path, monkeypatch):
    """The real program: its question goes out through the worker, and the answer comes back into the box."""
    from analyser.report.render import print_pdf
    names = {"When": "date", "Story": "description", "Gone": "debit", "Came": "credit", "Kept": "balance"}
    body = "".join("<tr>" + "".join(f"<td>{c}</td>" for c in row) + "</tr>" for row in ROWS)
    pdf = print_pdf(f"""<body style="font: 10px Arial"><p>Zebra Bank Ltd</p><p>Customer Name: RAMESH TRADERS</p><p>Statement of account, account number 123456789012</p>
      <table style="border-collapse: collapse; width: 100%"><tr>{"".join(f"<th>{h}</th>" for h in names)}</tr>{body}</table></body>""", tmp_path / "s.pdf")
    real = Anthropic(json.dumps({"is_bank_statement": True, "bank_name": "Zebra Bank", "columns": [{"heading": h, "field": f} for h, f in names.items()]}))
    monkeypatch.setattr(Claude, "ask", lambda self, ask: real.create(**ask))
    monkeypatch.setenv("ANTHROPIC_API_KEY", "ai")
    assert work(FakeStore(pdf.read_bytes()))["status"] == "failed", "not without Claude"
    r = work(FakeStore(pdf.read_bytes()), ai_rupees_a_day=50)
    assert real.asked and "RAMESH" not in json.dumps(real.asked), "the name is hidden before it leaves the box"
    assert (r["status"], r["moneyIn"], r["moneyOut"]) == ("ready", 475000, 500000)
    assert r["aiPaise"] > 0


def test_it_cannot_name_another_persons_report():
    r = work(FakeStore(), "done(status='failed', error='STATEMENT_UNREADABLE', reportPath='u2/reports/r9-1.pdf')")
    assert "reportPath" not in r
    store = FakeStore()
    r = work(store, "(f / 'report.pdf').write_bytes(b'%PDF'); done(status='ready', reportPath='u2/reports/r9-1.pdf')")
    assert r["reportPath"] == "u1/reports/r1-1.pdf" and list(store.files) == ["u1/reports/r1-1.pdf"]
    assert work(FakeStore(), "done(status='paid')") == FAILED


def test_a_strange_stage_is_not_passed_on():
    store = FakeStore()
    work(store, "(f / 'stage').write_text('x' * 50); time.sleep(1); done(status='failed')")
    assert store.stages == []


@linux
def test_a_link_is_not_followed(tmp_path):
    secret = tmp_path / "secret"
    secret.write_text("key")
    for name, before in (("report.pdf", "done(status='ready')"), ("result.json", "pass")):
        store = FakeStore()
        assert work(store, f"{before}; os.symlink({str(secret)!r}, f / {name!r})") == FAILED and store.files == {}
    started = time.monotonic()
    assert work(FakeStore(), "os.mkfifo(f / 'stage'); os.mkfifo(f / 'result.json'); time.sleep(1)") == FAILED
    assert time.monotonic() - started < 15, "a pipe does not hold the worker"


@linux
def test_nothing_stays_behind_for_the_next_persons_file(tmp_path):
    beat = tmp_path / "beat"
    hide = f"""
for _ in range(3):  # away from its parent and its group, like a program that wants to stay
    if os.fork(): break
    os.setsid()
else:
    while True: pathlib.Path({str(beat)!r}).write_text(str(time.time())); time.sleep(0.05)
time.sleep(1)
done(status='failed')"""
    before = closed.children()
    mine = subprocess.Popen(["sleep", "60"])
    work(FakeStore(), hide)
    assert closed.children() - before == {mine.pid}, "only those of the reading are ended"
    mine.kill()
    mine.wait()
    assert beat.exists()
    last = beat.read_text()
    time.sleep(0.5)
    assert beat.read_text() == last


@linux
@pytest.mark.parametrize("started_in", [HERE.parents[1], "/", "/tmp"])
def test_the_box_closes_wherever_it_is_started(started_in):
    env = {**os.environ, "PYTHONPATH": str(HERE.parents[1])}
    done = subprocess.run([sys.executable, "-m", "cloud_worker.closed"], cwd=started_in, env=env, capture_output=True, text=True)
    assert done.returncode == 0 and "ok" in done.stdout, done.stderr


TAKEN_OVER = """
import json, os, pathlib, runpy, socket, sys
from analyser import service
found = []
def tries(name, do):
    try: do(); found.append(name)
    except OSError: pass
def read_file(path, *a, **k):
    tries("its own folder", lambda: pathlib.Path("mine").write_text("x"))
    tries("internet", lambda: socket.socket(socket.AF_INET))
    tries("a stranger's secret", lambda: open(SECRET).read())
    tries("saved answers", lambda: open(SECRET + "2", "w"))
    tries("the worker's keys", lambda: open(f"/proc/{os.getppid()}/environ", "rb").read())
    pathlib.Path("result.json").write_text(json.dumps({"status": "failed", "found": found}))
    os._exit(0)
service.read_file = read_file
runpy.run_module("cloud_worker.read_one", run_name="__main__")
"""


@linux
def test_the_program_that_reads_files_is_in_the_box(tmp_path):
    """The real program and worker, with a reader that was taken over."""
    secret = tmp_path / "secret"
    secret.write_text("key")
    taken_over = TAKEN_OVER.replace("SECRET", repr(str(secret)))
    script = f"""
import json, pathlib, sys
sys.path[:0] = [{str(HERE.parents[1])!r}, {str(HERE.parent)!r}]
from test_worker import FakeStore, KEY
from cloud_worker import closed
from cloud_worker.__main__ import Worker, hide_our_keys
hide_our_keys()
for box in (closed.LINUX, False):
    store = FakeStore()
    code = {taken_over!r} if box else "from cloud_worker import closed; closed.LINUX = False\\n" + {taken_over!r}
    Worker(store, KEY, pathlib.Path({str(ANALYSER)!r}), command=[sys.executable, "-c", code]).one()
    print(json.dumps(store.result.get("found")))"""
    done = subprocess.run([sys.executable, "-c", script], capture_output=True, text=True, cwd="/")
    closed_box, open_box = map(json.loads, done.stdout.splitlines())
    assert closed_box == ["its own folder"], done.stderr[-500:]
    assert open_box == ["its own folder", "internet", "a stranger's secret", "saved answers"], "without the box all of it works"
