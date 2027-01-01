// Invented data, kept in this browser tab only. Nothing is sent anywhere.
import { account, errors, payments, reportAfterWrongPassword, reportPages, reports } from '../../../contracts/v2/samples'
import type { Report, Workspace } from '../../../contracts/v2/types'
import { Problem, type Backend } from './backend'

const names = ['Personal finances', 'ABC Traders', 'Visa agency', 'Family account', 'Business account', 'Freelance income', 'May–December 2026', 'Priya accounts', 'Rental payments']
const openedDays = [0, 1, 2, 3, 3, 4, 5, 7, 7]

export function sampleBackend(): Backend {
  let spaces: Workspace[] = names.map((name, index) => {
    const openedAt = new Date(Date.now() - openedDays[index] * 86_400_000).toISOString()
    return { id: `wsp_${index + 1}`, name, reportCount: index === 0 ? 11 : index === 1 ? 1 : 0, processing: name === 'Business account',
      needsPassword: false, createdAt: openedAt, lastOpenedAt: openedAt }
  })
  let all: Report[] = [...Object.values(reports), { ...reports.ready, id: 'rpt_workspace_1', workspaceId: 'wsp_2' }]
  const space = (id: string) => { const found = spaces.find(item => item.id === id); if (!found) throw new Problem(errors.NOT_FOUND); return found }
  const named = (report: Report): Report => ({ ...report, workspaceName: spaces.find(item => item.id === report.workspaceId)?.name ?? report.workspaceName })
  const find = (id: string) => { const found = all.find(item => item.id === id); if (!found) throw new Problem(errors.NOT_FOUND); return named(found) }
  const change = (next: Report) => { all = all.map(item => item.id === next.id ? next : item); return named(next) }
  const create = (name: string) => {
    const now = new Date().toISOString()
    const made: Workspace = { id: `sample_${Date.now()}`, name, reportCount: 0, processing: false, needsPassword: false, createdAt: now, lastOpenedAt: now }
    spaces = [...spaces, made]
    return made
  }
  return {
    account: async () => account,
    deleteAccount: async () => {},
    workspaces: async () => spaces,
    openWorkspace: async id => space(id),
    createWorkspace: async name => create(name),
    renameWorkspace: async (id, name) => { const next = { ...space(id), name }; spaces = spaces.map(item => item.id === id ? next : item); return next },
    deleteWorkspace: async id => { spaces = spaces.filter(item => item.id !== id); all = all.filter(item => item.workspaceId !== id) },
    reports: async id => { space(id); return all.filter(item => item.workspaceId === id).map(named) },
    report: async id => find(id),
    deleteReport: async id => {
      const { workspaceId } = find(id)
      all = all.filter(item => item.id !== id)
      spaces = spaces.map(item => item.id === workspaceId ? { ...item, reportCount: item.reportCount - 1 } : item)
    },
    reportPage: async id => {
      const report = find(id)
      if (report.status !== 'ready' && report.status !== 'ready_check' && report.status !== 'ready_suspicious') throw new Problem(errors.NOT_FOUND)
      return { ...reportPages[report.status], report }
    },
    pdf: async () => null,
    startReport: async (files, _passwords, workspaceId, requestKey) => {
      let number = 1
      while (spaces.some(item => item.name.toLowerCase() === `workspace ${number}`)) number++
      const id = workspaceId ?? create(`Workspace ${number}`).id
      const report: Report = { ...reports.reading, id: `sample_report_${requestKey}`, workspaceId: id, uploadedAt: new Date().toISOString(),
        files: files.map((file, index) => ({ id: `sample_file_${index}`, fileName: file.name, state: 'waiting' })) }
      all = [report, ...all]
      spaces = spaces.map(item => item.id === id ? { ...item, reportCount: item.reportCount + 1, processing: true } : item)
      return named(report)
    },
    givePassword: async id => change({ ...reportAfterWrongPassword, id }),
    retry: async id => change({ ...find(id), status: 'queued', error: null }),
    payments: async () => ({ items: Object.values(payments), nextCursor: null }),
    payment: async id => Object.values(payments).find(item => item.id === id) ?? payments.pending,
    startPayment: async () => { throw new Problem({ ...errors.SERVICE_UNAVAILABLE, message: 'Sample only: Razorpay would open here. Nothing is charged.' }) },
    stats: async () => { throw new Problem(errors.NOT_FOUND) },
  }
}
