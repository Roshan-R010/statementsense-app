// Invented data for building and testing screens. Never put real customer data here.
// Each Record below must have every status, or TypeScript reports an error.
import type {
  Account, ApiError, CreditTransaction, CreditType, ErrorCode, Payment, PaymentStatus, Problem, Report, ReportPage, ReportStatus, StatementFile, Workspace,
} from "./types";

const err = (code: ErrorCode, message: string, retryable = false): ApiError => ({ code, message, retryable });

export const errors: Record<ErrorCode, ApiError> = {
  NOT_SIGNED_IN: err("NOT_SIGNED_IN", "Please sign in again."),
  NOT_FOUND: err("NOT_FOUND", "We could not find that."),
  INVALID_INPUT: err("INVALID_INPUT", "Enter a workspace name."),
  FILE_TYPE_NOT_SUPPORTED: err("FILE_TYPE_NOT_SUPPORTED", "Upload a PDF or Excel file (.pdf, .xlsx, .xls)."),
  FILE_TOO_LARGE: err("FILE_TOO_LARGE", "This file is over 20 MB."),
  WRONG_PASSWORD: err("WRONG_PASSWORD", "That password did not open the statement.", true),
  TOO_MANY_PASSWORD_TRIES: err("TOO_MANY_PASSWORD_TRIES", "Too many wrong passwords. Upload the file again."),
  UPLOAD_EXPIRED: err("UPLOAD_EXPIRED", "No password came within 24 hours, so the file was deleted. Your credit was returned."),
  STATEMENT_UNREADABLE: err("STATEMENT_UNREADABLE", "This statement could not be read, so no report was made. Your credit was returned."),
  FORMAT_NOT_SUPPORTED: err("FORMAT_NOT_SUPPORTED", "This statement format is not supported yet, so no report was made. Your credit was returned."),
  DIFFERENT_BANKS: err("DIFFERENT_BANKS", "These statements are from different banks. Make one report for each bank."),
  INSUFFICIENT_CREDITS: err("INSUFFICIENT_CREDITS", "You need 1 credit to do this."),
  REPORT_IN_PROGRESS: err("REPORT_IN_PROGRESS", "Another report is being made. Wait until it is ready."),
  RATE_LIMITED: err("RATE_LIMITED", "That is a lot of uploads for one day. Try again tomorrow.", true),
  SERVICE_UNAVAILABLE: err("SERVICE_UNAVAILABLE", "Something went wrong on our side. Try again soon.", true),
};

export const account: Account = {
  id: "usr_1", name: "Asha Example", email: "asha@example.com", credits: { available: 8, held: 1 }, creditPricePaise: 5000,
};
export const newAccount: Account = { ...account, credits: { available: 1, held: 0 } };
export const accountWithoutCredits: Account = { ...account, credits: { available: 0, held: 0 } };

export const workspaces: Workspace[] = [
  { id: "wsp_1", name: "Business loans", reportCount: 11, processing: true, needsPassword: true,
    createdAt: "2026-12-20T09:00:00Z", lastOpenedAt: "2026-12-26T10:05:00Z" },
  { id: "wsp_2", name: "Workspace 1", reportCount: 1, processing: false, needsPassword: false,
    createdAt: "2026-12-25T09:00:00Z", lastOpenedAt: "2026-12-25T09:00:00Z" },
  { id: "wsp_3", name: "Personal", reportCount: 0, processing: false, needsPassword: false,
    createdAt: "2026-12-24T09:00:00Z", lastOpenedAt: "2026-12-24T09:00:00Z" },
];

const months = [
  { month: "2026-10", moneyIn: 24_50_000_00, moneyOut: 21_10_000_00 },
  { month: "2026-11", moneyIn: 31_20_000_00, moneyOut: 33_05_000_00 },
  { month: "2026-12", moneyIn: 18_75_000_00, moneyOut: 15_40_000_00 },
];
const problem = (kind: Problem["kind"]): Problem => ({
  kind, entries: 1, checked: 857, short: "19 Nov is off by ₹590. Check it by hand.",
  long: "1 of 857 entries does not add up: october.pdf, page 3, 19 Nov, gap of ₹590.",
  places: [{ fileName: "october.pdf", page: 3, date: "2026-11-19", description: "NEFT SAMPLE SUPPLIER", shouldBe: 1_25_590_00, printed: 1_25_000_00, gap: 590_00 }],
});

const files = (first: StatementFile["state"], second: StatementFile["state"]): StatementFile[] => [
  { id: "fil_1", fileName: "october.pdf", state: first }, { id: "fil_2", fileName: "november.pdf", state: second }];
