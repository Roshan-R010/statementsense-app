"""The numbers for the owner's page (/stats): what the worker tells the database."""
import json
from types import SimpleNamespace

import pytest
from test_selffix import JOIN, WEAK_READER, Api, hard, report  # noqa: F401
from test_worker import KEY, FakeStore, child

from analyser import service
from cloud_worker import read_one
from cloud_worker.__main__ import Worker
from cloud_worker.claude import Asking, Claude
from conftest import ANALYSER


@pytest.fixture(autouse=True)
def own_memory(tmp_path, monkeypatch):
    monkeypatch.setenv("AI_MEMORY", str(tmp_path / "memory"))
    monkeypatch.setenv("ANTHROPIC_API_KEY", "ai")


class Store(FakeStore):
    def __init__(self, *a, **k):
        super().__init__(*a, **k)
        self.told = []

    def run(self, name, **args):
        if name in ("take_job", "job_alive", "finish_job"):
            return super().run(name, **args)
        self.told.append((name, args))
        return []


def test_claudes_money_counts_also_when_the_report_was_deleted_meanwhile(monkeypatch):
    def paid(left):
        claude = Claude(left, Api())
        claude.rupees = 3.0
        return claude
    monkeypatch.setattr("cloud_worker.__main__.Claude", paid)
    store = Store(alive=False)
    Worker(store, KEY, ANALYSER, command=child("(f / 'stage').write_text('building_report'); time.sleep(60)"), ai_rupees_a_day=100).one()
    assert store.result is None and store.told == [("claude_spent", {"p_paise": 301})]


def told(tmp_path, text, rupees=100):
    file = tmp_path / "numbers.json"
    if text is not None:
        file.write_text(text, "utf-8")
    store = Store()
    Worker(store, KEY, ANALYSER, ai_rupees_a_day=rupees, bot_numbers=str(file)).tell()
    return dict((a["p_name"], a["p_value"]) for n, a in store.told if n == "tell")


def test_it_passes_on_the_bots_numbers_and_its_own_limit(tmp_path):
    numbers = {"customers": [], "periods": {"1": {"reports": {"made": 2}}}}
    assert told(tmp_path, json.dumps(numbers)) == {"worker": {"limitPaise": 10000}, "bot": numbers}


@pytest.mark.parametrize("text", [None, "", "{", "[]", "5", '"x"', " " * 600_000 + "{}"])
def test_a_file_that_is_missing_or_strange_is_left_out(tmp_path, text):
    assert told(tmp_path, text, rupees=0) == {"worker": {"limitPaise": 0}}


def test_a_database_that_refuses_the_numbers_does_not_stop_the_work(tmp_path):
    store = Store()
    store.run = lambda *a, **k: (_ for _ in ()).throw(RuntimeError("down"))
    Worker(store, KEY, ANALYSER).tell()


def test_old_numbers_of_a_bot_that_stopped_are_not_told_as_new(tmp_path):
    import os
    file = tmp_path / "numbers.json"
    file.write_text("{}")
    os.utime(file, (1, 1))
    store = Store()
    Worker(store, KEY, ANALYSER, bot_numbers=str(file)).tell()
    assert [a["p_name"] for _, a in store.told] == ["worker"]


def read(monkeypatch, tmp_path, *outcomes, claude=True):
    """What the reading of these files says. Each: (first outcome, outcome of the last step or None)."""
    first, later = iter([a for a, _ in outcomes]), iter([b for _, b in outcomes if b])
    monkeypatch.setattr(service, "read_file", lambda *a, **k: next(first))
    monkeypatch.setattr(service, "self_fix", lambda *a: next(later))
    files = [{"id": f"f{i}", "path": f"{i}.pdf", "name": "s.pdf", "password": None} for i in range(len(outcomes))]
    return read_one.run(tmp_path, files, Asking(None, None) if claude else None)


def outcome(status, bank=None, self_fixed="", own=False):
    loaded = SimpleNamespace(statement=SimpleNamespace(bank=bank), own_numbers=own, opening_unclear=False,
                             check=SimpleNamespace(rows_checked=5)) if bank else None
    return service.FileOutcome(status, "s.pdf", "m", loaded=loaded, self_fixed=self_fixed)


def test_a_failed_report_says_which_bank_it_was(tmp_path, monkeypatch):
    bad = outcome(service.REJECTED, "Canara Bank")
    r = read(monkeypatch, tmp_path, (bad, bad))
    assert (r["status"], r["failedBank"], r["selfFix"]) == ("failed", "Canara Bank", "failed")
    for nobody in (outcome(service.REJECTED), outcome(service.REJECTED, service.UNKNOWN)):
        r = read(monkeypatch, tmp_path, (nobody, None), claude=False)
        assert r["status"] == "failed" and "failedBank" not in r and "selfFix" not in r


def test_what_the_last_step_did(tmp_path, monkeypatch):
    bad = outcome(service.REJECTED, "A")
    wrote, saved = outcome(service.OK, "A", "cut entry"), outcome(service.OK, "B", "saved fix 03_cut, no Claude needed")
    # Two banks: the reading ends before the report is made
    assert read(monkeypatch, tmp_path, (bad, wrote), (bad, saved))["selfFix"] == "claude"
    assert read(monkeypatch, tmp_path, (bad, saved), (outcome(service.OK, "C"), None))["selfFix"] == "saved"
    assert "selfFix" not in read(monkeypatch, tmp_path, (outcome(service.OK, "A"), None), (outcome(service.OK, "B"), None))


def test_the_real_program_says_that_claude_wrote_the_fix(tmp_path, monkeypatch):
    r = report(monkeypatch, tmp_path, Api(JOIN))
    assert (r["status"], r["selfFix"]) == ("ready", "claude")
