"""Invented files for full.test.mjs: a good statement, a locked one, one with web code inside, and broken or hostile ones."""
import io
import os
import sys
import zipfile
from pathlib import Path

sys.path.insert(0, os.environ["ANALYSER_DIR"])
from msoffcrypto.format.ooxml import OOXMLFile  # noqa: E402
import openpyxl  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402
from analyser.report.render import print_pdf  # noqa: E402

out, spy = Path(sys.argv[1]), sys.argv[2]
HEAD = ["Date", "Particulars", "Withdrawals", "Deposits", "Balance"]
ROWS = [("01/02/2026", "OPENING BALANCE", "", "", "10,000.00"), ("03/02/2026", "UPI/CR/1111/RAMESH", "", "2,500.00", "12,500.00"),
        ("05/02/2026", "NEFT-SUPPLIER ONE", "4,000.00", "", "8,500.00"), ("09/02/2026", "CASH DEPOSIT", "", "1,500.00", "10,000.00"),
        ("14/02/2026", "ATM WDL 22", "1,000.00", "", "9,000.00"), ("20/02/2026", "IMPS/P2A/3333/KUMAR", "", "750.00", "9,750.00")]


def statement(name, holder="RAMESH TRADERS", party="NEFT-SUPPLIER ONE", times=1, bank="Karnataka Bank Ltd, IFSC KARB0000123", month="02"):
    big = lambda c: f"{float(c.replace(',', '')) * times:,.2f}" if c else c  # noqa: E731
    rows = [(d.replace("/02/", f"/{month}/"), party if p == "NEFT-SUPPLIER ONE" else p, *map(big, money)) for d, p, *money in ROWS]
    esc = lambda c: c.replace("<", "&lt;")  # noqa: E731 - printed as text in the statement
    table = "".join("<tr>" + "".join(f"<td>{esc(c)}</td>" for c in r) + "</tr>" for r in rows)
    print_pdf(f"""<body style="font: 9px Arial"><p>{bank}</p><p>Customer Name: {esc(holder)}</p>
      <p>A/c No: 123456789012</p><p>Statement period: 01/{month}/2026 to 28/{month}/2026</p><table style="border-collapse: collapse; width: 100%">
      <tr>{"".join(f"<th>{h}</th>" for h in HEAD)}</tr>{table}</table><p>End of statement</p>""", out / name)


statement("good.pdf")
statement("april.pdf", month="04")
statement("other_bank.pdf", bank="South Indian Bank Ltd, IFSC SIBL0000123")
code = f'<img src="{spy}">'
statement("webcode.pdf", holder=f"RAMESH {code}", party=f"NEFT-{code}", times=100)
print_pdf(f"<body>{code}</body>", out / "closed.pdf")  # the report's printer reaches nothing, even for this
with sync_playwright() as p:  # an ordinary browser does: so the trap does catch web code that is not made harmless
    browser = p.chromium.launch()
    browser.new_page().set_content(code, wait_until="load")
    browser.close()
book = openpyxl.Workbook()
for r in [("Karnataka Bank Ltd, IFSC KARB0000123",), ("Customer Name: RAMESH TRADERS",), ("A/c No: 123456789012",), tuple(HEAD), *ROWS]:
    book.active.append(r)
plain = io.BytesIO()
book.save(plain)
with (out / "locked.xlsx").open("wb") as f:
    OOXMLFile(plain).encrypt("pässword 1", f)
(out / "garbage.pdf").write_bytes(os.urandom(50_000))
(out / "empty.pdf").write_bytes(b"%PDF-1.7\n%%EOF")
(out / "page.pdf").write_text(f"<html><img src='{spy}'></html>")
(out / "cut.pdf").write_bytes((out / "good.pdf").read_bytes()[:3000])
with zipfile.ZipFile(out / "bomb.xlsx", "w", zipfile.ZIP_DEFLATED) as z:  # small to send, 400 MB once opened
    z.writestr("[Content_Types].xml", "<Types/>")
    with z.open("xl/worksheets/sheet1.xml", "w") as f:
        for _ in range(400):
            f.write(b" " * 1024 * 1024)
