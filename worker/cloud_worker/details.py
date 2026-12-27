"""The lists of the report page: `details` and the flags of contracts/v2/types.ts. The lists and sums are the PDF's own."""
from __future__ import annotations

import re
from datetime import date
from decimal import ROUND_HALF_UP, Decimal

from analyser.fmt import inr
from analyser.report.render import _bank_names, _title
from analyser.sections.loans import SHOW_FROM, _and, loan_blocks
from analyser.sections.returns import FUNDS, TECHNICAL

MOST_PARTIES = 50  # in one month, on one side. The rest are added up
KIND = {FUNDS: "funds", TECHNICAL: "technical"}
REASON = {"Funds insufficient": "Insufficient funds"}
LENDER = {"NBFC": "Finance company", "Bank": "Bank loan", "Fintech": "Fintech lender"}
PATTERN = {"About fortnightly": "About every 2 weeks", "Additional payment": "Extra payment"}
SPECIAL = {"_CASH": ("Cash deposits", "Cash withdrawals"), "_SELF": ("Own accounts", "Own accounts"),
           "_CHARGES": ("Bank charges", "Bank charges"), "_INTEREST": ("Interest", "Interest"),
           "_RETURNS": ("Returned payments", "Returned payments"), "_UNKNOWN": ("Unknown entries", "Unknown entries")}


def paise(x: Decimal | None) -> int | None:
    return None if x is None else int((x * 100).quantize(Decimal(1), ROUND_HALF_UP))


def day(d: date) -> str:
    return f"{d.day} {d:%b}"


def total(tx, side: str) -> int:
    return paise(sum((getattr(t, side) for t in tx), Decimal(0)))


# ---------------------------------------------------------------- flags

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


SECTIONS = [(re.compile(p), section) for p, section in (
    (r"bounce\(s\)|technical return|cheque\(s\) returned|return charge", "returns"),
    (r"^Paying \d+ lender|: no payment in |: paid in pieces in |^Loan money received", "loans"),
    (r"^Balance below zero|^Overdraft \(OD|^Money out almost equals", "cashflow"),
    (r"^Same party pays in|^Cash deposits are", "parties"), (r"^Party not shown by the bank", "unknown"))]
LEVELS = ["high", "watch", "info"]


def lender(name: str) -> str:
    return name if re.search(r"\d", name) else _title(name)


def reword(text: str, bounced: bool) -> list[str]:
    """One note of the PDF as the short sentences of the website. A note we do not know keeps its words."""
    if m := re.match(rf"(\d+) bounce\(s\) for insufficient funds(?:, {_N} in total)?: ", text):
        return [f"{m[1]} payment{'' if m[1] == '1' else 's'} bounced for insufficient funds" + (f", ₹{m[2]} in total" if m[2] else "")]
    if m := re.match(r"(\d+) of the borrower's own cheque\(s\) returned \(charge only, reason not shown\): (.+)$", text):
        days = re.sub(r"\b0(\d )", r"\1", m[2])
        return [f"{m[1]}{' more' if bounced else ''} cheque{'' if m[1] == '1' else 's'} came back on {days}. The bank gives no reason."]
    if m := re.match(r"(.+): paid in pieces in (.+)$", text):
        return [f"{lender(m[1])}: the EMI was paid in parts in {m[2]}"]
    if m := re.match(r"(.+): no payment in (.+)$", text):
        return [f"{lender(m[1])}: no payment in {m[2]}"]
    if m := re.match(rf"Money out almost equals money in .* average balance {_N}$", text):
        return [f"Almost everything that comes in goes out. Average balance is {'−' if m[1][0] == '-' else ''}₹{m[1].lstrip('-')}."]
    if m := re.match(r"Same party pays in and is paid out: (.+?)(?: \+(\d+) more)?$", text):
        found = re.findall(rf"(.+?) \(in {_N}, out {_N}\)(?:; |$)", m[1])
        more = [f"{m[2]} more part{'y pays' if m[2] == '1' else 'ies pay'} in and {'is' if m[2] == '1' else 'are'} paid out"] if m[2] else []
        return [f"{who} pays in (₹{a}) and is paid out (₹{b})" for who, a, b in found] + more
    if text.startswith("Loan money received: "):
        found = re.findall(rf"(.+?) {_N}(?:; |$)", text.removeprefix("Loan money received: "))
        return [f"New loan received from {lender(who)}, ₹{a}" for who, a in found]
    if m := re.match(rf"Party not shown by the bank for {_N} in and {_N} out$", text):
        return [f"The bank shows no party name for ₹{m[1]} in and ₹{m[2]} out"]
    return [plain(text)]


def flags(found: list) -> list[dict]:
    """The most serious first."""
    out, bounced = [], any("bounce(s)" in f.text for f in found)
    for f in sorted(found, key=lambda f: LEVELS.index(f.level)):
        section = next((s for p, s in SECTIONS if p.search(f.text)), None)
        out += [{"level": f.level, "text": text, **({"section": section} if section else {})} for text in reword(f.text, bounced)]
    return out


# ---------------------------------------------------------------- lists

def returned(b) -> dict:
    only_charge = not b.entries and not b.amount
    return {"date": b.date.isoformat(), "countedIn": f"{b.month:%Y-%m}", "chequeNo": b.cheque_no,
            "amount": None if only_charge else paise(b.amount), "balance": paise(b.balance), "kind": KIND.get(b.kind, "unknown"),
            "reason": REASON.get(b.reason, b.reason), "direction": b.direction, "charge": paise(b.charge_total), "bankWords": b.description}


