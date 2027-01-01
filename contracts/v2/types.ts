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
  | "removed"; // the report passed its 180 days

/** These have a report to open and download. */
export const HAS_REPORT: readonly ReportStatus[] = ["ready", "ready_check", "ready_suspicious"];
/** Keep asking while a report has one of these. */
export const WORKING: readonly ReportStatus[] = ["queued", "reading", "learning_format", "building_report"];

export type PaymentStatus = "pending" | "paid" | "failed" | "cancelled" | "refunded";
export type CreditType = "purchase" | "grant" | "hold" | "release" | "charge" | "refund" | "expire";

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
  | "NOT_A_STATEMENT" // this one and the next two: after 3 of them uploads stop for an hour, after 6 in a day for a day
  | "SCAN_NOT_SUPPORTED" // a scan or a photo: it has no text
  | "FILE_NOT_SAFE" // starts a program, or opens to something huge
  | "UPLOADS_PAUSED" // the message says how long
  | "DIFFERENT_BANKS" // the files of one report must be of one bank
  | "INSUFFICIENT_CREDITS"
  | "REPORT_IN_PROGRESS" // LIMITS.reportsAtOnce are already being made for this person, in all workspaces together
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
  reportsAtOnce: 5, // for one person, on all tabs and devices together. More: REPORT_IN_PROGRESS
  maxFileBytes: 20 * 1024 * 1024,
  workspaceNameLength: 60,
  singlesAtOnce: 1000, // single reports in one payment
  uploadHours: 24, // the uploaded files are deleted once the report is ready, and after 24 hours at the latest
  reportDays: 180,
} as const;

export type PlanId = "single" | "starter" | "pro" | "business";
/** What people can buy, in the order to show it. The database sets the price (`offer`); a test checks that these are the same. */
export const PLANS: readonly { id: PlanId; name: string; reports: number; pricePaise: number; days: number }[] = [
  { id: "single", name: "Single report", reports: 1, pricePaise: 3900, days: 30 },
  { id: "starter", name: "Starter", reports: 20, pricePaise: 69900, days: 30 },
  { id: "pro", name: "Pro", reports: 50, pricePaise: 149900, days: 30 },
  { id: "business", name: "Business", reports: 100, pricePaise: 249900, days: 30 },
];

export interface Account {
  id: string;
  name: string; // may be "" : then show the email
  email: string;
  credits: { available: number; held: number }; // available: with those of the plan
  plan: { id: PlanId; left: number; endsAt: string } | null; // null: no plan is running
  singles: { left: number; endsAt: string } | null; // unused single reports; endsAt: when the first one ends. Other credits never end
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
  missing?: string; // nothing is wrong, but no statement was given for these days: "April 2026"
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

/** Everything on the report page. */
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
    worthALook: { level: FlagLevel; text: string; section?: FlagSection }[]; // the flags. section: where to read more
  };
  cashflow: (Month & { averageBalance: number | null; entriesIn: number; entriesOut: number; returns: number;
    noStatement?: true })[]; // no statement covers this month: its zeros are unknown, so leave it out of averages
  loansAndReturns: {
    loans: { lender: string; type: string; emi: number | null; paid: number; received: number; payments: number; missedMonths: string[] }[];
    returns: { date: string; chequeNo: string; amount: number; reason: string; direction: string }[];
  };
  parties: { paidIn: Party[]; paidOut: Party[] }; // largest first, at most 50 each
  checks: { name: string; ok: boolean; detail: string }[];
  details?: ReportDetails; // missing on reports made before 27 December 2026: their files are gone, so it cannot be added
}
export type FlagSection = "cashflow" | "returns" | "loans" | "parties" | "unknown";

