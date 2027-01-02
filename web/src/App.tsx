import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { WORKING, type PlanId } from '../../contracts/v2/types'
import { backend, forget, forgetAll, preload, problemOf, remember, signIn, useLoaded } from './backend'
import { Problem } from './backend/backend'
import { errors } from '../../contracts/v2/samples'
import { ErrorPage, Guard, LoadError } from './components/ErrorPage'
import { Icon } from './components/Icon'
import { titleOf } from './features/landing/heads'
import { isPublic, PublicPage } from './features/landing/public'
import SignInPage from './features/sign-in/page'
import UploadPage from './features/upload/page'
import { forgetKept, openAfterSignIn } from './features/upload/kept'
import { useUpload } from './features/upload/use-upload'
import WorkspacesPage from './features/workspaces/page'
import ReportPage from './features/report/page'
import { waitsFromNow } from './features/report/waiting'
import './workspace-index.css'
import './navbar.css'

type FeaturePage = React.ComponentType
const Stats = lazy(() => import('./features/stats/stats')) // only the owner's: no other browser needs it
const featureModules = import.meta.glob<{ default: FeaturePage }>('./features/*/page.tsx', { eager: true })
const normalisePath = (value: string) => value.replace(/\/+$/, '') || '/'

async function loadReports(workspaceId: string) {
  const reports = await backend.reports(workspaceId)
  reports.forEach(item => remember(`report ${item.id}`, item)) // a report page then opens at once
  return reports
}
const aheadOf = (workspaceId: string) => preload(`reports ${workspaceId}`, () => loadReports(workspaceId))

const noInternet = new Problem(errors.SERVICE_UNAVAILABLE, true)
const reloadPage = () => { if (navigator.onLine) window.location.reload() }

/** A sign-in is kept in this browser, or someone is just coming back from Google. Without that "/" is the front page, at once. */
function mayBeSignedIn() {
  try { return /[?&]code=/.test(window.location.search) || Object.keys(localStorage).some(key => /^sb-.*-auth-token$/.test(key)) } catch { return true }
}

/** Decides between the landing page, the sign-in page and the website. While sign-in is off everything is open, with sample data. */
export function App() {
  // Who is signed in. null: nobody. undefined: not known yet
  const [person, setPerson] = useState<string | null | undefined>(signIn.on ? undefined : 'sample')
  const [away, setAway] = useState(false) // the sign-in could not be checked. That does not mean they are signed out
  const was = useRef<string | null>(null) // signed in before: files chosen by a visitor stay, files of someone who signs out go
  const path = normalisePath(window.location.pathname)
  // A file dropped beside the upload box: without this the browser leaves the website and opens the file
  useEffect(() => {
    const stay = (event: DragEvent) => event.preventDefault()
    window.addEventListener('dragover', stay); window.addEventListener('drop', stay)
    return () => { window.removeEventListener('dragover', stay); window.removeEventListener('drop', stay) }
  }, [])
  useEffect(() => {
    if (!signIn.on) return
    // Also when someone else signed in, in another tab: nothing of the person before stays
    const now = (next: string | null) => { if (was.current && next !== was.current) { forgetAll(); void forgetKept() } was.current = next; setAway(false); setPerson(next) }
    let told = false
    void signIn.person().then(next => { if (!told) now(next) }, () => { if (!told) setAway(true) })
    return signIn.onChange(next => { told = true; now(next) })
  }, [])
  const signedIn = Boolean(person)
  // Never waits for the sign-in check: visitors and search engines see these pages at once
  const known = person !== undefined && !away
  const front = path === '/' && !signedIn && (person === null && navigator.onLine || !mayBeSignedIn())
  const open = isPublic(path) || front
  useEffect(() => { if (open || !signedIn) document.title = titleOf(path, signedIn) }, [open, path, signedIn])
  if (open) return <PublicPage path={path} signedIn={known ? signedIn : signIn.on && mayBeSignedIn()}/>
  if (away) return <LoadError whole problem={noInternet} again={reloadPage}/>
  if (person === undefined) return <div className="app-shell"><main className="main"><p className="loading-note" role="status">Loading…</p></main></div>
  // Without internet the sign-in cannot be checked: that does not mean they are signed out
  if (!signedIn && signIn.on && !navigator.onLine) return <LoadError whole problem={noInternet} again={reloadPage}/>
  if (!signedIn) return <SignInPage/>
  openAfterSignIn()
  return <Site key={person}/>
}