def recurring_line(x) -> dict:
    return {"amount": paise(x.amount), "payments": x.count, "total": paise(x.total),
            "pattern": PATTERN.get(x.pattern, x.pattern.replace(" · ", ", ")),
            "about": x.note.replace("Mandate · ", "Mandate ").replace(" · ", ", "), "dates": [d.isoformat() for d in x.dates],
            "others": [{"amount": paise(a), "date": d.isoformat()} for a, d in x.odd]}


def loan(x, block) -> dict:
    split = {(m.year, m.month) for m in x.months_split}

    def what(t, said: str) -> str:
        if t.debit and (t.date.year, t.date.month) in split:
            return f"Part of the {t.date:%B} EMI"
        return said.replace("Payment · ", "Payment by ")

    about = [LENDER.get(x.type, x.type)]
    if x.months_split:
        several = len(x.months_split) > 1
        about.append(f"The {_and([f'{m:%B}' for m in x.months_split])} EMI{'s were' if several else ' was'} paid in parts")
    if x.months_missed:
        about.append(f"No payment in {_and([f'{m:%b %Y}' for m in x.months_missed])}")
    if x.received_total and not x.payments:
        about.append("Loan received, no EMI seen yet")
    about += [n[:1].upper() + n[1:] for n in x.notes]
    if hidden := len(x.entries) - len(block.rows):
        about.append(f"{hidden} payment{'' if hidden == 1 else 's'} under ₹{inr(SHOW_FROM)} not listed")
    return {"lender": block.title.replace(" · ", ", "), "about": ". ".join(a for a in about if a) + ("." if len(about) > 1 else ""),
            "emi": paise(x.emi), "paid": paise(x.paid_total), "received": paise(x.received_total), "payments": x.payments,
            "entries": [{"date": t.date.isoformat(), "paid": paise(t.debit), "received": paise(t.credit), "what": what(t, said)}
                        for t, said in block.rows]}


def party_side(rows: list, amount: Decimal, entries: int, out: bool) -> dict:
    def party(p) -> dict:
        return {"name": SPECIAL[p.key][out] if p.key in SPECIAL else p.name, "amount": paise(p.amount), "entries": p.entries}
    named = [p for p in rows if p.key != "_SMALL"]
    rest = named[MOST_PARTIES:] + [p for p in rows if p.key == "_SMALL"]
    return {"total": paise(amount), "entries": entries, "rows": [party(p) for p in named[:MOST_PARTIES]],
            "rest": {"name": "Other parties", "amount": paise(sum((p.amount for p in rest), Decimal(0))),
                     "entries": sum(p.entries for p in rest)} if rest else None}


def cheques(tx: list) -> list[dict]:
    return [{"date": t.date.isoformat(), "chequeNo": t.cheque_no, "amount": paise(t.debit + t.credit), "party": t.party_clean} for t in tx]


def modes(shares: list) -> list[dict]:
    return [{"mode": m.mode, "amount": paise(m.amount), "entries": m.entries, "percent": float(m.percent)} for m in shares]


def details(loaded: list, report) -> dict:
    names, unknown = _bank_names(), [t for t in report.transactions if t.party_key == "_UNKNOWN"]
    statements = []
    for ls in loaded:
        st = ls.statement
        statements.append({
            "fileName": ls.file_name, "bank": names.get(st.bank, st.bank), "accountEnds": st.account_no[-4:],
            "periodFrom": st.period_from.isoformat() if st.period_from else None, "periodTo": st.period_to.isoformat() if st.period_to else None,
            "openingBalance": paise(st.opening_balance), "closingBalance": paise(st.transactions[-1].balance) if st.transactions else None,
            "entries": len(st.transactions)})
    return {
        "statements": statements,
        "returns": [returned(b) for b in report.returns.bounces],
        "sentBack": [{"date": x.txn.date.isoformat(), "moneyIn": paise(x.txn.credit), "moneyOut": paise(x.txn.debit), "balance": paise(x.txn.balance),
                      "reason": x.reason, "bankWords": x.txn.description} for x in report.returns.transfer_returns],
        "recurring": [{"party": _title(r.party), "total": paise(r.total), "payments": r.entries,
                       "lines": [recurring_line(x) for x in r.lines]} for r in report.recurring],
        "loans": [loan(x, block) for x, block in zip(report.loans, loan_blocks(report.loans), strict=True)],
        "partiesByMonth": [{"month": f"{m.month:%Y-%m}", "moneyIn": party_side(m.credits, m.credit_total, m.credit_entries, False),
                            "moneyOut": party_side(m.debits, m.debit_total, m.debit_entries, True)} for m in report.month_parties],
        "unknown": {"moneyIn": total(unknown, "credit"), "moneyOut": total(unknown, "debit"), "entries": len(unknown),
                    "listed": [{"date": t.date.isoformat(), "moneyIn": paise(t.credit), "moneyOut": paise(t.debit), "bankWords": t.description}
                               for t in report.unknown.listed],
                    "smallEntries": report.unknown.small_count, "smallTotal": paise(report.unknown.small_total)},
        "cheques": {"issued": cheques([t for t in report.cheques if t.debit and t.mode != "Return"]),
                    "deposited": cheques([t for t in report.cheques if t.credit and t.mode != "Return"]),
                    "returned": cheques([t for t in report.cheques if t.mode == "Return"])},
        "modes": {"moneyIn": modes(report.modes_in), "moneyOut": modes(report.modes_out)},
    }
