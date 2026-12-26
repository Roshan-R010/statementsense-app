"""One read statement -> what the website shows (contracts/v2/types.ts). Money becomes paise."""
from __future__ import annotations

from datetime import date
from decimal import ROUND_HALF_UP, Decimal

from analyser import service
from analyser.fmt import inr
from analyser.sections.parties import _side
from analyser.sections.suspicion import check_pages, gap_amount, opening_differs, page_list

STATUS = {service.OK: "ready", service.CHECK: "ready_check", service.SUSPICIOUS: "ready_suspicious"}
MOST = 50  # places and parties listed


def paise(x: Decimal | None) -> int | None:
    return None if x is None else int((x * 100).quantize(Decimal(1), ROUND_HALF_UP))


def day(d: date) -> str:
    return f"{d.day} {d:%b}"


def no_report(outcome) -> dict:
    """A statement that did not become a report."""
    if outcome.status == service.NEEDS_PASSWORD:
        return {"status": "needs_password", "message": outcome.message}
    if outcome.status == service.WRONG_PASSWORD:
        return {"status": "needs_password", "error": "WRONG_PASSWORD"}
    unknown = outcome.status == service.REJECTED and (outcome.loaded is None or not outcome.loaded.check.rows_checked
                                                      or outcome.loaded.statement.bank == service.UNKNOWN)
    return {"status": "failed", "error": "FORMAT_NOT_SUPPORTED" if unknown else "STATEMENT_UNREADABLE"}


def problem(loaded, report) -> dict | None:
    """The red box. "check" is a gap our reader left or an opening balance to compare: never called suspicious."""
    if loaded.check.ok:
        return None
    st, check = loaded.statement, loaded.check
    places = []
    for b in check.breaks[:MOST]:
        t = st.transactions[b.index]
        places.append({"page": t.page_no, "date": t.date.isoformat(), "description": t.description[:200],
                       "shouldBe": paise(b.expected), "printed": paise(b.printed),
                       "gap": None if b.printed is None else paise(abs(b.printed - b.expected))})
    n, off, pages = len(check.breaks), gap_amount(check), check_pages(loaded)
    where = f"{st.place} {page_list(pages)}" if len(pages) == 1 else f"{st.place}s {page_list(pages)}"
    if n == 1:
        when = day(st.transactions[check.breaks[0].index].date)
        short = f"{when} is off by ₹{inr(off)}. Check it by hand." if off else f"{when} does not add up. Check it by hand."
        long = f"1 of {check.rows_checked} entries does not add up: {where}, {when}{f', gap of ₹{inr(off)}' if off else ''}."
    elif n:
        short = f"{n} entries do not add up. Check them by hand."
        long = f"{n} of {check.rows_checked} entries do not add up: {where}{f', ₹{inr(off)} in all' if off else ''}."
    elif loaded.opening_unclear:
        short, long = "The opening balance is different. Check it by hand.", opening_differs(st)
    else:
        short = "The totals do not match the entries. Check them by hand."
        long = " ".join(report.suspicious[0].totals) if report.suspicious else short
    return {"kind": "suspicious" if loaded.suspicious else "check", "entries": n, "checked": check.rows_checked,
            "short": short, "long": long, "places": places}


def ready(outcome, report) -> dict:
    """The row on the workspace page, and the whole report page. `report` is analyse([outcome.loaded])."""
    loaded = outcome.loaded
    st, total = loaded.statement, report.cashflow.total
    months = [{"month": f"{m.month:%Y-%m}", "moneyIn": paise(m.credit), "moneyOut": paise(m.debit)} for m in report.cashflow.months]
    # The first lines repeat what the red box says
    repeats = len(report.suspicious) + int(loaded.reader_gap) + int(loaded.opening_unclear)
    parties = {side: [{"name": p.name, "amount": paise(p.amount), "entries": p.entries}
                      for p in _side(report.transactions, credit=side == "paidIn")[:MOST]] for side in ("paidIn", "paidOut")}
    returned = [{"date": b.date.isoformat(), "chequeNo": b.cheque_no, "amount": paise(b.amount), "reason": b.reason,
                 "direction": b.direction} for b in report.returns.bounces]
    returned += [{"date": t.txn.date.isoformat(), "chequeNo": "", "amount": paise(abs(t.txn.amount)), "reason": t.reason,
                  "direction": ""} for t in report.returns.transfer_returns]
    page = {
        "title": report.borrower or st.bank,
        "overview": {
            "moneyIn": paise(total.credit), "moneyOut": paise(total.debit), "net": paise(total.credit - total.debit),
            "averageBalance": paise(total.avg_balance), "openingBalance": paise(st.opening_balance),
            "closingBalance": paise(st.transactions[-1].balance) if st.transactions else None,
            "worthALook": [{"level": f.level, "text": f.text} for f in report.flags[repeats:]],
        },
        "cashflow": [{**row, "averageBalance": paise(m.avg_balance), "entriesIn": int(m.cr_entries),
                      "entriesOut": int(m.dr_entries), "returns": m.returns or 0}
                     for row, m in zip(months, report.cashflow.months, strict=True)],
        "loansAndReturns": {
            "loans": [{"lender": x.lender, "type": x.type, "emi": paise(x.emi), "paid": paise(x.paid_total),
                       "received": paise(x.received_total), "payments": x.payments,
                       "missedMonths": [f"{m:%Y-%m}" for m in x.months_missed]} for x in report.loans],
            "returns": sorted(returned, key=lambda r: r["date"]),
        },
        "parties": parties,
        "checks": [{"name": c.name, "ok": c.ok, "detail": c.detail} for c in report.checks],
    }
    return {
        "status": STATUS[outcome.status], "message": outcome.message, "bank": st.bank, "holder": report.borrower,
        "accountEnd": st.account_no[-4:] or None,
        "periodFrom": st.period_from and st.period_from.isoformat(), "periodTo": st.period_to and st.period_to.isoformat(),
        "entryCount": len(st.transactions), "moneyIn": paise(total.credit), "moneyOut": paise(total.debit),
        "months": months, "problem": problem(loaded, report), "report": page,
    }
