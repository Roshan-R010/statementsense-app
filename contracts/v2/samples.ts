// Invented data for building and testing screens. Never put real customer data here.
// Each Record below must have every status, or TypeScript reports an error.
import type {
  Account, ApiError, CreditTransaction, CreditType, ErrorCode, Payment, PaymentStatus, Problem, Report, ReportPage, ReportStatus, StatementFile, Workspace,
} from "./types";
import { cashflow, checks, details, overview } from "./sample-report.ts";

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
  NOT_A_STATEMENT: err("NOT_A_STATEMENT", "This does not look like a bank statement, so no report was made. Your credit was returned."),
  SCAN_NOT_SUPPORTED: err("SCAN_NOT_SUPPORTED", "No scans or photos. Upload the original PDF from your bank's app, website or email. Your credit was returned."),
  FILE_NOT_SAFE: err("FILE_NOT_SAFE", "This file is not safe to open, so no report was made. Download the statement again from your bank. Your credit was returned."),
  UPLOADS_PAUSED: err("UPLOADS_PAUSED", "Uploads are paused: too many files that were not bank statements. Try again later."),
  DIFFERENT_BANKS: err("DIFFERENT_BANKS", "These statements are from different banks. Make one report for each bank."),
  INSUFFICIENT_CREDITS: err("INSUFFICIENT_CREDITS", "You need 1 credit to do this."),
  REPORT_IN_PROGRESS: err("REPORT_IN_PROGRESS", "5 reports are already being made. Try again when one is ready."),
  RATE_LIMITED: err("RATE_LIMITED", "That is a lot of uploads for one day. Try again tomorrow.", true),
  SERVICE_UNAVAILABLE: err("SERVICE_UNAVAILABLE", "Something went wrong on our side. Try again soon.", true),
};

export const account: Account = {
  id: "usr_1", name: "Asha Example", email: "asha@example.com", credits: { available: 8, held: 1 }, plan: null, singles: null,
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

const months = cashflow.map(({ month, moneyIn, moneyOut }) => ({ month, moneyIn, moneyOut }));
const problem = (kind: Problem["kind"]): Problem => ({
  kind, entries: 1, checked: 1962, short: "19 Nov is off by ₹590. Check it by hand.",
  long: "1 of 1962 entries does not add up: october.pdf, page 3, 19 Nov, gap of ₹590.",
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
  files: files("ok", "ok"), bank: "Bank of Baroda", accountEnds: ["4821"], periodFrom: "2026-05-01", periodTo: "2026-12-15", entryCount: 1962,
  moneyIn: overview.moneyIn, moneyOut: overview.moneyOut, months, message: "Every balance adds up.", removedAt: "2027-01-25T10:05:00Z", ...more,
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
  report, title: "Sample Traders", overview, cashflow, details,
  loansAndReturns: {
    loans: details.loans.map(loan => ({ lender: loan.lender, type: "NBFC", emi: loan.emi, paid: loan.paid, received: loan.received, payments: loan.payments, missedMonths: [] })),
    returns: details.returns.map(({ date, chequeNo, amount, reason, direction }) => ({ date, chequeNo, amount: amount ?? 0, reason, direction })),
  },
  parties: {
    paidIn: [{ name: "Cash", amount: 46_40_100_00, entries: 128 }, { name: "Palm Traders", amount: 15_87_000_00, entries: 21 }],
    paidOut: [{ name: "Blue Hill Foods", amount: 30_80_000_00, entries: 24 }],
  },
  checks: report.problem ? [{ ...checks[0], ok: false, detail: report.problem.long }, ...checks.slice(1)] : checks,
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
  purchase: credit("purchase", 1, { paymentId: "pay_paid" }),
  hold: credit("hold", -1, { reportId: "rpt_ready" }),
  charge: credit("charge", 0, { reportId: "rpt_ready" }),
  release: credit("release", 1, { reportId: "rpt_failed" }),
  refund: credit("refund", -1, { paymentId: "pay_refunded" }),
  expire: credit("expire", -4),
};

const payment = (status: PaymentStatus): Payment => ({ id: `pay_${status}`, plan: "single", credits: 1, amountPaise: 3900, status, createdAt: "2026-12-26T09:00:00Z" });
export const payments: Record<PaymentStatus, Payment> = {
  pending: payment("pending"), paid: payment("paid"), failed: payment("failed"), cancelled: payment("cancelled"), refunded: payment("refunded"),
};
