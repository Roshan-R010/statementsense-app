"""The read statements of one report -> what the website shows (contracts/v2/types.ts). Money becomes paise."""
from __future__ import annotations

import re
from datetime import date
from decimal import ROUND_HALF_UP, Decimal

from analyser import service
from analyser.fmt import inr
from analyser.report.render import _bank_names
from analyser.sections.parties import _side
from analyser.sections.suspicion import check_pages, gap_amount, opening_differs, page_list

STATUS = {service.OK: "ready", service.CHECK: "ready_check", service.SUSPICIOUS: "ready_suspicious"}
MOST = 50  # places and parties listed


def paise(x: Decimal | None) -> int | None:
    return None if x is None else int((x * 100).quantize(Decimal(1), ROUND_HALF_UP))


def day(d: date) -> str:
    return f"{d.day} {d:%b}"


_N = r"(-?\d[\d,]*)"
# Where the notes of the report say an amount. Dates, counts and party names also have numbers, so each place is named.
_AMOUNTS = [re.compile(p) for p in (
    rf"(?<=, ){_N}(?= in total)", rf"(?<=; lowest ){_N}(?= on )", rf"(?<=Most drawn: ){_N}(?= on )",
    rf"(?<=add up to about ){_N}(?= a month)", rf"(?<=in \(){_N}(?= out of )", rf"(?<= out of ){_N}(?= in\) )",
    rf"(?<=average balance ){_N}$", rf"(?<=\(in ){_N}(?=, out )", rf"(?<=, out ){_N}(?=\))", rf"(?<=% of money in \(){_N}(?=\)$)",
    rf"(?<=by the bank for ){_N}(?= in and )", rf"(?<= in and ){_N}(?= out$)")]


def plain(text: str) -> str:
    """A note of the PDF in the website's words: "1 bounce(s) ..., 25,000 in total" -> "1 bounce ..., ₹25,000 in total"."""
    text = text.replace("own cheque(s)", "own cheques")  # "1 of the borrower's own cheques"
    text = re.sub(r"\b(\d+)( [^\d(]*?)\(s\)", lambda m: m[1] + m[2] + ("" if m[1] == "1" else "s"), text)
    text = re.sub(r"\b(\d{4})-(\d\d)-(\d\d)\b", lambda m: f"{date(*map(int, m.groups())):%d %b %Y}".lstrip("0"), text)
    for place in _AMOUNTS:
        text = place.sub(lambda m: m[1].replace("-", "−₹") if m[1].startswith("-") else f"₹{m[1]}", text)
    if text.startswith("Loan money received: "):
        text = re.sub(rf" {_N}(?=; |$)", r" ₹\1", text)
    return text


def failed(outcome) -> str:
    """Why a statement cannot go into a report: an ErrorCode."""
    unknown = outcome.status == service.REJECTED and (outcome.loaded is None or not outcome.loaded.check.rows_checked
                                                      or outcome.loaded.statement.bank == service.UNKNOWN)
    return "FORMAT_NOT_SUPPORTED" if unknown else "STATEMENT_UNREADABLE"


def different_banks(loaded: list) -> bool:
    """A bank we could not name ("New bank") proves nothing."""
    return len({ls.statement.bank for ls in loaded} - {"New bank"}) > 1


def failed_checks(loaded: list, report) -> dict | None:
    """Every statement adds up by itself, but a check of the whole report failed. The PDF is red then, so we say it too."""
    names = [c for c in report.checks if not c.ok]
    if not names:
        return None
    joins = [(acc, b) for acc, v in report.account_checks for b in v.breaks]
    lines = [f"Account ending {acc.account_no[-4:] or '?'}: {day(date.fromisoformat(b.date))} " + (
        "has no balance to compare." if b.printed is None else
        f"prints a balance of ₹{inr(b.printed)}, but the entries before it lead to ₹{inr(b.expected)}.") for acc, b in joins[:3]]
    if len(joins) > 3:
        lines.append(f"And {len(joins) - 3} more.")
    others = [c for c in names if not c.name.endswith("statements join up")]
    lines += [f"{c.name}{f': {c.detail}' if c.detail else ''}." for c in others]
    return {"kind": "check", "entries": 0, "checked": sum(ls.check.rows_checked for ls in loaded),
            "short": "Some totals do not match. Check them by hand." if others else "The statements do not join up. Check them by hand.",
            "long": " ".join(lines), "places": []}


