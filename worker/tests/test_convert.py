from datetime import date
from decimal import Decimal as D

from analyser import service
from analyser.analysis import analyse
from analyser.engine import LoadedStatement
from analyser.model import Statement, Transaction
from analyser.verify import verify

from cloud_worker.convert import different_banks, failed, plain, ready


def loaded(*balances, own=None, **more):
    """Invented: 1,000 to start with, then +500, -200, +100.50 with the balances given."""
    moves = [(D(500), D(0)), (D(0), D(200)), (D("100.50"), D(0))]
    st = Statement(bank="Sample Bank", account_holder="SAMPLE TRADERS", account_no="000011114821", opening_balance=D(1000),
                   period_from=date(2026, 10, 1), period_to=date(2026, 12, 31), page_count=1, transactions=[
                       Transaction(date(2026, 10 + i, 19), f"NEFT SAMPLE PARTY {i}", credit=c, debit=d, balance=D(b), page_no=3)
                       for i, ((c, d), b) in enumerate(zip(moves, balances, strict=True))], **more)
    return LoadedStatement(st, verify(st), "x.pdf", own_numbers=own)


def result(ls, status):
    return ready([service.FileOutcome(status, "x.pdf", "said", ls)], analyse([ls]))


def test_numbers_are_paise_and_every_month_is_listed():
    r = result(loaded("1500", "1300", "1400.50"), service.OK)
    assert (r["status"], r["problem"], r["accountEnds"], r["entryCount"]) == ("ready", None, ["4821"], 3)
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
    assert p["places"][0] | {"description": ""} == {"fileName": "x.pdf", "page": 3, "date": "2026-11-19", "description": "", "shouldBe": 130000, "printed": 89000, "gap": 41000}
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


def test_several_statements_in_one_report():
    good, bad = loaded("1500", "1300", "1400.50"), loaded("1500", "890", "990.50", own=True)
    good.file_name, bad.file_name = "good.pdf", "bad.pdf"
    bad.statement.account_no = "000011119999"
    r = ready([service.FileOutcome(service.SUSPICIOUS, "", "", bad), service.FileOutcome(service.OK, "", "", good)], analyse([bad, good]))
    assert (r["status"], sorted(r["accountEnds"]), r["entryCount"], r["moneyIn"]) == ("ready_suspicious", ["4821", "9999"], 6, 120100)
    assert r["problem"]["long"] == "1 of 6 entries does not add up: bad.pdf, page 3, 19 Nov, gap of ₹410."
    assert r["problem"]["places"][0]["fileName"] == "bad.pdf"
    assert r["report"]["overview"]["openingBalance"] is None, "two accounts have no one opening balance"


def later(first_balance):
    """The same account's next statement, which adds up by itself and starts at 1,400.50 or somewhere else."""
    b = D(first_balance)
    st = Statement(bank="Sample Bank", account_holder="SAMPLE TRADERS", account_no="000011114821", opening_balance=b,
                   period_from=date(2027, 1, 1), period_to=date(2027, 1, 31), page_count=1, transactions=[
                       Transaction(date(2027, 1, 5), "NEFT SAMPLE PARTY", credit=D(100), debit=D(0), balance=b + 100, page_no=1)])
    return LoadedStatement(st, verify(st), "jan.pdf")


def test_statements_that_do_not_join_are_not_called_ready():
    def both(x):
        two = [loaded("1500", "1300", "1400.50"), x]
        report = analyse(two)
        r = ready([service.FileOutcome(service.OK, "", "", ls) for ls in two], report)
        assert (r["status"] == "ready") == report.all_checks_ok == (r["problem"] is None), "the website and the PDF say the same"
        return r
    assert both(later("1400.50"))["status"] == "ready"
    r = both(later("1650.50"))
    p = r["problem"]
    assert (r["status"], p["kind"], p["entries"], p["places"]) == ("ready_check", "check", 0, [])
    assert p["short"] == "The statements do not join up. Check them by hand."
    assert p["long"] == "Account ending 4821: 5 Jan prints a balance of ₹1,751, but the entries before it lead to ₹1,501."
    assert "suspicious" not in str(r).lower()


