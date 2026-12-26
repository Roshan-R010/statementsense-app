// Invented data for building and testing screens. Never put real customer data here.
// Each Record below must have every status, or TypeScript reports an error.
import type {
  Account, ApiError, CreditPack, CreditTransaction, CreditType, ErrorCode, Payment, PaymentStatus,
  Report, ReportStatus, Statement, StatementStatus, Workspace,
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
  STATEMENT_UNREADABLE: err("STATEMENT_UNREADABLE", "This statement could not be read."),
  FORMAT_NOT_SUPPORTED: err("FORMAT_NOT_SUPPORTED", "This statement format is not supported yet."),
  STATEMENT_NOT_READY: err("STATEMENT_NOT_READY", "One of these statements is not ready yet."),
  INSUFFICIENT_CREDITS: err("INSUFFICIENT_CREDITS", "You need 1 credit to do this."),
  RATE_LIMITED: err("RATE_LIMITED", "Too many tries. Wait a few minutes.", true),
  REPORT_FAILED: err("REPORT_FAILED", "The report could not be made. Your credit was returned.", true),
  SERVICE_UNAVAILABLE: err("SERVICE_UNAVAILABLE", "Something went wrong on our side. Try again soon.", true),
};

export const account: Account = {
  id: "usr_1", name: "Asha Example", email: "asha@example.com",
  credits: { available: 1, held: 0 }, defaultWorkspaceId: "wsp_1",
};
export const accountWithoutCredits: Account = { ...account, credits: { available: 0, held: 0 } };

export const workspaces: Workspace[] = [
  { id: "wsp_1", name: "My statements", statementCount: 10, reportCount: 5,
    createdAt: "2026-12-20T09:00:00Z", lastActivityAt: "2026-12-26T10:05:00Z" },
  { id: "wsp_2", name: "Business expenses", statementCount: 0, reportCount: 0,
    createdAt: "2026-12-26T09:00:00Z", lastActivityAt: "2026-12-26T09:00:00Z" },
];

const unread = (id: string, status: StatementStatus, more: Partial<Statement> = {}): Statement => ({
  id, workspaceId: "wsp_1", fileName: `${id}.pdf`, status, bank: null, periodFrom: null, periodTo: null,
  entryCount: null, message: null, error: null,
  uploadedAt: "2026-12-26T10:00:00Z", fileRemovedAt: "2026-12-27T10:00:00Z", ...more,
});
const read = (id: string, status: StatementStatus, message: string, more: Partial<Statement> = {}): Statement =>
  unread(id, status, { bank: "HDFC", periodFrom: "2026-10-01", periodTo: "2026-10-31", entryCount: 184, message, ...more });

export const statements: Record<StatementStatus, Statement> = {
  uploading: unread("stm_uploading", "uploading"),
  queued: unread("stm_queued", "queued"),
  reading: unread("stm_reading", "reading"),
  learning_format: unread("stm_learning", "learning_format"),
  needs_password: unread("stm_locked", "needs_password", { message: "This statement is password protected." }),
  ready: read("stm_ready", "ready", "Every balance adds up."),
  ready_check: read("stm_check", "ready_check", "2 entries could not be matched to the balance before them. Check page 3 by hand."),
  ready_suspicious: read("stm_suspicious", "ready_suspicious", "This statement does not add up. It will be marked SUSPICIOUS in the report."),
  failed: unread("stm_failed", "failed", { error: errors.FORMAT_NOT_SUPPORTED }),
  file_removed: read("stm_removed", "file_removed", "Every balance adds up.",
    { uploadedAt: "2026-12-20T10:00:00Z", fileRemovedAt: "2026-12-21T10:00:00Z" }),
};
export const statementAfterWrongPassword: Statement = { ...statements.needs_password, error: errors.WRONG_PASSWORD };

const report = (id: string, status: ReportStatus, more: Partial<Report> = {}): Report => ({
  id, workspaceId: "wsp_1", workspaceName: "My statements", title: "Asha Example, October 2026",
  statementIds: ["stm_ready"], status, summary: null, allChecksOk: null, error: null,
  createdAt: "2026-12-26T10:05:00Z", removedAt: "2027-01-25T10:05:00Z", ...more,
});
export const reports: Record<ReportStatus, Report> = {
  queued: report("rpt_queued", "queued"),
  making: report("rpt_making", "making"),
  ready: report("rpt_ready", "ready", { summary: "HDFC, 1 to 31 October 2026. Every balance adds up.", allChecksOk: true }),
  failed: report("rpt_failed", "failed", { error: errors.REPORT_FAILED }),
  removed: report("rpt_removed", "removed", { createdAt: "2026-11-01T10:00:00Z", removedAt: "2026-12-01T10:00:00Z" }),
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

// Not real prices: Roshan has not chosen them yet.
export const packs: CreditPack[] = [
  { id: "pack_small", name: "Small (sample)", credits: 10, amountPaise: 11100 },
  { id: "pack_large", name: "Large (sample)", credits: 50, amountPaise: 22200 },
];
const payment = (status: PaymentStatus): Payment => ({
  id: `pay_${status}`, packId: "pack_small", credits: 10, amountPaise: 11100, status, createdAt: "2026-12-26T09:00:00Z",
});
export const payments: Record<PaymentStatus, Payment> = {
  pending: payment("pending"), paid: payment("paid"), failed: payment("failed"),
  cancelled: payment("cancelled"), refunded: payment("refunded"),
};
