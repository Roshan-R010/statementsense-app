import { useEffect, useState } from 'react'
import { account, reports } from '../../contracts/v2/samples'
import type { Report, Workspace } from '../../contracts/v2/types'
import { Icon } from './components/Icon'
import SignInPage from './features/sign-in/page'
import UploadPage from './features/upload/page'
import WorkspacesPage from './features/workspaces/page'
import ReportPage from './features/report/page'
import './workspace-index.css'
import './report-reference.css'

type FeaturePage = React.ComponentType
const featureModules = import.meta.glob<{ default: FeaturePage }>('./features/*/page.tsx', { eager: true })
const normalisePath = (value: string) => value.replace(/\/+$/, '') || '/'
const sampleWorkspaceNames = [
  'Personal finances', 'ABC Traders', 'Visa agency',
  'Family account', 'Business account', 'Freelance income',
  'May–December 2026', 'Priya accounts', 'Rental payments',
]
const sampleOpenedDays = [0, 1, 2, 3, 3, 4, 5, 7, 7]
const sampleWorkspaces: Workspace[] = sampleWorkspaceNames.map((name, index) => {
  const openedAt = new Date(Date.now() - sampleOpenedDays[index] * 86_400_000).toISOString()
  return {
    id: index < 3 ? `wsp_${index + 1}` : `sample_workspace_${index + 1}`,
    name,
    reportCount: index === 0 ? 11 : index === 1 ? 1 : 0,
    processing: name === 'Business account',
    needsPassword: false,
    createdAt: openedAt,
    lastOpenedAt: openedAt,
  }
})

