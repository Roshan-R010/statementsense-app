// What the website and the backend send each other. Only branch1 edits this folder.
// Dates and times are ISO 8601 text in UTC. Money is in paise (100 paise = Rs 1).

export type StatementStatus =
  | "uploading"
  | "queued"
  | "reading"
  | "learning_format" // a layout we have not seen: can take about 5 minutes
  | "needs_password"
  | "ready"
  | "ready_check" // readable, some pages to check by hand. Never call this suspicious
  | "ready_suspicious" // the statement's own numbers do not add up
  | "failed" // see error
  | "file_removed"; // the file is deleted: upload again to use it in a new report

/** Only statements with these statuses can go in a report. */
export const REPORTABLE: readonly StatementStatus[] = ["ready", "ready_check", "ready_suspicious"];

export type ReportStatus = "queued" | "making" | "ready" | "failed" | "removed";
export type PaymentStatus = "pending" | "paid" | "failed" | "cancelled" | "refunded";
export type CreditType = "purchase" | "grant" | "hold" | "release" | "charge" | "refund";

export type ErrorCode =
  | "NOT_SIGNED_IN"
  | "NOT_FOUND" // does not exist, or belongs to someone else
  | "INVALID_INPUT"
  | "FILE_TYPE_NOT_SUPPORTED"
  | "FILE_TOO_LARGE"
  | "WRONG_PASSWORD"
  | "TOO_MANY_PASSWORD_TRIES"
  | "STATEMENT_UNREADABLE"
  | "FORMAT_NOT_SUPPORTED"
  | "STATEMENT_NOT_READY"
  | "INSUFFICIENT_CREDITS"
  | "RATE_LIMITED"
  | "REPORT_FAILED"
  | "SERVICE_UNAVAILABLE";

export interface ApiError {
  code: ErrorCode;
  message: string; // plain words, safe to show
  retryable: boolean; // show "Try again" only when true
}

export const LIMITS = {
  fileTypes: [".pdf", ".xlsx", ".xls"],
  maxFileBytes: 20 * 1024 * 1024,
  statementsPerReport: 6,
  workspaceNameLength: 60,
  statementFileHours: 24,
  reportDays: 30,
} as const;

export interface Account {
  id: string;
  name: string;
  email: string;
  credits: { available: number; held: number };
  defaultWorkspaceId: string; // "My statements", made for every new user
}

export interface Workspace {
  id: string;
  name: string;
  statementCount: number;
  reportCount: number;
  createdAt: string;
  lastActivityAt: string;
}

export interface Statement {
  id: string;
  workspaceId: string;
  fileName: string;
  status: StatementStatus;
  bank: string | null; // null until it has been read
  periodFrom: string | null; // date only: 2026-10-01
  periodTo: string | null;
  entryCount: number | null;
  message: string | null; // the reader's own words, safe to show
  error: ApiError | null; // for failed, and for a wrong password
  uploadedAt: string;
  fileRemovedAt: string; // when the file is, or was, deleted
}

export interface Report {
  id: string;
  workspaceId: string;
  workspaceName: string;
  title: string;
  statementIds: string[];
  status: ReportStatus;
  summary: string | null; // plain text
  allChecksOk: boolean | null; // false: show a warning
  error: ApiError | null;
  createdAt: string;
  removedAt: string; // when it is, or was, deleted
}

export interface CreditTransaction {
  id: string;
  type: CreditType;
  amount: number; // the change to available credits. "charge" is 0: the hold already took it
  reportId: string | null;
  paymentId: string | null;
  createdAt: string;
}

export interface CreditPack {
  id: string;
  name: string;
  credits: number;
  amountPaise: number;
}

export interface Payment {
  id: string;
  packId: string;
  credits: number;
  amountPaise: number;
  status: PaymentStatus;
  createdAt: string;
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null; // null: no more
}

// Requests
export interface CreateWorkspace { name: string }
export interface StartUpload { fileName: string; sizeBytes: number }
export interface StartedUpload { statement: Statement; uploadUrl: string }
export interface GivePassword { password: string }
export interface MakeReport {
  statementIds: string[];
  requestKey: string; // a new random id per click; reuse it when retrying, so credits are used once
}
export interface ReportFile { url: string; expiresAt: string }
export interface StartPayment { packId: string; requestKey: string }
export interface StartedPayment { payment: Payment; checkoutUrl: string }