def test_any_other_failed_check_is_shown_too():
    ls = loaded("1500", "1300", "1400.50")
    report = analyse([ls])
    report.checks[-1].ok, report.checks[-1].detail = False, "a vs b"
    r = ready([service.FileOutcome(service.OK, "", "", ls)], report)
    assert (r["status"], r["problem"]["short"]) == ("ready_check", "Some totals do not match. Check them by hand.")
    assert r["problem"]["long"] == f"{report.checks[-1].name}: a vs b."


def test_the_same_statement_twice_is_counted_once():
    a, b = loaded("1500", "1300", "1400.50"), loaded("1500", "1300", "1400.50")
    r = ready([service.FileOutcome(service.OK, "", "", x) for x in (a, b)], analyse([a, b]))
    assert (r["entryCount"], r["moneyIn"], r["accountEnds"]) == (3, 60050, ["4821"])


def test_banks():
    a, b, new = loaded("1", "2", "3"), loaded("1", "2", "3"), loaded("1", "2", "3")
    b.statement.bank, new.statement.bank = "Other Bank", "New bank"
    assert different_banks([a, b]) and not different_banks([a, a]) and not different_banks([a, new])


def test_the_bank_is_shown_by_its_name():
    b = loaded("1", "2", "3")
    b.statement.bank = "union"
    outcome = service.FileOutcome(service.OK, "x.pdf", "said", b)
    assert ready([outcome], analyse([b]))["bank"] == "Union Bank of India"


def test_why_a_statement_failed():
    def of(status, ls=None):
        return failed(service.FileOutcome(status, "x.pdf", "said", ls))
    assert of(service.UNREADABLE) == "STATEMENT_UNREADABLE"
    assert of(service.REJECTED) == "FORMAT_NOT_SUPPORTED"
    assert of(service.REJECTED, loaded("1", "2", "3")) == "STATEMENT_UNREADABLE"


def test_notes_are_in_plain_words():
    for pdf, website in {
        "1 bounce(s) for insufficient funds, 25,000 in total: 12 Nov 2026": "1 bounce for insufficient funds, ₹25,000 in total: 12 Nov 2026",
        "1 of the borrower's own cheque(s) returned": "1 of the borrower's own cheques returned",
        "2 of the borrower's own cheque(s) returned (charge only, reason not shown): 1 Nov 2026, 3 Nov 2026":
            "2 of the borrower's own cheques returned (charge only, reason not shown): 1 Nov 2026, 3 Nov 2026",
        "3 return charge(s) without the returned entry in the statement (Nov 2026)": "3 return charges without the returned entry in the statement (Nov 2026)",
        "Balance below zero on 2 day(s); lowest -500 on 03 Apr 2026": "Balance below zero on 2 days; lowest −₹500 on 03 Apr 2026",
        "Paying 1 lender(s); usual EMIs add up to about 25,000 a month": "Paying 1 lender; usual EMIs add up to about ₹25,000 a month",
        "Loan money received: Shop 24 Finance 5,00,000; Bajaj 900": "Loan money received: Shop 24 Finance ₹5,00,000; Bajaj ₹900",
        "Money out almost equals money in (9,95,000 out of 10,00,000 in) and little is kept: average balance 1,200":
            "Money out almost equals money in (₹9,95,000 out of ₹10,00,000 in) and little is kept: average balance ₹1,200",
        "Same party pays in and is paid out: A1 TRADERS (in 2,00,000, out 1,50,000) +2 more": "Same party pays in and is paid out: A1 TRADERS (in ₹2,00,000, out ₹1,50,000) +2 more",
        "Cash deposits are 30% of money in (3,00,000)": "Cash deposits are 30% of money in (₹3,00,000)",
        "Party not shown by the bank for 5,000 in and 700 out": "Party not shown by the bank for ₹5,000 in and ₹700 out",
        "Gap: no statement covers 2026-03-01 to 2026-03-31": "Gap: no statement covers 1 Mar 2026 to 31 Mar 2026",
        "Sample Finance: no payment in Nov 2026": "Sample Finance: no payment in Nov 2026",
    }.items():
        assert plain(pdf) == website
