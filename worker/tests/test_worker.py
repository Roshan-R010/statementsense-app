import base64
import json
import os
import subprocess
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import httpx
import pytest
from conftest import ANALYSER, HERE
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import padding, rsa

from cloud_worker import store as store_file
from cloud_worker import turn
from cloud_worker.__main__ import Worker
from cloud_worker.store import Store

KEY = rsa.generate_private_key(65537, 2048)
ROWS = [("01/02/2026", "OPENING BALANCE", "", "", "10,000.00"), ("03/02/2026", "UPI/CR/1111/RAMESH", "", "2,500.00", "12,500.00"),
        ("05/02/2026", "NEFT-SUPPLIER ONE", "4,000.00", "", "8,500.00"), ("09/02/2026", "CASH DEPOSIT", "", "1,500.00", "10,000.00"),
        ("14/02/2026", "ATM WDL 22", "1,000.00", "", "9,000.00"), ("20/02/2026", "IMPS/P2A/3333/KUMAR", "", "750.00", "9,750.00")]


class FakeStore:
    unsure = False

    def __init__(self, file=b"x", sealed=None, wanted=True, alive=True, spent=0):
        self.file, self.wanted, self.alive = file, wanted, alive
        self.jobs = [{"job": "j1", "attempt": 1, "report": "r1", "user": "u1", "aiPaiseToday": spent,
                      "files": [{"id": "f1", "path": "u1/statements/r1-1.pdf", "fileName": "october.pdf", "sealed": sealed}]}]
        self.stages, self.result, self.files, self.deleted = [], None, {}, []

    def run(self, name, **args):
        if name == "take_job":
            return self.jobs.pop() if self.jobs else None
        if name == "job_alive":
            self.stages.append(args["p_stage"])
            return self.alive
        assert name == "finish_job"
        self.result = args["p_result"]
        return self.wanted

    def download(self, path, to):
        to.write_bytes(self.file)

    def upload(self, path, pdf):
        self.files[path] = pdf.read_bytes()

    def delete(self, paths):
        self.deleted += paths


HOLD = """import sys, time
from cloud_worker.turn import open_lock, take
assert take(open_lock(sys.argv[1]))
print("held", flush=True)
time.sleep(60)"""


def test_the_worker_waits_for_the_bot_and_a_crashed_bot_does_not_stop_it(tmp_path, monkeypatch):
    path, store = str(tmp_path / "heavy.lock"), FakeStore()
    monkeypatch.setattr(turn, "ALIVE_EVERY", 0.5)
    monkeypatch.setattr(turn, "LOOK_EVERY", 0.2)
    bot = subprocess.Popen([sys.executable, "-c", HOLD, path], stdout=subprocess.PIPE, text=True, env={**os.environ, "PYTHONPATH": str(HERE.parents[1])})
    assert bot.stdout.readline().strip() == "held"
    threading.Timer(2, bot.kill).start()
    started = time.monotonic()
    assert work(store, "done(status='failed', error='STATEMENT_UNREADABLE')", lock=path)["status"] == "failed"
    assert time.monotonic() - started > 1.9 and len(store.stages) >= 2, "waited, and said it was alive"
    bot.wait()


def test_a_report_deleted_while_waiting_is_never_read(tmp_path, monkeypatch):
    path, store = str(tmp_path / "heavy.lock"), FakeStore(alive=False)
    monkeypatch.setattr(turn, "ALIVE_EVERY", 0.1)
    monkeypatch.setattr(turn, "LOOK_EVERY", 0.1)
    fd = turn.open_lock(path)
    assert turn.take(fd)
    try:
        assert work(store, "raise SystemExit(1)", lock=path) is None
        assert not turn.take(other := turn.open_lock(path)), "the bot still has its turn"
        os.close(other)
    finally:
        turn.release(fd)
        os.close(fd)


