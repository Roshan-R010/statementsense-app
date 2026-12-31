import type { ApiError, ErrorCode } from "../../contracts/v2/types.ts";

type Status = 400 | 401 | 402 | 404 | 409 | 413 | 415 | 422 | 429 | 503;
const ERRORS: Record<ErrorCode, [status: Status, message: string, retryable?: true]> = {
  NOT_SIGNED_IN: [401, "Please sign in again."],
  NOT_FOUND: [404, "We could not find that."],
  INVALID_INPUT: [400, "Something in that request was not right."],
  FILE_TYPE_NOT_SUPPORTED: [415, "Upload a PDF or Excel file (.pdf, .xlsx, .xls)."],
  FILE_TOO_LARGE: [413, "This file is over 20 MB."],
  WRONG_PASSWORD: [422, "That password did not open the statement.", true],
  TOO_MANY_PASSWORD_TRIES: [422, "Too many wrong passwords. Upload the statements again. Your credit was returned."],
  UPLOAD_EXPIRED: [422, "No password came within 24 hours, so the file was deleted. Your credit was returned."],
  STATEMENT_UNREADABLE: [422, "This statement could not be read, so no report was made. Your credit was returned."],
  FORMAT_NOT_SUPPORTED: [422, "This statement format is not supported yet, so no report was made. Your credit was returned."],
  NOT_A_STATEMENT: [422, "This does not look like a bank statement, so no report was made. Your credit was returned."],
  SCAN_NOT_SUPPORTED: [422, "No scans or photos. Upload the original PDF from your bank's app, website or email. Your credit was returned."],
  FILE_NOT_SAFE: [422, "This file is not safe to open, so no report was made. Download the statement again from your bank. Your credit was returned."],
  UPLOADS_PAUSED: [429, "Uploads are paused: too many files that were not bank statements. Try again later."],
  DIFFERENT_BANKS: [422, "These statements are from different banks. Make one report for each bank. Your credit was returned."],
  INSUFFICIENT_CREDITS: [402, "You need 1 credit to do this."],
  REPORT_IN_PROGRESS: [409, "5 reports are already being made. Try again when one is ready."],
  RATE_LIMITED: [429, "That is a lot of uploads for one day. Try again tomorrow.", true],
  SERVICE_UNAVAILABLE: [503, "Something went wrong on our side. Try again soon.", true],
};

export const isCode = (text: unknown): text is ErrorCode => typeof text === "string" && Object.hasOwn(ERRORS, text);

export function apiError(code: ErrorCode, message?: string): ApiError {
  return { code, message: message || ERRORS[code][1], retryable: ERRORS[code][2] ?? false };
}

export class Refused extends Error {
  readonly code: ErrorCode;
  readonly shown: string | undefined;
  constructor(code: ErrorCode, shown?: string) {
    super(code);
    this.code = code;
    this.shown = shown;
  }
  get status(): Status { return ERRORS[this.code][0]; }
}
