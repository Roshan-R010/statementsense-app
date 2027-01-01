// What the pages can ask. real.ts asks our API; sample.ts answers with invented data. index.ts chooses.
import { errors } from '../../../contracts/v2/samples'
import type { Account, ApiError, Page, Payment, PlanId, Report, ReportPage, StartedPayment, StatsAnswer, Workspace } from '../../../contracts/v2/types'

/** Every failure a page sees. Its message is safe to show. */
export class Problem extends Error {
  code: ApiError['code']
  retryable: boolean
  /** No answer came at all: the internet, most often. */
  unreachable: boolean
  constructor(error: ApiError, unreachable = false) { super(error.message); this.unreachable = unreachable; this.code = error.code; this.retryable = error.retryable }
}
export const problemOf = (e: unknown) => e instanceof Problem ? e : new Problem(errors.SERVICE_UNAVAILABLE)

export interface Backend {
  account(): Promise<Account>
  deleteAccount(): Promise<void>
  workspaces(): Promise<Workspace[]>
  /** Also sets "Opened today". */
  openWorkspace(id: string): Promise<Workspace>
  createWorkspace(name: string): Promise<Workspace>
  renameWorkspace(id: string, name: string): Promise<Workspace>
  deleteWorkspace(id: string): Promise<void>
  /** All reports of a workspace, newest first. */
  reports(workspaceId: string): Promise<Report[]>
  report(id: string): Promise<Report>
  /** For good. A credit that is still held comes back. */
  deleteReport(id: string): Promise<void>
  reportPage(id: string): Promise<ReportPage>
  /** A link that works for 5 minutes. */
  pdf(id: string): Promise<string | null>
  /** Sends the files and puts the report in the queue. passwords: one for each file, null for an open one. Repeat with the same requestKey: nothing is made twice.
      replaces: the key of an upload this tab began and never finished. */
  startReport(files: File[], passwords: (string | null)[], workspaceId: string | null, requestKey: string, replaces: string | null, sent: (files: number) => void): Promise<Report>
  givePassword(id: string, fileId: string, password: string): Promise<Report>
  retry(id: string): Promise<Report>
  payments(cursor?: string): Promise<Page<Payment>>
  payment(id: string): Promise<Payment>
  /** many: only for single reports */
  startPayment(plan: PlanId, requestKey: string, many?: number): Promise<StartedPayment>
  /** The owner's page. Anyone else gets NOT_FOUND. days: null is everything */
  stats(which: 'web' | 'bot', days: number | null): Promise<StatsAnswer>
}
