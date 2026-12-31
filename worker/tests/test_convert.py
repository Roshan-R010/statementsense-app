from datetime import date
from decimal import Decimal as D

from analyser import service
from analyser.analysis import analyse
from analyser.engine import LoadedStatement
from analyser.model import Statement, Transaction
from analyser.verify import verify

from cloud_worker.convert import different_banks, failed, ready
from cloud_worker.details import flags, plain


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


def test_a_month_nobody_gave_us_is_named_and_not_called_a_mistake():
    x = later("1650.50")
    x.statement.period_from, x.statement.period_to = date(2027, 2, 1), date(2027, 2, 28)
    x.statement.transactions[0].date = date(2027, 2, 5)
    two = [loaded("1500", "1300", "1400.50"), x]
    r = ready([service.FileOutcome(service.OK, "", "", ls) for ls in two], analyse(two))
    p = r["problem"]
    assert (r["status"], p["kind"], p["missing"], p["entries"], p["places"]) == ("ready_check", "check", "January 2027", 0, [])
    assert p["short"] == "No statement for January 2027."
    assert p["long"] == ("No statement was given for January 2027. The balance went from ₹1,400.50 to ₹1,650.50 in that time, so some entries "
                         "are not in this report. To include them, make a new report with that statement too.")
    assert all(c["ok"] for c in r["report"]["checks"])
    assert [(m["month"], m.get("noStatement"), m["averageBalance"] is None) for m in r["report"]["cashflow"]] == [
        ("2026-10", None, False), ("2026-11", None, False), ("2026-12", None, False), ("2027-01", True, True), ("2027-02", None, False)]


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
    assert [of(s) for s in (service.NOT_STATEMENT, service.SCAN, service.UNSAFE)] == ["NOT_A_STATEMENT", "SCAN_NOT_SUPPORTED", "FILE_NOT_SAFE"]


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


def test_flags_are_short_sentences_with_their_section():
    from analyser.sections.flags import Flag
    said = flags([Flag("info", "Loan money received: SHOP 24 FINANCE 5,00,000; BAJAJ FINANCE 900"),
                  Flag("watch", "Same party pays in and is paid out: A; B (X) (in 2,00,000, out 1,50,000); C (in 3,00,000, out 1,00,000) +2 more"),
                  Flag("watch", "BANK LOAN RECOVERY: paid in pieces in Nov 2026"),
                  Flag("watch", "Money out almost equals money in (9,95,000 out of 10,00,000 in) and little is kept: average balance -1,200"),
                  Flag("info", "Party not shown by the bank for 5,000 in and 700 out"),
                  Flag("watch", "A note nobody expected"),
                  Flag("high", "6 bounce(s) for insufficient funds, 2,35,000 in total: 26 May, 29 May +4 more"),
                  Flag("high", "1 of the borrower's own cheque(s) returned (charge only, reason not shown): 01 Nov 2026")])
    assert [(f["level"], f.get("section"), f["text"]) for f in said] == [
        ("high", "returns", "6 payments bounced for insufficient funds, ₹2,35,000 in total"),
        ("high", "returns", "1 more cheque came back on 1 Nov 2026. The bank gives no reason."),
        ("watch", "parties", "A; B (X) pays in (₹2,00,000) and is paid out (₹1,50,000)"),
        ("watch", "parties", "C pays in (₹3,00,000) and is paid out (₹1,00,000)"),
        ("watch", "parties", "2 more parties pay in and are paid out"),
        ("watch", "loans", "Bank Loan Recovery: the EMI was paid in parts in Nov 2026"),
        ("watch", "cashflow", "Almost everything that comes in goes out. Average balance is −₹1,200."),
        ("watch", None, "A note nobody expected"),
        ("info", "loans", "New loan received from SHOP 24 FINANCE, ₹5,00,000"),
        ("info", "loans", "New loan received from Bajaj Finance, ₹900"),
        ("info", "unknown", "The bank shows no party name for ₹5,000 in and ₹700 out")]


