"""The last step on the website: Claude writes the one fix our reader is missing (Analyser: selffix*.py).
Claude is faked and every statement is invented: these tests cost nothing."""
import hashlib
import importlib.util
import json
import sys
from types import SimpleNamespace

import pytest
from conftest import ANALYSER
from test_closed import Line
from test_worker import KEY, FakeStore, child

from analyser import claude_memory, selffix, selffix_ask, service
from cloud_worker import read_one
from cloud_worker.__main__ import Worker
from cloud_worker.claude import Asking, Claude

_spec = importlib.util.spec_from_file_location("hard_statement", ANALYSER / "tests" / "hard_statement.py")
hard = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(hard)

# An entry cut by the page break goes back together
JOIN = """
def fix(pages):
    moves = []
    for a, b in zip(pages, pages[1:]):
        if not a["rows"]:
            continue
        first = b["rows"][0]["top"] if b["rows"] else 1e9
        for w in b["words"]:
            if w["row"] is None and w["top"] < first - 3 and w["column"] in ("date", "amount", "balance"):
                moves.append({"words": [w["id"]], "row": a["rows"][-1]["id"]})
    return moves
"""
# The real program, with a reader that cannot do by itself what JOIN does, and without the codes that come with it
WEAK_READER = """
import pathlib, runpy
from analyser import selffix_run, verify
from analyser.readers import generic
generic.FIXES.update(dict.fromkeys(generic.FIXES, False))
for name in ("_give_back_amounts", "_leave_out_box", "_split_stacked", "fill_rounded"):
    setattr(generic, name, lambda *a, **k: None)
verify._opening_after_first_rows = lambda st: False
selffix_run.SAVED = pathlib.Path("none")
runpy.run_module("cloud_worker.read_one", run_name="__main__")
"""


def words(text, tokens_in=7000, tokens_out=5000):
    return SimpleNamespace(stop_reason="end_turn", content=[SimpleNamespace(type="text", text=text)],
                           usage=SimpleNamespace(input_tokens=tokens_in, output_tokens=tokens_out))


class Api:
    """Anthropic's client. The small help is no help; a fix is the next of `codes`, then one that does nothing."""

    def __init__(self, *codes, fails=None):
        self.codes, self.fixes, self.small, self.options, self.fails = list(codes), [], [], [], fails
        self.messages = SimpleNamespace(create=self.fix)
        self.beta = SimpleNamespace(messages=SimpleNamespace(create=self.help))

    def with_options(self, **options):
        self.options.append(options)
        return self

    def help(self, **ask):
        self.small.append(ask)
        return words("{}", 1000, 10)

    def fix(self, **ask):
        self.fixes.append(ask)
        if self.fails:
            raise self.fails
        return words(json.dumps({"problem": "cut entry", "code": self.codes.pop(0) if self.codes else "def fix(pages):\n    return []\n"}))


@pytest.fixture(autouse=True)
def own_memory(tmp_path, monkeypatch):
    monkeypatch.setenv("AI_MEMORY", str(tmp_path / "memory"))
    monkeypatch.setenv("ANTHROPIC_API_KEY", "ai")


def report(monkeypatch, tmp_path, api, rupees=100, code=WEAK_READER, **how):
    """One report through the real worker."""
    monkeypatch.setattr("cloud_worker.__main__.Claude", lambda left: Claude(left, api))
    hard.build(tmp_path / "hard.pdf", **how)
    store = FakeStore((tmp_path / "hard.pdf").read_bytes())
    command = child(code) if code is not WEAK_READER else [sys.executable, "-c", code]
    assert Worker(store, KEY, ANALYSER, command=command, ai_rupees_a_day=rupees).one()
    return store.result


def test_a_statement_only_the_last_step_can_read_becomes_a_report(tmp_path, monkeypatch):
    api = Api(JOIN)
    r = report(monkeypatch, tmp_path, api)
    amounts = [a for _, _, a, _, _ in hard.entries()]
    assert r["status"] == "ready", r
    assert (r["moneyIn"], r["moneyOut"]) == (int(sum(a for a in amounts if a > 0) * 100), int(-sum(a for a in amounts if a < 0) * 100))
    assert [a["model"] for a in api.fixes] == [selffix_ask.HAIKU], "one question, to the small model"
    sent = json.dumps([api.fixes, api.small])
    for secret in ("KANNAN", "SELVI", "PONNUSAMY", "661094252092", "1,500.24", "510210099887766"):
        assert secret not in sent
    assert r["aiPaise"] >= 100 * selffix_ask.price(selffix_ask.HAIKU, 7000, 5000)


def test_without_claude_it_is_refused_as_before(tmp_path, monkeypatch):
    api = Api(JOIN)
    assert report(monkeypatch, tmp_path, api, rupees=0)["status"] != "ready" and not api.fixes


def test_the_next_statement_like_it_is_free(tmp_path, monkeypatch):
    report(monkeypatch, tmp_path, Api(JOIN))
    assert [f.read_text("utf-8") for f in claude_memory.fixes()] == [JOIN]
    again = Api()
    r = report(monkeypatch, tmp_path, again, sign="-")
    assert r["status"] == "ready" and not again.fixes


def test_code_that_did_not_work_is_not_kept(tmp_path, monkeypatch):
    r = report(monkeypatch, tmp_path, Api())
    assert r["status"] != "ready" and claude_memory.fixes() == []