def test_the_bot_and_the_worker_lock_each_other_out(tmp_path):
    bot = pytest.importorskip("analyser.frontends.turn")
    a, b = turn.open_lock(str(tmp_path / "l")), bot.open_lock(str(tmp_path / "l"))
    for first, one, second, two in ((turn, a, bot, b), (bot, b, turn, a)):
        assert first.take(one) and not second.take(two)
        first.release(one)
        assert second.take(two)
        second.release(two)
    os.close(a)
    os.close(b)


def child(code):
    return [sys.executable, "-c", "import sys, json, os, time, pathlib\nf = pathlib.Path(sys.argv[1])\n"
            "done = lambda **r: (f / 'result.json').write_text(json.dumps(r))\n" + code]


def work(store, code=None, **more):
    assert Worker(store, KEY, ANALYSER, command=child(code) if code else None, **more).one()
    return store.result


def sealed(text):
    return base64.b64encode(KEY.public_key().encrypt(text.encode(), padding.OAEP(padding.MGF1(hashes.SHA256()), hashes.SHA256(), None))).decode()


def keys(x):
    if isinstance(x, dict):
        return {k: keys(v) for k, v in x.items()}
    return [keys(x[0])] if isinstance(x, list) and x else type(x) in (int, str, bool)


def test_a_real_file_becomes_a_report_shaped_like_the_contract(tmp_path):
    from analyser.report.render import print_pdf
    head = "".join(f"<th>{h}</th>" for h in ["Date", "Particulars", "Withdrawals", "Deposits", "Balance"])
    body = "".join("<tr>" + "".join(f"<td>{c}</td>" for c in row) + "</tr>" for row in ROWS)
    pdf = print_pdf(f"""<body style="font: 10px Arial"><p>Karnataka Bank Ltd, IFSC KARB0000123</p><p>Customer Name: RAMESH TRADERS</p>
      <p>A/c No: 123456789012</p><p>Statement period: 01/02/2026 to 28/02/2026</p>
      <table style="border-collapse: collapse; width: 100%"><tr>{head}</tr>{body}</table><p>End of statement</p>""", tmp_path / "s.pdf")
    store = FakeStore(pdf.read_bytes())
    r = work(store)
    assert (r["status"], r["moneyIn"], r["moneyOut"], r["accountEnds"], r["report"]["title"]) == ("ready", 475000, 500000, ["9012"], "RAMESH TRADERS")
    assert store.files[r["reportPath"]].startswith(b"%PDF")
    assert "building_report" in store.stages
    script = (HERE.parents[2] / "contracts" / "v2" / "samples.ts").as_uri()
    sample = json.loads(subprocess.run(["node", "--input-type=module", "-e", f"import('{script}').then(s => console.log(JSON.stringify(s.reportPages.ready)))"],
                                       capture_output=True, text=True, encoding="utf-8", check=True).stdout)
    want, got = keys(sample), keys(r["report"])
    want.pop("report")
    assert got.keys() == want.keys()
    flag = got["overview"].pop("worthALook")  # section is not always there
    assert set(flag[0] if flag else {}) <= set(want["overview"].pop("worthALook")[0])
    for part in ("overview", "cashflow", "parties", "checks"):
        assert got[part] == want[part], part
    assert got["details"].keys() == want["details"].keys()
    for part in ("statements", "modes"):
        assert got["details"][part] == want["details"][part], part
    assert got["details"]["unknown"].keys() == want["details"]["unknown"].keys()
    assert got["loansAndReturns"].keys() == want["loansAndReturns"].keys()
    assert set(r) - {"report", "reportPath", "aiPaise", "holder"} <= set(sample["report"])


def test_a_letter_makes_no_report_and_says_why(tmp_path):
    from analyser.report.render import print_pdf
    pdf = print_pdf("<p>Dear Sir, thank you for the visit to our shop. We hope to see you and your family again in the first week of June.</p>", tmp_path / "s.pdf")
    store = FakeStore(pdf.read_bytes())
    r = work(store)
    assert (r["status"], r["error"], r["aiPaise"], store.files) == ("failed", "NOT_A_STATEMENT", 0, {})