export function App() {
  const [path, setPath] = useState(normalisePath(window.location.pathname))
  const [workspaceList, setWorkspaceList] = useState<Workspace[]>(sampleWorkspaces)
  const [localReports, setLocalReports] = useState<Report[]>([])
  const [dialog, setDialog] = useState(normalisePath(window.location.pathname) === '/workspaces' && new URLSearchParams(window.location.search).get('new') === '1')
  useEffect(() => { const onPop = () => setPath(normalisePath(window.location.pathname)); window.addEventListener('popstate', onPop); return () => window.removeEventListener('popstate', onPop) }, [])
  useEffect(() => {
    if (!dialog) return
    const onEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') closeDialog() }
    window.addEventListener('keydown', onEscape)
    return () => window.removeEventListener('keydown', onEscape)
  }, [dialog])

  function closeDialog() {
    setDialog(false)
    if (new URLSearchParams(window.location.search).get('new') === '1') window.history.replaceState({}, '', window.location.pathname)
  }

  function navigate(next: string) { const target = normalisePath(next); window.history.pushState({}, '', target); setPath(target); window.scrollTo(0, 0) }
  const allWorkspaces = workspaceList
  const sampleReports: Report[] = [
    ...Object.values(reports).map(report => ({ ...report, workspaceName: report.status === 'ready_suspicious' ? 'Business loans' : 'Personal finances' })),
    { ...reports.ready, id: 'rpt_workspace_1', workspaceId: 'wsp_2', workspaceName: 'ABC Traders' },
  ]
  function createWorkspace(name: string) {
    const now = new Date().toISOString()
    const workspace: Workspace = { id: `sample_${Date.now()}`, name: name.trim(), reportCount: 0, processing: false, needsPassword: false, createdAt: now, lastOpenedAt: now }
    setWorkspaceList(previous => [...previous, workspace]); closeDialog(); navigate(`/workspaces/${workspace.id}`)
    return workspace.id
  }
  function generate(files: File[], selectedId: string | null) {
    let id = selectedId
    let newName = ''
    if (!id) {
      const used = new Set(allWorkspaces.map(item => item.name.toLowerCase()))
      let number = 1
      while (used.has(`workspace ${number}`)) number++
      newName = `Workspace ${number}`
      id = createWorkspace(newName)
    }
    const now = new Date().toISOString()
    const workspaceName = allWorkspaces.find(item => item.id === id)?.name || newName
    const report: Report = { ...reports.reading, id: `sample_report_${Date.now()}`, workspaceId: id, workspaceName, files: files.map((file, index) => ({ id: `sample_file_${index}`, fileName: file.name, state: 'waiting' })), uploadedAt: now }
    setLocalReports(previous => [report, ...previous]); setWorkspaceList(previous => previous.map(item => item.id === id ? { ...item, reportCount: item.reportCount + 1, processing: true } : item)); navigate(`/workspaces/${id}`)
  }
  const segments = path.split('/').filter(Boolean)
  const workspaceId = segments[0] === 'workspaces' ? segments[1] : undefined
  const workspace = allWorkspaces.find(item => item.id === workspaceId)
  const reportId = segments[0] === 'workspaces' && segments[2] === 'reports' ? segments[3] : undefined
  const reportReferenceOpen = reportId === 'rpt_suspicious'
  const designShell = path === '/workspaces' || reportReferenceOpen
  const selectedReport = [...localReports, ...sampleReports].find(item => item.id === reportId)
  const featureName = segments[0] || ''
  const AdditionalPage = featureModules[`./features/${featureName}/page.tsx`]?.default
  const menu = [
    { path: '/', label: 'New analysis', icon: 'document' as const },
    { path: '/workspaces', label: 'Workspaces', icon: 'grid' as const },
    { path: '/billing', label: 'Billing', icon: 'card' as const },
  ]
  return <div className={`app-shell ${designShell ? 'workspace-list-open' : ''} ${reportReferenceOpen ? 'report-reference-open' : ''}`}>
    <aside className="sidebar"><div className="brand"><span className="brand-mark"><Icon name={designShell ? 'chart' : 'grid'} size={15}/></span><span>StatementSense</span></div><nav aria-label="Main navigation">{menu.map(item => <button key={item.path} className={`nav-item ${path === item.path || item.path === '/workspaces' && path.startsWith('/workspaces') ? 'active' : ''}`} onClick={() => navigate(item.path)}><Icon name={item.icon} size={15}/><span>{item.label}</span></button>)}</nav><button className={`nav-item settings ${path === '/settings' ? 'active' : ''}`} onClick={() => navigate('/settings')}><Icon name="settings" size={15}/><span>Settings</span></button>{designShell && <div className="sidebar-account"><span className="sidebar-avatar">AK</span><span>Arjun</span></div>}</aside>
    <main className="main"><header className="topbar"><span className="mobile-brand">StatementSense</span><span className="credit">{account.credits.available} credits <span className="dot">·</span> <button onClick={() => navigate('/billing')}>Buy credits</button></span></header>
      {path === '/' || path === '/new-analysis' ? <UploadPage workspaces={allWorkspaces} onGenerate={generate} onCreate={() => setDialog(true)}/>
        : path === '/sign-in' ? <SignInPage onContinue={() => navigate('/')}/>
        : reportId ? <ReportPage key={reportId} report={selectedReport} onBack={() => navigate(`/workspaces/${workspaceId}`)}/>
        : path === '/workspaces' || workspaceId ? <WorkspacesPage workspaces={allWorkspaces} workspace={workspaceId ? workspace : null} reports={[...localReports, ...sampleReports]} onCreate={() => setDialog(true)} onOpen={id => navigate(id ? `/workspaces/${id}` : '/workspaces')} onRename={(id, name) => setWorkspaceList(previous => previous.map(item => item.id === id ? { ...item, name } : item))} onDelete={id => { setWorkspaceList(previous => previous.filter(item => item.id !== id)); navigate('/workspaces') }} onAdd={() => navigate('/')} onReport={(id, reportId) => navigate(`/workspaces/${id}/reports/${reportId}`)}/>
        : AdditionalPage ? <AdditionalPage/>
        : <section className="placeholder-screen"><div className="eyebrow">STATEMENTSENSE</div><h1>{featureName[0]?.toUpperCase() + featureName.slice(1)}</h1><p>Coming soon</p><button className="outline-button" onClick={() => navigate('/')}>Back to new analysis</button></section>}
    </main>
    {dialog && <div className="dialog-backdrop" onClick={closeDialog}><div className="dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title" onClick={event => event.stopPropagation()}><button className="dialog-close icon-button" aria-label="Close" onClick={closeDialog}><Icon name="close"/></button><h2 id="dialog-title">New workspace</h2><form onSubmit={event => { event.preventDefault(); const name = String(new FormData(event.currentTarget).get('name') || '').trim(); if (name) createWorkspace(name) }}><label htmlFor="workspace-name">Workspace name</label><input id="workspace-name" name="name" maxLength={60} required placeholder="Personal finances" autoFocus/><div className="dialog-actions"><button type="button" className="outline-button" onClick={closeDialog}>Cancel</button><button type="submit" className="primary-button">Create workspace</button></div></form></div></div>}
  </div>
}
