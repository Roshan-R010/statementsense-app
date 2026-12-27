// Invented data: the numbers of the report design of 27 December 2026. Never put real customer data here.
import type { Cheque, FlagLevel, FlagSection, PartySide, ReportDetails, ReportPage, ReturnedPayment } from "./types";

const rs = (rupees: number) => rupees * 100;
const on = (month: number, day: number) => `2026-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

// month, in, out, average balance, entries in, entries out, returns
export const cashflow: ReportPage["cashflow"] = [
  [5, 1842300, 1961750, 48200, 92, 141, 2], [6, 3168400, 2214300, 231500, 81, 133, 1], [7, 1721650, 2587400, 214800, 88, 120, 0],
  [8, 2296800, 2281900, 69400, 110, 158, 1], [9, 2384500, 2352600, 74100, 104, 171, 1], [10, 2451200, 2409850, 61900, 96, 182, 1],
  [11, 2318900, 2347200, 64300, 118, 203, 1], [12, 1986250, 1874600, 79600, 61, 104, 0],
].map(([month, moneyIn, moneyOut, balance, entriesIn, entriesOut, returns]) => ({
  month: on(month, 1).slice(0, 7), moneyIn: rs(moneyIn), moneyOut: rs(moneyOut), averageBalance: rs(balance), entriesIn, entriesOut, returns }));

const flag = (level: FlagLevel, section: FlagSection, text: string) => ({ level, text, section });
export const overview: ReportPage["overview"] = {
  moneyIn: rs(18170000), moneyOut: rs(18029600), net: rs(140400), averageBalance: rs(107049), openingBalance: rs(142600), closingBalance: rs(283000),
  worthALook: [
    flag("high", "returns", "6 payments bounced for insufficient funds, ₹2,35,000 in total"),
    flag("high", "returns", "1 more cheque came back on 11 Nov 2026. The bank gives no reason."),
    flag("watch", "loans", "Bank loan recovery: the EMI was paid in parts in Nov 2026"),
    flag("watch", "cashflow", "Almost everything that comes in goes out. Average balance is ₹1,07,049."),
    flag("watch", "parties", "Palm Traders pays in (₹15,87,000) and is paid out (₹10,60,000)"),
    flag("watch", "parties", "Cash deposits are 26% of money in (₹46,40,100)"),
    flag("info", "loans", "New loan received from Lakeview Finance, ₹8,50,000"),
    flag("info", "unknown", "The bank shows no party name for ₹7,07,000 in and ₹1,12,000 out"),
  ],
};

const bounce = (month: number, day: number, amount: number, balance: number): ReturnedPayment => ({
  date: on(month, day), countedIn: on(month, 1).slice(0, 7), chequeNo: "", amount: rs(amount), balance: rs(balance), kind: "funds",
  reason: "Insufficient funds", direction: "Issued by borrower", charge: rs(295), bankWords: "REJECT: INSUFFICIENT FUNDS" });

const line = (amount: number | null, pattern: string, dates: string[], total = (amount ?? 0) * dates.length) => ({
  amount: amount === null ? null : rs(amount), payments: dates.length, total: rs(total), pattern, about: "", dates, others: [] });
const days = (list: Record<number, number[]>) => Object.entries(list).flatMap(([month, all]) => all.map(day => on(Number(month), day)));
const spread = (times: number) => Array.from({ length: times }, (_, i) => on(5 + Math.floor(i * 8 / times), 1 + i * 3 % 14)).sort();
const paidOften = (party: string, payments: number, total: number) => ({
  party, total: rs(total), payments, lines: [line(null, "Irregular", spread(payments), total)] });

const emi = (month: number, day: number, paid: number, what = "EMI payment") => ({ date: on(month, day), paid: rs(paid), received: 0, what });

const mayIn: [string, number, number][] = [["Cash deposits", 810600, 15], ["Ravi Stores", 186500, 6], ["Palm Traders", 152000, 2], ["Metro Mart", 119000, 3],
  ["Annai Agency", 114500, 7], ["Sun Bakery", 99000, 1], ["Returned payments", 80000, 2], ["Kumar M", 57000, 3], ["Lotus Stores", 53500, 5]];
const mayOut: [string, number, number][] = [["Blue Hill Foods", 385000, 3], ["Green Leaf Agency", 180000, 2], ["Palm Traders", 140000, 4], ["Star Packaging", 120000, 2],
  ["Lotus Stores", 100000, 2], ["Nila Salt Works", 90000, 2], ["City Transport", 37000, 2], ["Shop rent", 22000, 1], ["Loan payments", 18240, 1]];
/** May is the design's. The other months have the same parties, in proportion. */
function side(may: [string, number, number][], total: number, entries: number, ofMay: number): PartySide {
  const rows = may.map(([name, amount, times]) => ({ name, entries: times, amount: total === ofMay ? rs(amount) : Math.round(amount * total / ofMay / 50_000) * 50_000 }));
  const sum = (key: "amount" | "entries") => rows.reduce((all, row) => all + row[key], 0);
  return { total, entries, rows, rest: { name: "Other parties", amount: total - sum("amount"), entries: entries - sum("entries") } };
}

const nameless = (month: number, day: number, moneyIn: number, moneyOut: number, bankWords: string) => ({ date: on(month, day), moneyIn: rs(moneyIn), moneyOut: rs(moneyOut), bankWords });
const cheque = (month: number, day: number, no: number, amount: number, party: string): Cheque => ({ date: on(month, day), chequeNo: `000${no}`, amount: rs(amount), party });
const firstCheques = [cheque(5, 5, 412, 50000, "Lotus Stores"), cheque(5, 7, 413, 35000, "Palm Traders"), cheque(5, 14, 414, 35000, "Palm Traders"),
  cheque(5, 21, 415, 35000, "Palm Traders"), cheque(5, 28, 416, 35000, "Palm Traders"), cheque(5, 28, 417, 50000, "Lotus Stores"), cheque(6, 4, 418, 35000, "Palm Traders"),
  cheque(6, 11, 419, 35000, "Palm Traders"), cheque(6, 18, 420, 35000, "Palm Traders"), cheque(6, 20, 421, 50000, "Lotus Stores")];
const modes = (total: number, list: [string, number, number][]) => list.map(([mode, percent, entries]) => ({ mode, percent, entries, amount: Math.round(total * percent / 100) }));

export const details: ReportDetails = {
  statements: [{ fileName: "october.pdf", bank: "Bank of Baroda", accountEnds: "4821", periodFrom: on(5, 1), periodTo: on(12, 15),
    openingBalance: rs(142600), closingBalance: rs(283000), entries: 1962 }],
  returns: [bounce(5, 26, 40000, -31200), bounce(5, 29, 40000, -18450), bounce(6, 29, 25000, -12900), bounce(8, 11, 50000, -27340), bounce(9, 22, 50000, -8600),
    bounce(10, 22, 30000, -2100),
    { ...bounce(11, 11, 0, 75060), amount: null, kind: "unknown", reason: "", bankWords: "INWARD RET CHQ CHG" }],
  sentBack: [],
  recurring: [
    { party: "Blue Hill Foods", total: rs(3080000), payments: 24, lines: [
      line(150000, "About every 2 weeks", days({ 5: [4, 19], 6: [3, 18], 7: [3, 18], 8: [2, 17], 9: [1, 16], 10: [1, 16, 31], 11: [15, 30], 12: [15] })),
      line(85000, "Monthly, 11th", days({ 5: [11], 6: [11], 7: [11], 8: [11], 9: [11], 10: [11], 11: [11], 12: [11] }))] },
    paidOften("Green Leaf Agency", 17, 1339000), paidOften("Palm Traders", 32, 1060000), paidOften("Star Packaging", 13, 780000),
    paidOften("Nila Salt Works", 14, 630000), paidOften("Lotus Stores", 10, 500000), paidOften("City Transport", 16, 296000),
    { party: "Shop rent", total: rs(176000), payments: 8, lines: [line(22000, "Monthly, 3rd", days({ 5: [3], 6: [3], 7: [3], 8: [3], 9: [3], 10: [3], 11: [3], 12: [3] }))] },
  ],
  loans: [
    { lender: "Bank loan recovery", about: "Bank loan. The November EMI was paid in parts.", emi: rs(18240), paid: rs(145920), received: 0, payments: 9, entries: [
      ...[5, 6, 7, 8, 9, 10].map(month => emi(month, 10, 18240)), emi(11, 10, 11300, "Part of the November EMI"), emi(11, 12, 6940, "Part of the November EMI"), emi(12, 10, 18240)] },
    { lender: "Meridian Credit", about: "Finance company", emi: rs(19200), paid: rs(57600), received: 0, payments: 3, entries: [10, 11, 12].map(month => emi(month, 5, 19200)) },
    { lender: "Lakeview Finance", about: "Finance company. Loan received, no EMI seen yet.", emi: null, paid: 0, received: rs(850000), payments: 0,
      entries: [{ date: on(6, 30), paid: 0, received: rs(850000), what: "Loan amount received" }] },
  ],
  partiesByMonth: cashflow.map(month => ({ month: month.month, moneyIn: side(mayIn, month.moneyIn, month.entriesIn, rs(1842300)), moneyOut: side(mayOut, month.moneyOut, month.entriesOut, rs(1961750)) })),
  unknown: { moneyIn: rs(707000), moneyOut: rs(112000), entries: 11, smallEntries: 0, smallTotal: 0, listed: [
    nameless(8, 5, 0, 56000, "NACH/10/0000000001"), nameless(8, 19, 38000, 0, "IMPS/000000000002"), nameless(8, 27, 21000, 0, "IMPS/000000000003"),
    nameless(9, 4, 22000, 0, "IMPS/000000000004"), nameless(9, 16, 94500, 0, "IMPS/000000000005"), nameless(9, 24, 61000, 0, "IMPS/000000000006"),
    nameless(10, 5, 200000, 0, "IMPS/000000000007"), nameless(10, 5, 0, 56000, "NACH/10/0000000008"), nameless(10, 21, 87500, 0, "IMPS/000000000009"),
    nameless(11, 2, 135000, 0, "IMPS/000000000010"), nameless(11, 18, 48000, 0, "NEFT/000000000011")] },
  cheques: { deposited: [], returned: [], issued: [...firstCheques, // 32 more, ₹11,65,000 together
    ...Array.from({ length: 32 }, (_, i) => cheque(6 + Math.floor((i + 5) / 6), 1 + (i + 5) % 6 * 4, 422 + i, i < 3 ? 50000 : 35000, i < 3 ? "Lotus Stores" : "Palm Traders"))] },
  modes: {
    moneyIn: modes(rs(18170000), [["Cash", 25.5, 128], ["UPI", 24.3, 402], ["RTGS", 19.4, 14], ["NEFT", 16.2, 96], ["IMPS", 12.1, 88], ["Other", 2.5, 22]]),
    moneyOut: modes(rs(18029600), [["IMPS", 35.3, 310], ["UPI", 29.5, 640], ["Transfer", 19.6, 120], ["Cheque", 8.7, 42], ["NACH", 3.9, 40], ["Other", 3, 60]]),
  },
};
export const checks: ReportPage["checks"] = ["Statement 1: every balance adds up", "Monthly credits add up to the total", "Monthly debits add up to the total", "Entry counts match",
  "Counterparty totals add up to each month's totals", "Payment modes (credit) cover everything and total 100%", "Payment modes (debit) cover everything and total 100%",
  "Loan payments are within total debits"].map((name, i) => ({ name, ok: true, detail: i ? "" : "1962 rows, matches the bank's printed opening and closing" }));