const unread = (id: string, status: ReportStatus, more: Partial<Report> = {}): Report => ({
  id, workspaceId: "wsp_1", workspaceName: "Business loans", files: files("waiting", "waiting"), status, bank: null, accountEnds: [],
  periodFrom: null, periodTo: null, entryCount: null, moneyIn: null, moneyOut: null, months: null, problem: null,
  message: null, error: null, uploadedAt: "2026-12-26T10:00:00Z", removedAt: null, ...more,
});
const read = (id: string, status: ReportStatus, more: Partial<Report> = {}): Report => unread(id, status, {
  files: files("ok", "ok"), bank: "Bank of Baroda", accountEnds: ["4821"], periodFrom: "2026-10-01", periodTo: "2026-12-20", entryCount: 857,
  moneyIn: 74_45_000_00, moneyOut: 69_55_000_00, months, message: "Every balance adds up.", removedAt: "2027-01-25T10:05:00Z", ...more,
});

export const reports: Record<ReportStatus, Report> = {
  uploading: unread("rpt_uploading", "uploading"),
  queued: unread("rpt_queued", "queued"),
  reading: unread("rpt_reading", "reading"),
  learning_format: unread("rpt_learning", "learning_format"),
  building_report: unread("rpt_building", "building_report"),
  needs_password: unread("rpt_locked", "needs_password", { files: files("ok", "needs_password"), message: "november.pdf is password protected." }),
  ready: read("rpt_ready", "ready"),
  ready_check: read("rpt_check", "ready_check", { problem: problem("check"), message: "1 entry could not be matched to the balance before it." }),
  ready_suspicious: read("rpt_suspicious", "ready_suspicious", { problem: problem("suspicious"), message: "This statement does not add up." }),
  failed: unread("rpt_failed", "failed", { files: files("ok", "failed"), error: errors.FORMAT_NOT_SUPPORTED }),
  removed: read("rpt_removed", "removed", { moneyIn: null, moneyOut: null, months: null, message: null,
    uploadedAt: "2026-11-01T10:00:00Z", removedAt: "2026-12-01T10:00:00Z" }),
};
export const reportAfterWrongPassword: Report = { ...reports.needs_password, files: files("ok", "wrong_password"), error: errors.WRONG_PASSWORD };
export const reportOfDifferentBanks: Report = { ...reports.failed, files: files("ok", "ok"), error: errors.DIFFERENT_BANKS };

const pageOf = (report: Report): ReportPage => ({
  report, title: "Sample Traders",
  overview: {
    moneyIn: 74_45_000_00, moneyOut: 69_55_000_00, net: 4_90_000_00, averageBalance: 3_12_400_00,
    openingBalance: 1_10_000_00, closingBalance: 6_00_000_00,
    worthALook: [
      { level: "high", text: "1 bounce(s) for insufficient funds, 25,000 in total: 12 Nov 2026" },
      { level: "watch", text: "Sample Finance: no payment in Nov 2026" },
      { level: "info", text: "Paying 1 lender(s); usual EMIs add up to about 25,000 a month" },
    ],
  },
  cashflow: months.map((m, i) => ({ ...m, averageBalance: 3_00_000_00, entriesIn: 120, entriesOut: 160, returns: i === 1 ? 1 : 0 })),
  loansAndReturns: {
    loans: [{ lender: "Sample Finance", type: "NBFC", emi: 25_000_00, paid: 50_000_00, received: 0, payments: 2, missedMonths: ["2026-11"] }],
    returns: [{ date: "2026-11-12", chequeNo: "000123", amount: 25_000_00, reason: "Funds insufficient", direction: "Issued by borrower" }],
  },
  parties: {
    paidIn: [{ name: "Sample Customer", amount: 40_00_000_00, entries: 32 }, { name: "Cash", amount: 5_00_000_00, entries: 9 }],
    paidOut: [{ name: "Sample Supplier", amount: 38_00_000_00, entries: 41 }],
  },
  checks: [{ name: "Statement 1: every balance adds up", ok: !report.problem, detail: report.problem?.long ?? "" }],
});
export const reportPages = {
  ready: pageOf(reports.ready),
  ready_check: pageOf(reports.ready_check),
  ready_suspicious: pageOf(reports.ready_suspicious),
};

const credit = (type: CreditType, amount: number, more: Partial<CreditTransaction> = {}): CreditTransaction => ({
  id: `crd_${type}`, type, amount, reportId: null, paymentId: null, createdAt: "2026-12-26T10:05:00Z", ...more,
});
export const creditTransactions: Record<CreditType, CreditTransaction> = {
  grant: credit("grant", 1),
  purchase: credit("purchase", 10, { paymentId: "pay_paid" }),
  hold: credit("hold", -1, { reportId: "rpt_ready" }),
  charge: credit("charge", 0, { reportId: "rpt_ready" }),
  release: credit("release", 1, { reportId: "rpt_failed" }),
  refund: credit("refund", -10, { paymentId: "pay_refunded" }),
};

const payment = (status: PaymentStatus): Payment => ({ id: `pay_${status}`, credits: 1, amountPaise: 5000, status, createdAt: "2026-12-26T09:00:00Z" });
export const payments: Record<PaymentStatus, Payment> = {
  pending: payment("pending"), paid: payment("paid"), failed: payment("failed"), cancelled: payment("cancelled"), refunded: payment("refunded"),
};
