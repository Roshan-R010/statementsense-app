from datetime import date
from decimal import Decimal as D

from analyser import service
from analyser.analysis import analyse
from analyser.engine import LoadedStatement
from analyser.model import Statement, Transaction
from analyser.verify import verify

from cloud_worker.convert import no_report, ready


def loaded(*balances, own=None, **more):
    """Invented: 1,000 to start with, then +500, -200, +100.50 with the balances given."""
    moves = [(D(500), D(0)), (D(0), D(200)), (D("100.50"), D(0))]
    st = Statement(bank="Sample Bank", account_holder="SAMPLE TRADERS", account_no="000011114821", opening_balance=D(1000),
                   period_from=date(2026, 10, 1), period_to=date(2026, 12, 31), page_count=1, transactions=[
                       Transaction(date(2026, 10 + i, 19), f"NEFT SAMPLE PARTY {i}", credit=c, debit=d, balance=D(b), page_no=3)
                       for i, ((c, d), b) in enumerate(zip(moves, balances, strict=True))], **more)
    return LoadedStatement(st, verify(st), "x.pdf", own_numbers=own)


def result(ls, status):
    return ready(service.FileOutcome(status, "x.pdf", "said", ls), analyse([ls]))


def test_numbers_are_paise_and_every_month_is_listed():
    r = result(loaded("1500", "1300", "1400.50"), service.OK)
    assert (r["status"], r["problem"], r["accountEnd"], r["entryCount"]) == ("ready", None, "4821", 3)
    assert (r["moneyIn"], r["moneyOut"]) == (60050, 20000)
    assert [m["month"] for m in r["months"]] == ["2026-10", "2026-11", "2026-12"]
    o = r["report"]["overview"]
    assert (o["net"], o["openingBalance"], o["closingBalance"]) == (40050, 100000, 140050)
    assert sum(p["amount"] for p in r["report"]["parties"]["paidIn"]) == r["moneyIn"]


def test_the_statements_own_wrong_number_is_suspicious():
    r = result(loaded("1500", "890", "990.50", own=True), service.SUSPICIOUS)
    p = r["problem"]
    assert (r["status"], p["kind"], p["entries"], p["checked"]) == ("ready_suspicious", "suspicious", 1, 3)
    assert p["short"] == "19 Nov is off by ₹410. Check it by hand."
    assert p["long"] == "1 of 3 entries does not add up: page 3, 19 Nov, gap of ₹410."
    assert p["places"][0] | {"description": ""} == {"page": 3, "date": "2026-11-19", "description": "", "shouldBe": 130000, "printed": 89000, "gap": 41000}
    assert not any("SUSPICIOUS" in f["text"] for f in r["report"]["overview"]["worthALook"]), "said once, in the red box"


def test_a_gap_our_reader_left_is_never_called_suspicious():
    r = result(loaded("1500", "890", "990.50", own=False), service.CHECK)
    assert (r["status"], r["problem"]["kind"]) == ("ready_check", "check")
    assert "suspicious" not in str(r).lower()


def test_only_the_opening_balance_differs():
    ls = loaded("1500", "1300", "1400.50", printed_opening=D(900))
    assert ls.opening_unclear
    p = result(ls, service.CHECK)["problem"]
    assert (p["kind"], p["entries"], p["places"]) == ("check", 0, [])
    assert "opening balance" in p["long"]


def test_what_did_not_become_a_report():
    def of(status, ls=None):
        r = no_report(service.FileOutcome(status, "x.pdf", "said", ls))
        return r["status"], r.get("error")
    assert of(service.NEEDS_PASSWORD) == ("needs_password", None)
    assert of(service.WRONG_PASSWORD) == ("needs_password", "WRONG_PASSWORD")
    assert of(service.UNREADABLE) == ("failed", "STATEMENT_UNREADABLE")
    assert of(service.REJECTED) == ("failed", "FORMAT_NOT_SUPPORTED")
    assert of(service.REJECTED, loaded("1", "2", "3")) == ("failed", "STATEMENT_UNREADABLE")