function Site() {
  const [path, setPath] = useState(normalisePath(window.location.pathname))
  const [dialog, setDialog] = useState(normalisePath(window.location.pathname) === '/workspaces' && new URLSearchParams(window.location.search).get('new') === '1')
  const [visit, setVisit] = useState(0) // goes up with every page opened, also the same one again
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState('')
  useEffect(() => { const onPop = () => { setPath(normalisePath(window.location.pathname)); setVisit(count => count + 1) }; window.addEventListener('popstate', onPop); return () => window.removeEventListener('popstate', onPop) }, [])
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
  function navigate(next: string) { const target = normalisePath(next); window.history.pushState({}, '', target); setPath(target); setVisit(count => count + 1); if (!upload.files.length) upload.saveIn(''); window.scrollTo(0, 0) }
  /** Billing, with this plan chosen. The files wait meanwhile. */
  function buy(plan: PlanId) { navigate('/billing'); window.history.replaceState({}, '', `/billing?plan=${plan}`) }
  useEffect(() => { document.title = titleOf(path, true) }, [path])
  const upload = useUpload(made => { waitsFromNow(made.id); remember(`report ${made.id}`, made); if (['/', '/new-analysis'].includes(normalisePath(window.location.pathname))) navigate(`/workspaces/${made.workspaceId}/reports/${made.id}`); else reloadWorkspaces() }, () => buy('single'))

  const segments = path.split('/').filter(Boolean)
  // /workspaces/one or /workspaces/one/reports/two. Anything longer is no page of ours
  const inWorkspace = segments[0] === 'workspaces' && (segments.length === 2 || segments.length === 4 && segments[2] === 'reports')
  const workspaceId = inWorkspace ? segments[1] : undefined
  const reportId = inWorkspace ? segments[3] : undefined

  const account = useLoaded('account', () => backend.account())
  const workspaces = useLoaded('workspaces', () => backend.workspaces(), list => path === '/workspaces' && list.some(item => item.processing))
  // The name is known from the list, so opening a workspace waits for its reports only, and those are often here already
  const opened = useLoaded(workspaceId && !reportId ? `workspace ${workspaceId}` : null, () => backend.openWorkspace(workspaceId!))
  const inside = useLoaded(workspaceId && !reportId ? `reports ${workspaceId}` : null, () => loadReports(workspaceId!),
    reports => signIn.on && reports.some(item => WORKING.includes(item.status)))
  const report = useLoaded(reportId ? `report ${reportId}` : null, () => backend.report(reportId!), item => signIn.on && WORKING.includes(item.status))

  // Credits and the list change when a report is finished, and when another page is opened
  const working = inside.value?.filter(item => WORKING.includes(item.status)).length ?? 0
  const status = report.value?.status
  const { reload: reloadAccount } = account
  const { reload: reloadWorkspaces } = workspaces
  useEffect(() => { reloadAccount(); reloadWorkspaces() }, [path, working, status, reloadAccount, reloadWorkspaces])

  // Back in this tab: something may have changed meanwhile in another one, or on the phone
  const fresh = useRef(() => {})
  fresh.current = () => { reloadAccount(); reloadWorkspaces(); if (workspaceId && !reportId) { opened.reload(); inside.reload() } if (reportId) report.reload() }
  useEffect(() => {
    let last = Date.now()
    const back = () => { if (document.visibilityState === 'visible' && Date.now() - last > 3_000) { last = Date.now(); fresh.current() } }
    document.addEventListener('visibilitychange', back); window.addEventListener('focus', back)
    return () => { document.removeEventListener('visibilitychange', back); window.removeEventListener('focus', back) }
  }, [])

  useEffect(() => { window.addEventListener('credits-changed', reloadAccount); return () => window.removeEventListener('credits-changed', reloadAccount) }, [reloadAccount])

  // The workspaces used last are fetched before they are clicked; the others when the mouse is over them
  const list = workspaces.value
  useEffect(() => list && [...list].sort((a, b) => b.lastOpenedAt.localeCompare(a.lastOpenedAt)).slice(0, 8).forEach(item => aheadOf(item.id)), [list])
  useEffect(() => preload('payments', () => backend.payments()), [])

  async function createWorkspace(name: string) {
    setCreating(true); setCreateError('')
    try {
      const made = await backend.createWorkspace(name)
      reloadWorkspaces(); closeDialog(); navigate(`/workspaces/${made.id}`)
    } catch (e) { setCreateError(problemOf(e).message) } finally { setCreating(false) }
  }

  // These pages have their name at the top left, and only the number of credits at the top right
  const named = workspaceId !== undefined || path === '/billing' || path === '/settings' || path === '/support'
  const failed = opened.error ?? inside.error
  const known = failed ? undefined : workspaces.value?.find(item => item.id === workspaceId) ?? opened.value
  const AdditionalPage = path === '/billing' || path === '/settings' || path === '/support' ? featureModules[`./features${path}/page.tsx`]?.default : undefined
  const credits = account.value?.credits.available
  const missing = <ErrorPage title="Page not found" text="This address does not exist." actions={[{ label: 'New analysis', go: () => navigate('/') }]}/>
  const person = account.value ? account.value.name || account.value.email : ''
  const initials = person.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map(word => word[0].toUpperCase()).join('')
  if (path === '/sign-in' && !signIn.on) return <SignInPage onContinue={() => navigate('/')}/>
  // The logo opens the front page. In a new tab while files are chosen: that page starts without files, and would drop them here
  const home = { href: '/welcome', title: 'Home page', ...upload.files.length > 0 && { target: '_blank', rel: 'noopener' } }
  const menu = [
    { path: '/', label: 'New analysis', icon: 'document' as const },
    { path: '/workspaces', label: 'Workspaces', icon: 'grid' as const },
    { path: '/billing', label: 'Billing', icon: 'card' as const },
  ]
  return <div className={`app-shell ${named ? 'named-page' : ''}`}>
    <Chalk/>
    <aside className="sidebar"><a className="brand" {...home}><img className="brand-mark" src="/mark.svg" width="34" height="34" alt=""/><span>StatementSense</span></a><nav aria-label="Main navigation">{menu.map(item => <button key={item.path} className={`nav-item ${path === item.path || item.path === '/workspaces' && path.startsWith('/workspaces') ? 'active' : ''}`} onClick={() => navigate(item.path)}><Icon name={item.icon} size={19}/><span>{item.label}</span></button>)}</nav><button className={`nav-item settings ${path === '/support' ? 'active' : ''}`} onClick={() => navigate('/support')}><Icon name="help" size={19}/><span>Support</span></button><button className={`nav-item ${path === '/settings' ? 'active' : ''}`} onClick={() => navigate('/settings')}><Icon name="settings" size={19}/><span>Settings</span></button>{person && <div className="sidebar-account" title={person}><span className="sidebar-avatar">{initials}</span><span className="sidebar-person">{person}</span></div>}</aside>
    <main className="main"><header className="topbar"><a className="mobile-brand" {...home}><img src="/mark.svg" width="24" height="24" alt=""/>StatementSense</a><span className="credit">{credits === undefined ? '' : `${credits} ${credits === 1 ? 'credit' : 'credits'}`} <span className="dot">·</span> <button onClick={() => navigate('/billing')}>Buy credits</button></span></header>
      <Guard place={visit} home={path === '/' ? undefined : () => navigate('/')}>{path === '/' || path === '/new-analysis' || path === '/sign-in' ? <UploadPage upload={upload} workspaces={workspaces.value ?? []} first={workspaces.value?.length === 0} credits={credits} onCreate={openDialog} onBuy={() => buy('starter')}/>
        : reportId ? report.value ? <ReportPage key={reportId} report={report.value} onChanged={report.reload} onAgain={() => navigate('/')} onBack={() => navigate(`/workspaces/${workspaceId}`)} onList={() => navigate('/workspaces')}/> : <Waiting problem={report.error} again={report.reload} what="report" back={() => navigate('/workspaces')}/>
        : path === '/workspaces' && !workspaces.value ? <Waiting problem={workspaces.error} again={workspaces.reload} what="workspaces"/>
        : workspaceId && !known ? <Waiting problem={failed} again={() => { opened.reload(); inside.reload() }} what="workspace" back={() => navigate('/workspaces')}/>
        : path === '/workspaces' || workspaceId ? <WorkspacesPage workspaces={workspaces.value ?? []} workspace={workspaceId ? known : null} reports={inside.value} onCreate={openDialog} onAhead={aheadOf} onOpen={id => navigate(id ? `/workspaces/${id}` : '/workspaces')} onRename={async (id, name) => { await backend.renameWorkspace(id, name); reloadWorkspaces() }} onDelete={async id => { await backend.deleteWorkspace(id); if (upload.workspaceId === id) upload.saveIn(''); reloadWorkspaces(); reloadAccount() }} onDeleteReport={async id => {
          // Already gone, for example in another tab: that is what was asked
          await backend.deleteReport(id).catch(e => { if (problemOf(e).code !== 'NOT_FOUND') throw e })
          forget(`report ${id}`); forget(`page ${id}`)
          if (workspaceId && inside.value) remember(`reports ${workspaceId}`, inside.value.filter(item => item.id !== id))
          inside.reload(); reloadWorkspaces(); reloadAccount()
        }} onAdd={id => { navigate('/'); upload.saveIn(id) }} onReport={(id, target) => navigate(`/workspaces/${id}/reports/${target}`)}/>
        : AdditionalPage ? <AdditionalPage/>
        : path === '/stats' || path === '/stats/bot' ? <Suspense fallback={<p className="loading-note" role="status">Loading…</p>}><Stats bot={path === '/stats/bot'} go={navigate} missing={missing}/></Suspense>
        : missing}</Guard>
    </main>
    {dialog && <div className="dialog-backdrop" onClick={closeDialog}><div className="dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title" onClick={event => event.stopPropagation()}><button className="dialog-close icon-button" aria-label="Close" onClick={closeDialog}><Icon name="close"/></button><h2 id="dialog-title">New workspace</h2><form onSubmit={event => { event.preventDefault(); const name = String(new FormData(event.currentTarget).get('name') || '').trim(); if (name && !creating) void createWorkspace(name) }}><label htmlFor="workspace-name">Workspace name</label><input id="workspace-name" name="name" maxLength={60} required placeholder="Personal finances" autoFocus/>{createError && <p className="error" role="alert">{createError}</p>}<div className="dialog-actions"><button type="button" className="outline-button" onClick={closeDialog}>Cancel</button><button type="submit" className="green-button" disabled={creating}>Create workspace</button></div></form></div></div>}
  </div>
}

/** Gives a straight line the dusty look of chalk. Used by the workspace boxes. */
function Chalk() {
  return <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true"><filter id="chalk" x="-4%" y="-12%" width="108%" height="124%">
    <feTurbulence type="fractalNoise" baseFrequency=".05" numOctaves="3" seed="9"/>
    <feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.1 1.4" result="grain"/>
    <feComposite in="SourceGraphic" in2="grain" operator="in"/>
  </filter></svg>
}

function Waiting({ problem, again, what, back }: { problem?: Problem, again: () => void, what: 'report' | 'workspace' | 'workspaces', back?: () => void }) {
  if (!problem) return <p className="loading-note" role="status">Loading your {what}…</p>
  return <LoadError problem={problem} again={again} what={what === 'workspaces' ? undefined : what} back={back}/>
}
