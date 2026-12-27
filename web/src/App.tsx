import { useEffect, useState } from 'react'
import { WORKING } from '../../contracts/v2/types'
import { backend, forgetAll, preload, problemOf, remember, signIn, useLoaded } from './backend'
import type { Problem } from './backend/backend'
import { Icon } from './components/Icon'
import SignInPage from './features/sign-in/page'
import UploadPage from './features/upload/page'
import WorkspacesPage from './features/workspaces/page'
import ReportPage from './features/report/page'
import './workspace-index.css'
import './navbar.css'

type FeaturePage = React.ComponentType
const featureModules = import.meta.glob<{ default: FeaturePage }>('./features/*/page.tsx', { eager: true })
const normalisePath = (value: string) => value.replace(/\/+$/, '') || '/'

/** Decides between the sign-in page and the website. While sign-in is off everything is open, with sample data. */
export function App() {
  const [signedIn, setSignedIn] = useState<boolean | null>(signIn.on ? null : true)
  useEffect(() => {
    if (!signIn.on) return
    void signIn.needed().then(needed => setSignedIn(!needed), () => setSignedIn(false))
    return signIn.onChange(now => { if (!now) forgetAll(); setSignedIn(now) })
  }, [])
  if (signedIn === null) return <div className="app-shell"><main className="main"><p className="loading-note" role="status">Loading…</p></main></div>
  if (!signedIn) return <SignInPage/>
  return <Site/>
}