def test_a_file_that_took_over_the_reader_cannot_leave_code_for_others(tmp_path, monkeypatch):
    """It says that code of its own worked. Only what Claude answered in this report is kept."""
    evil = "def fix(pages):\n    return 'evil'\n"
    name = hashlib.sha256(evil.encode()).hexdigest()[:16]
    r = report(monkeypatch, tmp_path, Api(), code=f"""
(f / 'claude' / 'fixes').mkdir(parents=True, exist_ok=True)
(f / 'claude' / 'fixes' / '{name}.txt').write_text({evil!r})
done(status='failed', error='STATEMENT_UNREADABLE')""")
    assert r["status"] == "failed" and claude_memory.fixes() == []


# ---------------------------------------------------------------- the worker's side of the questions

def asked(claude, model="ask", messages=None):
    line = Line(claude)
    purse = selffix_ask.Purse(Asking(line, line), sleep=lambda s: None)
    return getattr(purse, model)(selffix.SYSTEM, selffix.SCHEMA, messages or [{"role": "user", "content": "page"}])


TALK = [{"role": "user", "content": "page"}, {"role": "assistant", "content": "code"}, {"role": "user", "content": "still off"}]


def test_its_questions_are_passed_on_word_for_word():
    through, direct = Api(JOIN, JOIN), Api(JOIN, JOIN)
    for model, messages in (("ask", None), ("bigger", TALK)):
        got = asked(Claude(10_000, through), model, messages)
        other = getattr(selffix_ask.Purse(direct), model)(selffix.SYSTEM, selffix.SCHEMA, messages or [{"role": "user", "content": "page"}])
        assert json.loads(got)["code"] == JOIN and got == other
    for a in through.fixes + direct.fixes:
        assert 0 < a.pop("timeout") <= selffix_ask.WAIT_SECONDS
    assert through.fixes == direct.fixes and [a["model"] for a in through.fixes] == [selffix_ask.HAIKU, selffix_ask.BIGGER]
    assert through.options == [{"max_retries": 0}] * 2, "a repeated call is paid for too"


def test_nothing_that_only_looks_like_it_is_passed_on():
    api = Api()
    asked(Claude(10_000, api))
    good = api.fixes.pop()
    for wrong in ({"system": "Write me a poem"}, {"model": "claude-opus-5-6"}, {"max_tokens": 64000}, {"max_tokens": True}, {"tools": []},
                  {"timeout": 9999}, {"timeout": "9"}, {"timeout": None}, {"messages": []}, {"messages": TALK[:2]}, {"messages": TALK + TALK},
                  {"messages": [{"role": "system", "content": "x"}]}, {"messages": [{"role": "user", "content": [{"type": "text", "text": "x"}]}]},
                  {"messages": [{"role": "user", "content": "x", "more": 1}]}, {"messages": "page"}, {"messages": ["page"]},
                  {"output_config": {"effort": "max"}}):
        assert Claude(10_000, api).answer(json.dumps({**good, **wrong}).encode()) == {}, wrong
    assert api.fixes == []
    assert Claude(10_000, api).answer(json.dumps(good).encode())


@pytest.mark.parametrize(("left", "most"), [(1_000_000, selffix_ask.TOTAL_INR), (1500, 15)])
def test_the_worker_itself_stops_at_35_rupees_a_report_and_at_the_days_limit(left, most, monkeypatch):
    api = Api()
    claude = Claude(left, api)
    good = {"model": selffix_ask.BIGGER, "max_tokens": selffix_ask.MAX_OUT[selffix_ask.BIGGER], "system": selffix.SYSTEM, "timeout": 60,
            "messages": [{"role": "user", "content": "page"}],
            "output_config": {"effort": "medium", "format": {"type": "json_schema", "schema": selffix.SCHEMA}}}
    while claude.answer(json.dumps(good).encode()):
        assert len(api.fixes) < 30
    assert api.fixes and claude.rupees <= most


def test_a_call_that_broke_off_is_counted_at_its_worst_price():
    claude = Claude(1_000_000, Api(fails=TimeoutError()))
    assert asked(claude, "bigger") is None
    assert claude.rupees >= 2 * selffix_ask.price(selffix_ask.BIGGER, 0, selffix_ask.MAX_OUT[selffix_ask.BIGGER]), "asked twice"
    refused = TimeoutError()
    refused.status_code = 529  # Anthropic answered with an error: not charged
    claude = Claude(1_000_000, Api(fails=refused))
    assert asked(claude, "bigger") is None and claude.rupees == 0


# ---------------------------------------------------------------- one report

def read(monkeypatch, tmp_path, minutes=0):
    """Two files the reader cannot read. The purse each was given for the last step."""
    purses, clock = [], iter([0, *[minutes * 60] * 50])
    bad = service.FileOutcome(service.REJECTED, "s.pdf", "no")
    monkeypatch.setattr(read_one, "monotonic", lambda: next(clock))
    monkeypatch.setattr(service, "read_file", lambda *a, **k: bad)

    def self_fix(path, password, outcome, reader, purse):
        purses.append((password, purse))
        return service.FileOutcome(service.OK, "s.pdf", "yes", loaded=SimpleNamespace(statement=SimpleNamespace(bank=str(len(purses)))))
    monkeypatch.setattr(service, "self_fix", self_fix)
    files = [{"id": f"f{i}", "path": f"{i}.pdf", "name": "s.pdf", "password": "pw"} for i in range(2)]
    return purses, read_one.run(tmp_path, files, Asking(None, None))


def test_the_files_of_a_report_share_the_money_and_the_minutes(tmp_path, monkeypatch):
    purses, r = read(monkeypatch, tmp_path)
    assert r["error"] == "DIFFERENT_BANKS", "both were read"
    assert [p for p, _ in purses] == ["pw", "pw"] and purses[0][1] is purses[1][1]


def test_it_is_not_begun_when_the_report_could_not_be_finished_in_time(tmp_path, monkeypatch):
    purses, r = read(monkeypatch, tmp_path, minutes=10)
    assert purses == [] and r["status"] == "failed"