def test_the_password_arrives_and_our_keys_do_not(monkeypatch):
    monkeypatch.setenv("SUPABASE_SECRET_KEY", "secret")
    monkeypatch.setenv("WORKER_PRIVATE_KEY_FILE", "secret")
    monkeypatch.setenv("ANTHROPIC_API_KEY", "ai")
    monkeypatch.setenv("AI_MEMORY", "folder")  # where its answers are kept
    code = "done(status='needs_password', got=json.loads(sys.stdin.buffer.read())[0]['password'], env=sorted(k for k in os.environ if k[:4] in ('SUPA', 'WORK', 'ANTH', 'AI_M')))"
    r = work(FakeStore(sealed=sealed("pässword 1")), code)
    assert (r["got"], r["env"]) == ("pässword 1", ["AI_MEMORY"])
    assert work(FakeStore(spent=4999), code, ai_rupees_a_day=50)["env"] == ["AI_MEMORY", "ANTHROPIC_API_KEY"]
    assert work(FakeStore(spent=5000), code, ai_rupees_a_day=50)["env"] == ["AI_MEMORY"]


FAILED = {"status": "failed", "error": "SERVICE_UNAVAILABLE"}


@pytest.mark.parametrize("code", ["sys.exit(3)", "pass", "(f / 'result.json').write_text('{')"])
def test_a_crash_fails_only_this_statement(code):
    assert work(FakeStore(), code) == FAILED


def test_one_that_never_ends_is_stopped():
    start = time.monotonic()
    assert work(FakeStore(), "time.sleep(60)", longest=1) == {"status": "failed", "error": "STATEMENT_UNREADABLE"}
    assert time.monotonic() - start < 20


def test_deleted_while_reading():
    store = FakeStore(alive=False)
    assert work(store, "(f / 'stage').write_text('building_report'); time.sleep(60)") is None
    late = FakeStore(wanted=False)
    work(late, "(f / 'report.pdf').write_bytes(b'%PDF'); done(status='ready')")
    assert late.deleted == list(late.files) != []


def test_supabase_unreachable_leaves_the_job_for_another_try():
    store = FakeStore()
    store.download = lambda *a: (_ for _ in ()).throw(httpx.ConnectError("down"))
    with pytest.raises(httpx.ConnectError):
        Worker(store, KEY, Path(ANALYSER)).one()
    assert store.result is None


class Supabase(BaseHTTPRequestHandler):
    calls: list = []

    def answer(self):
        body = self.rfile.read(int(self.headers.get("content-length") or 0))
        name = self.path.rsplit("/", 1)[-1]
        self.calls.append((name, body))
        reply = json.dumps(FakeStore().jobs[0] if name == "take_job" else True).encode() if "/rpc/" in self.path else b"file"
        self.send_response(200)
        self.send_header("content-length", str(len(reply)))
        self.end_headers()
        self.wfile.write(reply)

    do_GET = do_POST = do_DELETE = answer

    def log_message(self, *_):
        pass


def test_a_dropped_connection_does_not_lose_the_reading(tmp_path):
    """A real server that is gone for 14 seconds, in the middle of a reading."""
    Supabase.calls = []
    server = ThreadingHTTPServer(("127.0.0.1", 0), Supabase)
    port = server.server_address[1]
    threading.Thread(target=server.serve_forever, daemon=True).start()
    store, back = Store(f"http://127.0.0.1:{port}", "k"), []
    count = tmp_path / "readings"

    def cut():
        while not count.exists():
            time.sleep(0.05)
        server.shutdown()
        server.server_close()
        store.http._transport.close()  # the open line is cut too
        (tmp_path / "cut").touch()
        time.sleep(14)
        back.append(ThreadingHTTPServer(("127.0.0.1", port), Supabase))
        back[0].serve_forever()

    threading.Thread(target=cut, daemon=True).start()
    code = f"""t = pathlib.Path({str(tmp_path)!r})
(t / 'readings').open('a').write('x')
while not (t / 'cut').exists(): time.sleep(0.05)
(f / 'stage').write_text('building_report'); time.sleep(1)
(f / 'report.pdf').write_bytes(b'%PDF'); done(status='ready')"""
    try:
        assert Worker(store, KEY, ANALYSER, command=child(code)).one()
    finally:
        if back:
            back[0].shutdown()
            back[0].server_close()
    assert count.read_text() == "x", "read once"
    names = [name for name, _ in Supabase.calls]
    assert names[0] == "take_job" and names[-2:] == ["r1-1.pdf", "finish_job"] and "job_alive" in names
    assert json.loads(Supabase.calls[-1][1])["p_result"]["status"] == "ready"