/** The same lists as in the PDF. Dates are date only. Amounts are never negative, except balances. */
export interface ReportDetails {
  statements: { fileName: string; bank: string; accountEnds: string; periodFrom: string | null; periodTo: string | null;
    openingBalance: number | null; closingBalance: number | null; entries: number }[];
  returns: ReturnedPayment[]; // date order
  sentBack: { date: string; moneyIn: number; moneyOut: number; balance: number | null; reason: string; bankWords: string }[]; // NEFT, IMPS... not counted as returns
  recurring: { party: string; total: number; payments: number; lines: RecurringLine[] }[]; // largest first
  loans: { lender: string; about: string; emi: number | null; paid: number; received: number; payments: number;
    entries: { date: string; paid: number; received: number; what: string }[] }[]; // about: "Finance company. No payment in Nov 2026."
  partiesByMonth: { month: string; moneyIn: PartySide; moneyOut: PartySide }[];
  unknown: { moneyIn: number; moneyOut: number; entries: number; // all of them
    listed: { date: string; moneyIn: number; moneyOut: number; bankWords: string }[]; // Rs 10,000 or more
    smallEntries: number; smallTotal: number }; // the rest
  cheques: { issued: Cheque[]; deposited: Cheque[]; returned: Cheque[] }; // cheque number order
  modes: { moneyIn: ModeShare[]; moneyOut: ModeShare[] }; // largest first
}
export interface ReturnedPayment {
  date: string;
  countedIn: string; // "2026-11": the month it counts in. Not always the month of date, when only the charge is in the statement
  chequeNo: string;
  amount: number | null; // null: only the return charge is in the statement
  balance: number | null;
  kind: "funds" | "technical" | "unknown";
  reason: string; // "" when the bank gives none
  direction: string;
  charge: number;
  bankWords: string;
}
export interface RecurringLine {
  amount: number | null; // null: different amounts
  payments: number;
  total: number;
  pattern: string; // "Monthly, 11th"
  about: string; // "Mandate …1234", or ""
  dates: string[];
  others: { amount: number; date: string }[]; // payments in this line of a slightly different amount
}
export interface PartySide { total: number; entries: number; rows: Party[]; rest: Party | null } // rest: small parties together
export interface Cheque { date: string; chequeNo: string; amount: number; party: string }
export interface ModeShare { mode: string; amount: number; entries: number; percent: number } // 25.5. They add up to 100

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
  plan: PlanId;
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
  replaces?: string | null; // the requestKey of an upload this tab began but never finished: it is taken away
}
export interface StartedReport { report: Report; uploadUrls: (string | null)[] } // in the order of files. null: that file has already arrived
export interface GivePassword { fileId: string; password: string } // also tried on the other locked files
export interface FilesArrived { passwords?: GivePassword[] } // of the locked files, when they were asked for before sending
export interface ReportPdf { url: string; expiresAt: string }
export interface StartPayment {
  plan: PlanId;
  count?: number; // only for "single": how many, 1 to LIMITS.singlesAtOnce. Left out: 1. The price is that many times the plan's
  requestKey: string; // a new random id per click, and when plan or count changes; reuse it when retrying, so nobody pays twice
}
export interface StartedPayment { payment: Payment; checkoutUrl: string }

/** The owner's page. The website's own numbers, or the Telegram bot's: never added together. */
export interface Stats {
  /** When these were counted. */
  at: string
  /** For the bot, `made` counts reports; the others count statements. */
  reports: { made: number; check: number; suspicious: number; failed: number }
  /** Why they failed. The website: an ErrorCode. */
  reasons: { name: string; count: number }[]
  banks: { name: string; made: number; failed: number }[]
  /** At least the last 7 days, at most 90. */
  days: { day: string; made: number; failed: number }[]
  /** signIns: null where nobody signs in (the bot). */
  people: { signUps: number; signIns: number | null; active: number }
  money: { paise: number; plans: { plan: string; payments: number; paise: number }[] }
  /** limitPaise: the most Claude may cost in a day. null: not known yet. */
  claude: { paise: number; todayPaise: number; limitPaise: number | null }
  /** Claude's last step: it wrote the fix, one that worked before was enough, or nothing helped. */
  fixes: { claude: number; saved: number; failed: number }
  /** When the report maker was last heard. null: never, or the bot. */
  workerAt: string | null
  customers: { who: string; plan: string | null; left: number; reports: number; paidPaise: number; lastAt: string | null }[]
}
/** stats: null while the bot has not sent its numbers yet. */
export interface StatsAnswer { stats: Stats | null }
