import { useMemo, useState } from 'react'
import type { Report, Workspace } from '../../../../contracts/v2/types'
import { problemOf } from '../../backend'
import Inside from './inside'

type Props = { workspaces: Workspace[], workspace: Workspace | null | undefined, reports: Report[] | undefined, onCreate: () => void, onOpen: (id: string) => void, onRename: (id: string, name: string) => Promise<void>, onDelete: (id: string) => Promise<void>, onAdd: (workspaceId: string) => void, onReport: (workspaceId: string, reportId: string) => void }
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
  const [menuId, setMenuId] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  async function change(work: () => Promise<void>, done: () => void) {
    if (busy) return
    setBusy(true); setProblem('')
    try { await work(); done() } catch (e) { setProblem(problemOf(e).message) } finally { setBusy(false) }
  }
  const visible = useMemo(() => workspaces.filter(item => item.name.toLowerCase().includes(query.toLowerCase())).sort((a, b) => sort === 'name' ? a.name.localeCompare(b.name) : b.lastOpenedAt.localeCompare(a.lastOpenedAt)), [workspaces, query, sort])
  if (workspace === undefined) return <section className="content-screen"><h1>Workspace unavailable</h1><p>We could not find that workspace.</p><button className="outline-button" onClick={() => onOpen(workspaces[0]?.id || '')}>Back to workspaces</button></section>

  if (workspace === null) return <section className="content-screen workspace-index" aria-labelledby="workspaces-title">
    <div className="workspace-index-heading"><h1 id="workspaces-title">Workspaces</h1><button className="green-button" onClick={onCreate}><span aria-hidden="true">+</span> New workspace</button></div>
    <div className="workspace-index-toolbar">
      <label className="workspace-search-field" htmlFor="workspace-search"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="11" cy="11" r="6"/><path d="m16 16 4 4"/></svg><input id="workspace-search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search workspaces"/></label>
      <label className="workspace-sort-field" htmlFor="workspace-sort"><span>Sort:</span><select id="workspace-sort" value={sort} onChange={event => setSort(event.target.value as typeof sort)}><option value="recent">Last opened</option><option value="name">Name</option></select></label>
    </div>
    {visible.length === 0 ? <div className="state-panel"><strong>No workspaces found</strong><p>Try another search or create a workspace.</p><button className="outline-button" onClick={onCreate}>Create workspace</button></div> : <div className="workspace-cards">{visible.map(item => <article className="workspace-card" key={item.id}><button className="card-open" onClick={() => onOpen(item.id)}><strong>{item.name}</strong>{item.processing ? <span className="workspace-processing"><span aria-hidden="true"/>Processing statement</span> : <small>{openedLabel(item.lastOpenedAt)}</small>}</button><button className="workspace-options" aria-label={`Options for ${item.name}`} aria-expanded={menuId === item.id} onClick={() => setMenuId(menuId === item.id ? null : item.id)}>···</button>{menuId === item.id && <div className="card-menu"><button onClick={() => { setProblem(''); setEditingId(item.id); setMenuId(null) }}>Rename</button><button onClick={() => { setProblem(''); setDeletingId(item.id); setMenuId(null) }}>Delete</button></div>}</article>)}</div>}
    {editingId && <div className="dialog-backdrop"><div className="dialog" role="dialog" aria-modal="true" aria-labelledby="rename-title"><h2 id="rename-title">Rename workspace</h2><form onSubmit={event => { event.preventDefault(); const name = String(new FormData(event.currentTarget).get('name') || '').trim(); if (name) void change(() => onRename(editingId, name), () => setEditingId(null)) }}><label htmlFor="rename-name">Workspace name</label><input id="rename-name" name="name" defaultValue={workspaces.find(item => item.id === editingId)?.name} maxLength={60} required autoFocus/>{problem && <p className="error" role="alert">{problem}</p>}<div className="dialog-actions"><button type="button" className="outline-button" onClick={() => setEditingId(null)}>Cancel</button><button className="green-button" disabled={busy}>Save name</button></div></form></div></div>}
    {deletingId && <div className="dialog-backdrop"><div className="dialog" role="dialog" aria-modal="true" aria-labelledby="delete-title"><h2 id="delete-title">Delete workspace?</h2><p>This also deletes its reports for good. It cannot be undone.</p>{problem && <p className="error" role="alert">{problem}</p>}<div className="dialog-actions"><button className="outline-button" onClick={() => setDeletingId(null)}>Cancel</button><button className="green-button" disabled={busy} onClick={() => change(() => onDelete(deletingId), () => setDeletingId(null))}>Delete workspace</button></div></div></div>}
  </section>

  return <Inside workspace={workspace} reports={reports} onList={() => onOpen('')} onAdd={() => onAdd(workspace.id)} onReport={reportId => onReport(workspace.id, reportId)}/>
}
