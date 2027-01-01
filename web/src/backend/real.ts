import type { SignIn } from '../../../contracts/v2/sign-in'
import type { ApiError, FilesArrived, Page, Report, ReportPdf, StartedReport } from '../../../contracts/v2/types'
import { Problem, type Backend } from './backend'

const offline: ApiError = { code: 'SERVICE_UNAVAILABLE', message: 'We could not reach StatementSense. Check your internet and try again.', retryable: true }

const ourSide: ApiError = { code: 'SERVICE_UNAVAILABLE', message: 'Something went wrong on our side. Please try again in a minute.', retryable: true }

export function realBackend(signIn: SignIn): Backend {
  const reach = <T>(work: Promise<T>) => work.catch(() => { throw new Problem(offline, true) })
  async function ask<T>(method: string, path: string, body?: unknown): Promise<T> {
    const send = async (token: string | null) => {
      const response = await reach(fetch(`/api${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body),
        headers: { ...(token && { authorization: `Bearer ${token}` }), ...(body !== undefined && { 'content-type': 'application/json' }) } }))
      return { ok: response.ok, empty: response.status === 204, answer: await response.json().catch(() => null) as unknown }
    }
    const refused = (got: { answer: unknown }) => (got.answer as ApiError | null)?.code === 'NOT_SIGNED_IN'
    const token = await reach(signIn.token())
    let got = await send(token)
    if (refused(got)) {
      // One refused token does not mean they signed out: a newer one is tried first
      const newer = token && await reach(signIn.renew(token))
      if (newer) { got = await send(newer); if (refused(got)) throw new Problem(ourSide) }
      else await signIn.signOut().catch(() => {}) // it has really ended: shows the sign-in page
    }
    if (got.empty) return undefined as T
    if (got.ok && got.answer !== null) return got.answer as T
    const error = got.answer as ApiError | null
    throw new Problem(typeof error?.message === 'string' ? error : ourSide)
  }
  const at = encodeURIComponent
  return {
    account: () => ask('GET', '/account'),
    deleteAccount: () => ask('DELETE', '/account'),
    workspaces: () => ask('GET', '/workspaces'),
    openWorkspace: id => ask('GET', `/workspaces/${at(id)}`),
    createWorkspace: name => ask('POST', '/workspaces', { name }),
    renameWorkspace: (id, name) => ask('PATCH', `/workspaces/${at(id)}`, { name }),
    deleteWorkspace: id => ask('DELETE', `/workspaces/${at(id)}`),
    async reports(id) {
      const all: Report[] = []
      let cursor: string | null = ''
      while (cursor !== null) {
        const page: Page<Report> = await ask('GET', `/workspaces/${at(id)}/reports${cursor ? `?cursor=${at(cursor)}` : ''}`)
        all.push(...page.items); cursor = page.nextCursor
      }
      return all
    },
    report: id => ask('GET', `/reports/${at(id)}`),
    deleteReport: id => ask('DELETE', `/reports/${at(id)}`),
    reportPage: id => ask('GET', `/reports/${at(id)}/page`),
    pdf: async id => (await ask<ReportPdf>('GET', `/reports/${at(id)}/pdf`)).url,
    async startReport(files, passwords, workspaceId, requestKey, replaces, sent) {
      const { report, uploadUrls } = await ask<StartedReport>('POST', '/reports',
        { files: files.map(file => ({ fileName: file.name, sizeBytes: file.size })), workspaceId, requestKey, ...(replaces && { replaces }) })
      let done = 0
      sent(done)
      const results = await Promise.allSettled(uploadUrls.map(async (url, index) => {
        // The files go straight to the private storage. null: this one had already arrived
        if (url) {
          const answer = await fetch(url, { method: 'PUT', body: files[index], headers: { 'content-type': files[index].type || 'application/octet-stream' } }).catch(() => null)
          if (!answer?.ok) throw new Problem({ ...offline, message: `${files[index].name} could not be sent. Check your internet and press Generate report again.` })
        }
        sent(++done)
      }))
      const failed = results.find(result => result.status === 'rejected')
      if (failed) throw failed.reason
      const given = report.files.flatMap(({ id }, index) => passwords[index] ? [{ fileId: id, password: passwords[index] }] : [])
      return ask('POST', `/reports/${at(report.id)}/uploaded`, given.length ? { passwords: given } satisfies FilesArrived : undefined)
    },
    givePassword: (id, fileId, password) => ask('POST', `/reports/${at(id)}/password`, { fileId, password }),
    retry: id => ask('POST', `/reports/${at(id)}/retry`),
    payments: cursor => ask('GET', `/payments${cursor ? `?cursor=${at(cursor)}` : ''}`),
    payment: id => ask('GET', `/payments/${at(id)}`),
    startPayment: (plan, requestKey, count) => ask('POST', '/payments', { plan, count, requestKey }),
    stats: (which, days) => ask('GET', `/stats/${which}${days ? `?days=${days}` : ''}`),
  }
}