@pytest.mark.parametrize("lost", [True, False])
def test_a_finished_report_keeps_its_pdf_when_only_the_answer_was_lost(lost, monkeypatch):
    monkeypatch.setattr(store_file, "WAIT", 0)
    seen = []

    def answer(request):
        name = request.url.path.rsplit("/", 1)[-1]
        seen.append(name if request.method != "DELETE" else "deleted")
        if name == "take_job":
            return httpx.Response(200, json=FakeStore().jobs[0])
        if name == "finish_job":
            if lost and seen.count(name) == 1:
                raise httpx.ReadError("cut after it was saved")
            return httpx.Response(200, json=False)  # no longer running: finished by our first call, or deleted by the user
        return httpx.Response(200, json=True)

    store = Store("https://project.example", "k", httpx.MockTransport(answer))
    assert Worker(store, KEY, ANALYSER, command=child("(f / 'report.pdf').write_bytes(b'%PDF'); done(status='ready')")).one()
    assert seen.count("finish_job") == (2 if lost else 1)
    assert ("deleted" in seen) == (not lost)


def test_when_supabase_is_tried_again(monkeypatch):
    monkeypatch.setattr(store_file, "WAIT", 0.05)
    monkeypatch.setattr(store_file, "PATIENCE", 0.5)
    seen = []

    def tries(answer, name="job_alive"):
        seen.clear()

        def reply(request):
            seen.append(1)
            if isinstance(answer, Exception):
                raise answer
            return httpx.Response(answer)
        with pytest.raises(httpx.HTTPError):
            Store("https://project.example", "k", httpx.MockTransport(reply)).run(name)
        return len(seen)

    started = time.monotonic()
    assert tries(httpx.ConnectError("down")) > 1 and tries(503) > 1
    assert time.monotonic() - started < 5, "it gives up in the end"
    assert tries(400) == 1, "a refusal stays a refusal"
    assert tries(httpx.ReadError("cut"), "take_job") == 1, "or it would take a second job"


def test_what_is_sent_to_supabase(tmp_path):
    seen = []

    def answer(request):
        seen.append((request.method, request.url.path, request.headers.get("apikey"), "authorization" in request.headers))
        if request.url.path.endswith("clean_up"):
            return httpx.Response(200, json=["a.pdf"] if len(seen) == 1 else [])
        return httpx.Response(200, content=b"pdf") if request.method == "GET" else httpx.Response(204)

    store = Store("https://project.example", "sb_secret", httpx.MockTransport(answer))
    Worker(store, KEY, ANALYSER).clean()
    store.download("u/statements/s.pdf", tmp_path / "s.pdf")
    store.upload("u/reports/s.pdf", tmp_path / "s.pdf")
    assert (tmp_path / "s.pdf").read_bytes() == b"pdf"
    assert [s[:2] for s in seen] == [("POST", "/rest/v1/rpc/clean_up"), ("DELETE", "/storage/v1/object/files"), ("POST", "/rest/v1/rpc/files_deleted"),
                                     ("POST", "/rest/v1/rpc/clean_up"), ("GET", "/storage/v1/object/files/u/statements/s.pdf"),
                                     ("POST", "/storage/v1/object/files/u/reports/s.pdf")]
    assert {s[2:] for s in seen} == {("sb_secret", False)}
