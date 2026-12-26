// Version 2, for the designs of 26 December 2026. Only branch1 edits this folder.
// Dates and times are ISO 8601 text in UTC. ALL MONEY IS IN PAISE: 100 = Rs 1.

export type StatementStatus =
  | "uploading"
  | "queued"
  | "reading" // "Reading transactions"
  | "learning_format" // a layout we have not seen: can take about 5 minutes
  | "building_report" // "Building summary"
  | "needs_password"
  | "ready"
  | "ready_check" // ready, with entries to check by hand. Never call this suspicious
  | "ready_suspicious" // ready, but the statement's own numbers do not add up
  | "failed" // see error. The credit was returned
  | "removed"; // the report passed its 30 days

/** These have a report to open and download. */
export const HAS_REPORT: readonly StatementStatus[] = ["ready", "ready_check", "ready_suspicious"];
/** Keep asking while a statement has one of these. */
export const WORKING: readonly StatementStatus[] = ["queued", "reading", "learning_format", "building_report"];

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
  | "UPLOAD_EXPIRED" // no password came within 24 hours
  | "STATEMENT_UNREADABLE"
  | "FORMAT_NOT_SUPPORTED"
  | "INSUFFICIENT_CREDITS"
  | "REPORT_IN_PROGRESS" // one at a time for each person, in all workspaces together
  | "RATE_LIMITED"
  | "SERVICE_UNAVAILABLE";

export interface ApiError {
  code: ErrorCode;
  message: string; // plain words, safe to show
  retryable: boolean; // show "Try again" only when true
}

export const LIMITS = {
  fileTypes: [".pdf", ".xlsx", ".xls"],
  maxFileBytes: 20 * 1024 * 1024,
  workspaceNameLength: 60,
  creditsPerPayment: 100,
  uploadHours: 24, // the uploaded file is deleted once its report is ready, and after 24 hours at the latest
  reportDays: 30,
} as const;

export interface Account {
  id: string;
  name: string; // may be "" : then show the email
  email: string;
  credits: { available: number; held: number };
  creditPricePaise: number; // 5000 = Rs 50
}

export interface Workspace {
  id: string;
  name: string;
  statementCount: number;
  processing: boolean; // show "Processing statement"
  needsPassword: boolean; // a statement in it waits for a password
  createdAt: string;
  lastOpenedAt: string;
}

export interface Month {
  month: string; // "2026-10"
  moneyIn: number;
  moneyOut: number;
}

export interface Problem {
  kind: "check" | "suspicious"; // "check" is never called suspicious
  entries: number; // how many do not add up. 0: only a total or the opening balance differs
  checked: number;
  short: string; // "19 Nov is off by ₹590. Check it by hand."
  long: string; // "1 of 857 entries does not add up: page 3, 19 Nov, gap of ₹590."
  places: { page: number; date: string; description: string; shouldBe: number; printed: number | null; gap: number | null }[]; // first 50
}

/** One uploaded file, and its report once ready. This is a row on the workspace page. */
export interface Statement {
  id: string;
  workspaceId: string;
  workspaceName: string;
  fileName: string; // show this until bank is known
  status: StatementStatus;
  bank: string | null; // "Bank of Baroda"
  accountEnd: string | null; // "4821"
  periodFrom: string | null; // date only: 2026-10-01
  periodTo: string | null;
  entryCount: number | null;
  moneyIn: number | null;
  moneyOut: number | null;
  months: Month[] | null; // for the Detailed view. A month without entries is still listed, with zeros
  problem: Problem | null;
  message: string | null; // the reader's own words, safe to show
  error: ApiError | null; // for failed, and for a wrong password
  uploadedAt: string;
  reportRemovedAt: string | null;
}

export type FlagLevel = "high" | "watch" | "info";

/** Everything on the report page. Each part is one tab. */
export interface Report {
  statement: Statement;
  title: string; // the account holder, or the bank when no name is printed
  overview: {
    moneyIn: number;
    moneyOut: number;
    net: number;
    averageBalance: number | null;
    openingBalance: number | null;
    closingBalance: number | null;
    worthALook: { level: FlagLevel; text: string }[];
  };
  cashflow: (Month & { averageBalance: number | null; entriesIn: number; entriesOut: number; returns: number })[];
  loansAndReturns: {
    loans: { lender: string; type: string; emi: number | null; paid: number; received: number; payments: number; missedMonths: string[] }[];
    returns: { date: string; chequeNo: string; amount: number; reason: string; direction: string }[];
  };
  parties: { paidIn: Party[]; paidOut: Party[] }; // largest first, at most 50 each
  checks: { name: string; ok: boolean; detail: string }[];
}
export interface Party { name: string; amount: number; entries: number }

export interface CreditTransaction {
  id: string;
  type: CreditType;
  amount: number; // the change to available credits. "charge" is 0: the hold already took it
  statementId: string | null;
  paymentId: string | null;
  createdAt: string;
}

export interface Payment {
  id: string;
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
export interface NameWorkspace { name: string }
export interface StartUpload {
  fileName: string;
  sizeBytes: number;
  workspaceId: string | null; // null: a new "Workspace 1", "Workspace 2"... is made for it
  requestKey: string; // a new random id for each file chosen; the same one when repeating the request
}
export interface StartedUpload { statement: Statement; uploadUrl: string | null } // null: the file has already arrived
export interface GivePassword { password: string }
export interface ReportFile { url: string; expiresAt: string }
export interface StartPayment {
  credits: number; // 1 to 100
  requestKey: string; // a new random id per click; reuse it when retrying, so nobody pays twice
}
export interface StartedPayment { payment: Payment; checkoutUrl: string }
