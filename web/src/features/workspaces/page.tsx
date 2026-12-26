import { useMemo, useState } from 'react'
import { HAS_REPORT, WORKING, type Report, type Workspace } from '../../../../contracts/v2/types'
import { problemOf } from '../../backend'
import { useDownload } from '../report/download'

type Props = { workspaces: Workspace[], workspace: Workspace | null | undefined, reports: Report[], onCreate: () => void, onOpen: (id: string) => void, onRename: (id: string, name: string) => Promise<void>, onDelete: (id: string) => Promise<void>, onAdd: () => void, onReport: (workspaceId: string, reportId: string) => void }
const money = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN')}`
const labels: Record<Report['status'], string> = { uploading: 'Uploading', queued: 'Queued', reading: 'Reading transactions', learning_format: 'Learning this layout', building_report: 'Building summary', needs_password: 'Needs password', ready: 'Ready', ready_check: 'Ready, please check', ready_suspicious: 'SUSPICIOUS', failed: 'Failed', removed: 'Removed' }
function openedLabel(value: string) {
  const date = new Date(value)
  const today = new Date()
  const days = Math.max(0, Math.round((new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime() - new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()) / 86_400_000))
  if (days === 0) return 'Opened today'
  if (days === 1) return 'Opened yesterday'
  if (days < 7) return `Opened ${days} days ago`
  if (days < 14) return 'Opened 1 week ago'
  return `Opened ${date.toLocaleDateString('en-IN')}`
}
export default function WorkspacesPage({ workspaces, workspace, reports, onCreate, onOpen, onRename, onDelete, onAdd, onReport }: Props) {
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<'recent' | 'name'>('recent')
  const [view, setView] = useState<'simple' | 'detailed'>('simple')
  const [menuId, setMenuId] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const download = useDownload()
  async function change(work: () => Promise<void>, done: () => void) {
    if (busy) return
    setBusy(true); setProblem('')
    try { await work(); done() } catch (e) { setProblem(problemOf(e).message) } finally { setBusy(false) }
  }
  const visible = useMemo(() => workspaces.filter(item => item.name.toLowerCase().includes(query.toLowerCase())).sort((a, b) => sort === 'name' ? a.name.localeCompare(b.name) : b.lastOpenedAt.localeCompare(a.lastOpenedAt)), [workspaces, query, sort])
  if (workspace === undefined) return <section className="content-screen"><h1>Workspace unavailable</h1><p>We could not find that workspace.</p><button className="outline-button" onClick={() => onOpen(workspaces[0]?.id || '')}>Back to workspaces</button></section>

  if (workspace === null) return <section className="content-screen workspace-index" aria-labelledby="workspaces-title">
    <div className="workspace-index-heading"><h1 id="workspaces-title">Workspaces</h1><button className="primary-button" onClick={onCreate}><span aria-hidden="true">+</span> New workspace</button></div>
    <div className="workspace-index-toolbar">
      <label className="workspace-search-field" htmlFor="workspace-search"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="11" cy="11" r="6"/><path d="m16 16 4 4"/></svg><input id="workspace-search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search workspaces"/></label>
      <label className="workspace-sort-field" htmlFor="workspace-sort"><span>Sort:</span><select id="workspace-sort" value={sort} onChange={event => setSort(event.target.value as typeof sort)}><option value="recent">Last opened</option><option value="name">Name</option></select></label>
    </div>
    {visible.length === 0 ? <div className="state-panel"><strong>No workspaces found</strong><p>Try another search or create a workspace.</p><button className="outline-button" onClick={onCreate}>Create workspace</button></div> : <div className="workspace-cards">{visible.map(item => <article className="workspace-card" key={item.id}><button className="card-open" onClick={() => onOpen(item.id)}><strong>{item.name}</strong>{item.processing ? <span className="workspace-processing"><span aria-hidden="true"/>Processing statement</span> : <small>{openedLabel(item.lastOpenedAt)}</small>}</button><button className="workspace-options" aria-label={`Options for ${item.name}`} aria-expanded={menuId === item.id} onClick={() => setMenuId(menuId === item.id ? null : item.id)}>···</button>{menuId === item.id && <div className="card-menu"><button onClick={() => { setProblem(''); setEditingId(item.id); setMenuId(null) }}>Rename</button><button onClick={() => { setProblem(''); setDeletingId(item.id); setMenuId(null) }}>Delete</button></div>}</article>)}</div>}
    {editingId && <div className="dialog-backdrop"><div className="dialog" role="dialog" aria-modal="true" aria-labelledby="rename-title"><h2 id="rename-title">Rename workspace</h2><form onSubmit={event => { event.preventDefault(); const name = String(new FormData(event.currentTarget).get('name') || '').trim(); if (name) void change(() => onRename(editingId, name), () => setEditingId(null)) }}><label htmlFor="rename-name">Workspace name</label><input id="rename-name" name="name" defaultValue={workspaces.find(item => item.id === editingId)?.name} maxLength={60} required autoFocus/>{problem && <p className="error" role="alert">{problem}</p>}<div className="dialog-actions"><button type="button" className="outline-button" onClick={() => setEditingId(null)}>Cancel</button><button className="primary-button" disabled={busy}>Save name</button></div></form></div></div>}
    {deletingId && <div className="dialog-backdrop"><div className="dialog" role="dialog" aria-modal="true" aria-labelledby="delete-title"><h2 id="delete-title">Delete workspace?</h2><p>This also deletes its reports for good. It cannot be undone.</p>{problem && <p className="error" role="alert">{problem}</p>}<div className="dialog-actions"><button className="outline-button" onClick={() => setDeletingId(null)}>Cancel</button><button className="primary-button" disabled={busy} onClick={() => change(() => onDelete(deletingId), () => setDeletingId(null))}>Delete workspace</button></div></div></div>}
  </section>

  const rows = reports.filter(item => item.workspaceId === workspace.id)
  const months = [...new Set(rows.flatMap(item => item.months?.map(month => month.month) || []))].sort()
  const completed = rows.filter(item => HAS_REPORT.includes(item.status))
  const moneyIn = completed.reduce((sum, item) => sum + (item.moneyIn || 0), 0)
  const accounts = new Set(completed.flatMap(item => item.accountEnds.map(end => `${item.bank}:${end}`))).size
  return <section className="content-screen"><button className="text-link back-link" onClick={() => onOpen('')}>← Workspaces</button><div className="page-heading"><div><div className="eyebrow">WORKSPACE</div><h1>{workspace.name}</h1><p>{completed.length ? `${money(moneyIn)} came in across ${accounts} account${accounts === 1 ? '' : 's'}.` : 'Your reports will appear here.'}</p></div><button className="primary-button" onClick={onAdd}>+ Add statement</button></div><div className="view-switch" role="group" aria-label="Workspace view"><button className={view === 'simple' ? 'selected' : ''} onClick={() => setView('simple')}>Simple</button><button className={view === 'detailed' ? 'selected' : ''} onClick={() => setView('detailed')}>Detailed</button></div>
    {rows.length === 0 ? <div className="state-panel"><strong>No reports yet</strong><p>Add 1 to 6 statements from the same bank to make your first report.</p><button className="outline-button" onClick={onAdd}>Add statement</button></div> : <div className="report-rows">{view === 'detailed' && <div className="timeline-header"><span>Reports</span>{months.map(month => <span key={month}>{new Date(`${month}-01`).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' })}</span>)}</div>}{rows.map(item => <article className={`report-row ${view === 'detailed' ? 'detailed' : ''}`} key={item.id}><div className="report-row-main"><strong>{item.bank || item.files.map(file => file.fileName).join(', ')}</strong><span>{item.periodFrom && item.periodTo ? `${item.periodFrom} – ${item.periodTo}` : item.files.length + ' statement files'}{item.entryCount === null ? '' : ` · ${item.entryCount} ${item.entryCount === 1 ? 'entry' : 'entries'}`}</span><span className={`status-pill status-${item.status}`}>{labels[item.status]}</span>{item.error && <small className="error">{item.error.message}</small>}<div className="report-row-actions"><button className="text-link" onClick={() => onReport(workspace.id, item.id)}>{HAS_REPORT.includes(item.status) ? 'Open report' : item.status === 'needs_password' ? 'Enter password' : WORKING.includes(item.status) ? 'View progress' : 'View details'}</button>{HAS_REPORT.includes(item.status) && <button className="text-link" disabled={download.busy === item.id} onClick={() => download.start(item.id)}>{download.busy === item.id ? 'Preparing…' : 'Download'}</button>}</div>{download.message && download.about === item.id && <small className="error" role="status">{download.message}</small>}</div>{view === 'detailed' && months.map(month => <div key={month} className={`timeline-month ${item.months?.some(part => part.month === month) ? 'covered' : 'missing'}`}>{item.months?.some(part => part.month === month) ? '●' : '···'}</div>)}</article>)}</div>}
    <p className="privacy-note">Reports are kept for 30 days. Files are removed when a report is ready, or within 24 hours.</p>
  </section>
}