def busy():
    """Invented: 4 months with an EMI (November in two parts), rent, cheques, a bounce, cash and a nameless entry."""
    rows, balance = [], D(500000)

    def add(when, text, debit=0, credit=0, cheque=""):
        nonlocal balance
        balance += D(credit) - D(debit)
        rows.append(Transaction(when, text, debit=D(debit), credit=D(credit), balance=balance, cheque_no=cheque))
    for m in (9, 10, 11, 12):
        add(date(2026, m, 1), "BY CASH DEPOSIT", credit=200000)
        add(date(2026, m, 3), "NEFT-SAMPLE LANDLORD", debit=22000)
        if m == 11:
            add(date(2026, m, 5), "ACH D- BAJAJ FINANCE LTD-12345678", debit=11000)
            add(date(2026, m, 7), "ACH D- BAJAJ FINANCE LTD-12345678", debit=7000)
        else:
            add(date(2026, m, 5), "ACH D- BAJAJ FINANCE LTD-12345678", debit=18000)
        add(date(2026, m, 9), "CHQ PAID SAMPLE STORES", debit=50000, cheque=f"00041{m % 10}")
    add(date(2026, 12, 11), "CHQ PAID SAMPLE STORES", debit=40000, cheque="000431")
    add(date(2026, 12, 11), "REJECT: INSUFFICIENT FUNDS CHQ RETURN", credit=40000, cheque="000431")
    add(date(2026, 12, 12), "IMPS/000000000002", credit=38000)
    st = Statement(bank="Sample Bank", account_holder="SAMPLE TRADERS", account_no="000011114821", opening_balance=D(500000),
                   period_from=date(2026, 9, 1), period_to=date(2026, 12, 15), page_count=1, transactions=rows)
    return LoadedStatement(st, verify(st), "x.pdf")


def test_the_lists_add_up_to_the_totals():
    r = result(busy(), service.OK)
    page, d = r["report"], r["report"]["details"]
    assert d["statements"] == [{"fileName": "x.pdf", "bank": "Sample Bank", "accountEnds": "4821", "periodFrom": "2026-09-01", "periodTo": "2026-12-15",
                                "openingBalance": 50000000, "closingBalance": page["overview"]["closingBalance"], "entries": r["entryCount"]}]
    for side in ("moneyIn", "moneyOut"):
        months = {m["month"]: m[side] for m in page["cashflow"]}
        for m in d["partiesByMonth"]:
            s = m[side]
            assert s["total"] == months[m["month"]] == sum(p["amount"] for p in s["rows"]) + (s["rest"] or {"amount": 0})["amount"]
            assert s["entries"] == sum(p["entries"] for p in s["rows"]) + (s["rest"] or {"entries": 0})["entries"]
        assert sum(m["amount"] for m in d["modes"][side]) == r[side]
        assert round(sum(m["percent"] for m in d["modes"][side]), 1) == 100
    for x in d["recurring"]:
        assert (x["total"], x["payments"]) == (sum(i["total"] for i in x["lines"]), sum(i["payments"] for i in x["lines"]))
    for x in d["loans"]:
        assert x["paid"] == sum(e["paid"] for e in x["entries"])


def test_each_list_has_its_entries():
    d = result(busy(), service.OK)["report"]["details"]
    lender, = d["loans"]
    assert (lender["emi"], lender["paid"], lender["payments"]) == (1800000, 7200000, 5)
    assert lender["about"] == "Finance company. The November EMI was paid in parts."
    assert [e["what"] for e in lender["entries"]].count("Part of the November EMI") == 2
    bounce, = d["returns"]
    assert (bounce["date"], bounce["amount"], bounce["kind"], bounce["chequeNo"]) == ("2026-12-11", 4000000, "funds", "431")
    assert (len(d["cheques"]["issued"]), len(d["cheques"]["returned"])) == (5, 1)
    assert [(u["date"], u["moneyIn"]) for u in d["unknown"]["listed"]] == [("2026-12-12", 3800000)]
    assert d["partiesByMonth"][0]["moneyIn"]["rows"][0]["name"] == "Cash deposits"


def test_many_small_parties_are_added_up():
    from analyser.sections.parties import PartyRow
    from cloud_worker.details import party_side
    rows = [PartyRow(f"P{i}", f"P{i}", D(10000), 1) for i in range(53)] + [PartyRow("Txn total < 5K", "_SMALL", D(70), 7)]
    s = party_side(rows, D(530070), 60, out=True)
    assert (len(s["rows"]), s["rest"]) == (50, {"name": "Other parties", "amount": 3007000, "entries": 10})