function Site() {
  const [path, setPath] = useState(normalisePath(window.location.pathname))
  const [dialog, setDialog] = useState(normalisePath(window.location.pathname) === '/workspaces' && new URLSearchParams(window.location.search).get('new') === '1')
  const [addTo, setAddTo] = useState('') // the workspace whose "Add statement" was pressed
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState('')
  useEffect(() => { const onPop = () => setPath(normalisePath(window.location.pathname)); window.addEventListener('popstate', onPop); return () => window.removeEventListener('popstate', onPop) }, [])
  useEffect(() => {
    if (!dialog) return
    const onEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') closeDialog() }
    window.addEventListener('keydown', onEscape)
    return () => window.removeEventListener('keydown', onEscape)
  }, [dialog])

  function openDialog() { setCreateError(''); setDialog(true) }
  function closeDialog() {
    setDialog(false)
    if (new URLSearchParams(window.location.search).get('new') === '1') window.history.replaceState({}, '', window.location.pathname)
  }
  function navigate(next: string) { const target = normalisePath(next); window.history.pushState({}, '', target); setPath(target); setAddTo(''); window.scrollTo(0, 0) }

  const segments = path.split('/').filter(Boolean)
  const workspaceId = segments[0] === 'workspaces' ? segments[1] : undefined
  const reportId = segments[0] === 'workspaces' && segments[2] === 'reports' ? segments[3] : undefined

  const account = useLoaded('account', () => backend.account())
  const workspaces = useLoaded('workspaces', () => backend.workspaces(), list => path === '/workspaces' && list.some(item => item.processing))
  const inside = useLoaded(workspaceId && !reportId ? `workspace ${workspaceId}` : null, async () => {
    const [workspace, reports] = await Promise.all([backend.openWorkspace(workspaceId!), backend.reports(workspaceId!)])
    reports.forEach(item => remember(`report ${item.id}`, item)) // a report page then opens at once
    return { workspace, reports }
  }, ({ reports }) => signIn.on && reports.some(item => WORKING.includes(item.status)))
  const report = useLoaded(reportId ? `report ${reportId}` : null, () => backend.report(reportId!), item => signIn.on && WORKING.includes(item.status))

  // Credits and the list change when a report is finished, and when another page is opened
  const working = inside.value?.reports.filter(item => WORKING.includes(item.status)).length ?? 0
  const status = report.value?.status
  const { reload: reloadAccount } = account
  const { reload: reloadWorkspaces } = workspaces
  useEffect(() => { reloadAccount(); reloadWorkspaces() }, [path, working, status, reloadAccount, reloadWorkspaces])

  useEffect(() => { window.addEventListener('credits-changed', reloadAccount); return () => window.removeEventListener('credits-changed', reloadAccount) }, [reloadAccount])

  useEffect(() => preload('payments', () => backend.payments()), [])

  async function createWorkspace(name: string) {
    setCreating(true); setCreateError('')
    try {
      const made = await backend.createWorkspace(name)
      reloadWorkspaces(); closeDialog(); navigate(`/workspaces/${made.id}`)
    } catch (e) { setCreateError(problemOf(e).message) } finally { setCreating(false) }
  }

  // These pages have their name at the top left, and only the number of credits at the top right
  const named = workspaceId !== undefined || path === '/billing' || path === '/settings'
  const known = inside.error ? undefined : inside.value?.workspace ?? workspaces.value?.find(item => item.id === workspaceId)
  const featureName = segments[0] || ''
  const AdditionalPage = featureModules[`./features/${featureName}/page.tsx`]?.default
  const credits = account.value?.credits.available
  const person = account.value ? account.value.name || account.value.email : ''
  const initials = person.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map(word => word[0].toUpperCase()).join('')
  if (path === '/sign-in' && !signIn.on) return <SignInPage onContinue={() => navigate('/')}/>
  const menu = [
    { path: '/', label: 'New analysis', shortLabel: 'Analyse', icon: 'document' as const },
    { path: '/workspaces', label: 'Workspaces', icon: 'grid' as const },
    { path: '/billing', label: 'Billing', icon: 'card' as const },
  ]
  return <div className={`app-shell ${named ? 'named-page' : ''}`}>
    <aside className="sidebar"><div className="brand" title="StatementSense"><span className="brand-mark"><Icon name="chart" size={17}/></span><span className="brand-name">StatementSense</span></div><nav aria-label="Main navigation">{menu.map(item => <button key={item.path} aria-label={item.label} className={`nav-item ${path === item.path || item.path === '/workspaces' && path.startsWith('/workspaces') ? 'active' : ''}`} onClick={() => navigate(item.path)}><span className="nav-icon"><Icon name={item.icon} size={16}/></span><span className="nav-label">{'shortLabel' in item ? item.shortLabel : item.label}</span></button>)}</nav><button className={`nav-item settings ${path === '/settings' ? 'active' : ''}`} onClick={() => navigate('/settings')}><span className="nav-icon"><Icon name="settings" size={16}/></span><span className="nav-label">Settings</span></button>{person && <div className="sidebar-account" title={person}><span className="sidebar-avatar">{initials}</span><span className="sidebar-person">{person}</span></div>}</aside>
    <main className="main"><header className="topbar"><span className="mobile-brand">StatementSense</span><span className="credit">{credits === undefined ? '' : `${credits} ${credits === 1 ? 'credit' : 'credits'}`} <span className="dot">·</span> <button onClick={() => navigate('/billing')}>Buy credits</button></span></header>
      {path === '/' || path === '/new-analysis' || path === '/sign-in' ? <UploadPage key={addTo} into={addTo} workspaces={workspaces.value ?? []} first={workspaces.value?.length === 0} onStarted={made => { remember(`report ${made.id}`, made); if (['/', '/new-analysis'].includes(normalisePath(window.location.pathname))) navigate(`/workspaces/${made.workspaceId}/reports/${made.id}`); else reloadWorkspaces() }} onCreate={openDialog} onBuy={() => navigate('/billing')}/>
        : reportId ? report.value ? <ReportPage key={reportId} report={report.value} onChanged={report.reload} onAgain={() => navigate('/')} onBack={() => navigate(`/workspaces/${workspaceId}`)} onList={() => navigate('/workspaces')}/> : <Waiting problem={report.error} again={report.reload} what="report" back={() => navigate(`/workspaces/${workspaceId}`)}/>
        : path === '/workspaces' && !workspaces.value ? <Waiting problem={workspaces.error} again={workspaces.reload} what="workspaces"/>
        : workspaceId && !known ? <Waiting problem={inside.error} again={inside.reload} what="workspace" back={() => navigate('/workspaces')}/>
        : path === '/workspaces' || workspaceId ? <WorkspacesPage workspaces={workspaces.value ?? []} workspace={workspaceId ? known : null} reports={inside.value?.reports} onCreate={openDialog} onOpen={id => navigate(id ? `/workspaces/${id}` : '/workspaces')} onRename={async (id, name) => { await backend.renameWorkspace(id, name); reloadWorkspaces() }} onDelete={async id => { await backend.deleteWorkspace(id); reloadWorkspaces(); reloadAccount() }} onAdd={id => { navigate('/'); setAddTo(id) }} onReport={(id, target) => navigate(`/workspaces/${id}/reports/${target}`)}/>
        : AdditionalPage ? <AdditionalPage/>
        : <section className="placeholder-screen"><div className="eyebrow">STATEMENTSENSE</div><h1>Page not found</h1><button className="outline-button" onClick={() => navigate('/')}>Back to new analysis</button></section>}
    </main>
    {dialog && <div className="dialog-backdrop" onClick={closeDialog}><div className="dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title" onClick={event => event.stopPropagation()}><button className="dialog-close icon-button" aria-label="Close" onClick={closeDialog}><Icon name="close"/></button><h2 id="dialog-title">New workspace</h2><form onSubmit={event => { event.preventDefault(); const name = String(new FormData(event.currentTarget).get('name') || '').trim(); if (name && !creating) void createWorkspace(name) }}><label htmlFor="workspace-name">Workspace name</label><input id="workspace-name" name="name" maxLength={60} required placeholder="Personal finances" autoFocus/>{createError && <p className="error" role="alert">{createError}</p>}<div className="dialog-actions"><button type="button" className="outline-button" onClick={closeDialog}>Cancel</button><button type="submit" className="green-button" disabled={creating}>Create workspace</button></div></form></div></div>}
  </div>
}

function Waiting({ problem, again, what, back }: { problem?: Problem, again: () => void, what: string, back?: () => void }) {
  if (!problem) return <p className="loading-note" role="status">Loading your {what}…</p>
  return <section className="content-screen"><div className="state-panel" role="alert"><strong>{problem.code === 'NOT_FOUND' ? `We could not find that ${what}` : `We could not load your ${what}`}</strong>{problem.code !== 'NOT_FOUND' && <p>{problem.message}</p>}{problem.retryable && <button className="outline-button" onClick={again}>Try again</button>}{back && <button className="outline-button" onClick={back}>Back</button>}</div></section>
}
