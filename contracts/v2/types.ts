// Version 2, for the designs of 26 December 2026. Only branch1 edits this folder.
// Dates and times are ISO 8601 text in UTC. ALL MONEY IS IN PAISE: 100 = Rs 1.

export type ReportStatus =
  | "uploading"
  | "queued"
  | "reading" // "Reading transactions"
  | "learning_format" // a layout we have not seen: can take about 5 minutes
  | "building_report" // "Building summary"
  | "needs_password"
  | "ready"
  | "ready_check" // ready, with something to check by hand. Never call this suspicious
  | "ready_suspicious" // ready, but the statement's own numbers do not add up
  | "failed" // see error. The credit was returned
  | "removed"; // the report passed its 30 days

/** These have a report to open and download. */
export const HAS_REPORT: readonly ReportStatus[] = ["ready", "ready_check", "ready_suspicious"];
/** Keep asking while a report has one of these. */
export const WORKING: readonly ReportStatus[] = ["queued", "reading", "learning_format", "building_report"];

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
  | "DIFFERENT_BANKS" // the files of one report must be of one bank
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
  filesPerReport: 6,
  maxFileBytes: 20 * 1024 * 1024,
  workspaceNameLength: 60,
  creditsPerPayment: 100,
  uploadHours: 24, // the uploaded files are deleted once the report is ready, and after 24 hours at the latest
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
  reportCount: number;
  processing: boolean; // show "Processing statement"
  needsPassword: boolean; // a report in it waits for a password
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
  entries: number; // how many do not add up. 0: a total, the opening balance, or where two statements join
  checked: number;
  short: string; // "19 Nov is off by ₹590. Check it by hand."
  long: string; // "1 of 857 entries does not add up: page 3, 19 Nov, gap of ₹590."
  places: { fileName: string; page: number; date: string; description: string; shouldBe: number; printed: number | null; gap: number | null }[]; // first 50
}

export interface StatementFile {
  id: string;
  fileName: string;
  state: "waiting" | "ok" | "needs_password" | "wrong_password" | "failed"; // "failed": this is the one that stopped the report
}

/** One report, made from 1 to 6 files of one bank. This is a row on the workspace page. */
export interface Report {
  id: string;
  workspaceId: string;
  workspaceName: string;
  files: StatementFile[]; // show the names until bank is known
  status: ReportStatus;
  bank: string | null; // "Bank of Baroda"
  accountEnds: string[]; // ["4821"]. More than one when the files are of different accounts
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
  removedAt: string | null; // when it will be deleted
}

export type FlagLevel = "high" | "watch" | "info";

/** Everything on the report page. Each part is one tab. */
export interface ReportPage {
  report: Report;
  title: string; // the account holder, or the bank when no name is printed
  overview: {
    moneyIn: number;
    moneyOut: number;
    net: number;
    averageBalance: number | null;
    openingBalance: number | null; // null when there is more than one account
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
  reportId: string | null;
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
export interface StartReport {
  files: { fileName: string; sizeBytes: number }[]; // 1 to 6, all of one bank
  workspaceId: string | null; // null: a new "Workspace 1", "Workspace 2"... is made for it
  requestKey: string; // a new random id each time files are chosen; the same one when repeating the request
}
export interface StartedReport { report: Report; uploadUrls: (string | null)[] } // in the order of files. null: that file has already arrived
export interface GivePassword { fileId: string; password: string } // also tried on the other locked files
export interface ReportPdf { url: string; expiresAt: string }
export interface StartPayment {
  credits: number; // 1 to 100
  requestKey: string; // a new random id per click; reuse it when retrying, so nobody pays twice
}
export interface StartedPayment { payment: Payment; checkoutUrl: string }