def problem(loaded: list, report) -> dict | None:
    """The red box. "check" is a gap our reader left or an opening balance to compare: never called suspicious."""
    off = [ls for ls in loaded if not ls.check.ok]
    if not off:
        return failed_checks(loaded, report)
    several = len(loaded) > 1
    n, checked = sum(len(ls.check.breaks) for ls in off), sum(ls.check.rows_checked for ls in loaded)
    places, where, other = [], [], []
    for ls in off:
        st, named = ls.statement, f"{ls.file_name}, " if several else ""
        for b in ls.check.breaks:
            t = st.transactions[b.index]
            places.append({"fileName": ls.file_name, "page": t.page_no, "date": t.date.isoformat(), "description": t.description[:200],
                           "shouldBe": paise(b.expected), "printed": paise(b.printed),
                           "gap": None if b.printed is None else paise(abs(b.printed - b.expected))})
        if ls.check.breaks:
            pages = check_pages(ls)
            where.append(f"{named}{st.place}{'' if len(pages) == 1 else 's'} {page_list(pages)}")
        elif ls.opening_unclear:
            other.append(f"{ls.file_name}: {opening_differs(st)}" if several else opening_differs(st))
        else:
            totals = next((x.totals for x in report.suspicious if x.statement_no == st.statement_no), [])
            other.append((f"{ls.file_name}: " if several else "") + (" ".join(totals) or "The totals do not match the entries."))
    gap = sum((gap_amount(ls.check) for ls in off), Decimal(0))
    if n == 1:
        when = day(date.fromisoformat(places[0]["date"]))
        short = f"{when} is off by ₹{inr(gap)}. Check it by hand." if gap else f"{when} does not add up. Check it by hand."
        long = f"1 of {checked} entries does not add up: {where[0]}, {when}{f', gap of ₹{inr(gap)}' if gap else ''}."
    elif n:
        short = f"{n} entries do not add up. Check them by hand."
        long = f"{n} of {checked} entries do not add up: {'; '.join(where)}{f', ₹{inr(gap)} in all' if gap else ''}."
    else:
        short = ("The opening balance is different. Check it by hand." if all(ls.opening_unclear for ls in off)
                 else "The totals do not match the entries. Check them by hand.")
        long = ""
    return {"kind": "suspicious" if any(ls.suspicious for ls in off) else "check", "entries": n, "checked": checked,
            "short": short, "long": " ".join([long, *other]).strip(), "places": places[:MOST]}


def ready(outcomes: list, report) -> dict:
    """The row on the workspace page, and the whole report page. `report` is analyse() of the outcomes' statements."""
    loaded = [o.loaded for o in outcomes]
    statements, total = [ls.statement for ls in loaded], report.cashflow.total
    only = report.accounts[0] if len(report.accounts) == 1 else None
    bank = next((st.bank for st in statements if st.bank != "New bank"), statements[0].bank)
    bank = _bank_names().get(bank, bank)  # "union" -> "Union Bank of India", as in the PDF
    worst = max((o.status for o in outcomes), key=list(STATUS).index)
    status, wrong = STATUS[worst], problem(loaded, report)
    if wrong and status == "ready":
        status = "ready_check"
    froms, tos = [st.period_from for st in statements if st.period_from], [st.period_to for st in statements if st.period_to]
    months = [{"month": f"{m.month:%Y-%m}", "moneyIn": paise(m.credit), "moneyOut": paise(m.debit)} for m in report.cashflow.months]
    # The first lines repeat what the red box says
    repeats = len(report.suspicious) + sum(int(ls.reader_gap) + int(ls.opening_unclear) for ls in loaded)
    parties = {side: [{"name": p.name, "amount": paise(p.amount), "entries": p.entries}
                      for p in _side(report.transactions, credit=side == "paidIn")[:MOST]] for side in ("paidIn", "paidOut")}
    returned = [{"date": b.date.isoformat(), "chequeNo": b.cheque_no, "amount": paise(b.amount), "reason": b.reason,
                 "direction": b.direction} for b in report.returns.bounces]
    returned += [{"date": t.txn.date.isoformat(), "chequeNo": "", "amount": paise(abs(t.txn.amount)), "reason": t.reason,
                  "direction": ""} for t in report.returns.transfer_returns]
    page = {
        "title": report.borrower or bank,
        "overview": {
            "moneyIn": paise(total.credit), "moneyOut": paise(total.debit), "net": paise(total.credit - total.debit),
            "averageBalance": paise(total.avg_balance), "openingBalance": paise(only.opening_balance) if only else None,
            "closingBalance": paise(only.transactions[-1].balance) if only and only.transactions else None,
            "worthALook": [{"level": f.level, "text": plain(f.text)} for f in report.flags[repeats:]],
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
        "status": status, "bank": bank,
        "message": outcomes[0].message if len(outcomes) == 1 else f"{len(report.transactions)} entries from {len(outcomes)} statements.", "holder": report.borrower,
        "accountEnds": [a.account_no[-4:] for a in report.accounts if a.account_no],
        "periodFrom": min(froms).isoformat() if froms else None, "periodTo": max(tos).isoformat() if tos else None,
        "entryCount": len(report.transactions), "moneyIn": paise(total.credit), "moneyOut": paise(total.debit),
        "months": months, "problem": wrong, "report": page,
    }
