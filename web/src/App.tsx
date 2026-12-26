import { useEffect, useState } from 'react'
import { account, workspaces } from '../../contracts/samples'
import type { Workspace } from '../../contracts/types'
import { Icon } from './components/Icon'
import SignInPage from './features/sign-in/page'
import UploadPage from './features/upload/page'
import WorkspacesPage from './features/workspaces/page'
import StatementsPage from './features/statements/page'
import ReportPage from './features/report/page'

type FeaturePage = React.ComponentType
const featureModules = import.meta.glob<{ default: FeaturePage }>('./features/*/page.tsx', { eager: true })

export function App() {
  const [path, setPath] = useState(window.location.pathname)
  const [files, setFiles] = useState<File[]>([])
  const [fileWorkspaceId, setFileWorkspaceId] = useState(account.defaultWorkspaceId)
  const [created, setCreated] = useState<Workspace[]>([])
  const [dialog, setDialog] = useState(false)
  useEffect(() => { const onPop = () => setPath(window.location.pathname); window.addEventListener('popstate', onPop); return () => window.removeEventListener('popstate', onPop) }, [])

  function navigate(next: string) { window.history.pushState({}, '', next); setPath(next); window.scrollTo(0, 0) }
  function choose(selected: File[], id: string) { setFiles(selected); setFileWorkspaceId(id); navigate(`/workspaces/${id}`) }
  // Sample mode: nothing is sent. With the real API this becomes POST /api/reports, and the backend names the workspace.
  function generate(selected: File[], id: string | null) {
    if (id) { choose(selected, id); return }
    const used = new Set(allWorkspaces.map(item => item.name.toLowerCase()))
    let number = 1
    while (used.has(`workspace ${number}`)) number++
    choose(selected, createWorkspace(`Workspace ${number}`))
  }
  function createWorkspace(name: string) {
    const now = new Date().toISOString()
    const workspace: Workspace = { id: `sample_${Date.now()}`, name: name.trim(), statementCount: 0, reportCount: 0, createdAt: now, lastActivityAt: now }
    setCreated(previous => [...previous, workspace]); setDialog(false); navigate(`/workspaces/${workspace.id}`)
    return workspace.id
  }
  const allWorkspaces = [...workspaces, ...created]
  const workspaceId = path.split('/')[2] || account.defaultWorkspaceId
  const workspace = allWorkspaces.find(item => item.id === workspaceId)
  const isWorkspace = path.startsWith('/workspaces')
  const isStatements = isWorkspace && path.endsWith('/statements')
  const featureName = path === '/reports' ? 'report-list' : path.slice(1).split('/')[0]
  const AdditionalPage = featureModules[`./features/${featureName}/page.tsx`]?.default
  const menu = [
    { path: '/', label: 'New analysis', icon: 'document' as const },
    { path: '/workspaces', label: 'Workspaces', icon: 'grid' as const },
    { path: '/reports', label: 'Reports', icon: 'chart' as const },
    { path: '/billing', label: 'Billing', icon: 'card' as const },
  ]
  return <div className="app-shell">
    <aside className="sidebar"><div className="brand"><span className="brand-mark"><Icon name="grid" size={15}/></span><span>StatementSense</span></div><nav aria-label="Main navigation">{menu.map(item => <button key={item.path} className={`nav-item ${path === item.path || item.path === '/workspaces' && isWorkspace ? 'active' : ''}`} onClick={() => navigate(item.path)}><Icon name={item.icon} size={15}/><span>{item.label}</span></button>)}</nav><button className={`nav-item settings ${path === '/settings' ? 'active' : ''}`} onClick={() => navigate('/settings')}><Icon name="settings" size={15}/><span>Settings</span></button></aside>
    <main className="main"><header className="topbar"><span className="mobile-brand">StatementSense</span><span className="credit">{account.credits.available} credit <span className="dot">·</span> <button onClick={() => navigate('/billing')}>Buy credits</button></span></header>
      {path === '/' || path === '/new-analysis' ? <UploadPage workspaces={allWorkspaces} onGenerate={generate} onCreate={() => setDialog(true)}/>
        : path === '/sign-in' ? <SignInPage onContinue={() => navigate('/')}/>
        : isStatements && workspace ? <StatementsPage workspace={workspace} selectedFiles={fileWorkspaceId === workspace.id ? files : []} onBack={() => navigate(`/workspaces/${workspace.id}`)} onReport={() => navigate('/reports/rpt_ready')}/>
        : isWorkspace ? <WorkspacesPage workspaces={allWorkspaces} workspace={path === '/workspaces' ? null : workspace} files={fileWorkspaceId === workspace?.id ? files : []} onChoose={selected => { if (workspace) choose([selected], workspace.id) }} onRemove={index => setFiles(files.filter((_, i) => i !== index))} onCreate={() => setDialog(true)} onOpen={id => navigate(`/workspaces/${id}`)} onStatements={id => navigate(`/workspaces/${id}/statements`)} onReport={() => navigate('/reports/rpt_ready')}/>
        : path.startsWith('/reports/') ? <ReportPage reportId={path.split('/')[2]} onBack={() => navigate(`/workspaces/${account.defaultWorkspaceId}/statements`)}/>
        : AdditionalPage ? <AdditionalPage/>
        : <section className="placeholder-screen"><div className="eyebrow">STATEMENTSENSE</div><h1>{featureName[0]?.toUpperCase() + featureName.slice(1)}</h1><p>Coming soon</p><button className="outline-button" onClick={() => navigate('/')}>Back to new analysis</button></section>}
    </main>
    {dialog && <div className="dialog-backdrop" onClick={() => setDialog(false)}><div className="dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title" onClick={event => event.stopPropagation()}><button className="dialog-close icon-button" aria-label="Close" onClick={() => setDialog(false)}><Icon name="close"/></button><div className="eyebrow">STAY ORGANISED</div><h2 id="dialog-title">Create a workspace</h2><p>Group statements and reports for one customer or purpose.</p><form onSubmit={event => { event.preventDefault(); const name = String(new FormData(event.currentTarget).get('name') || '').trim(); if (name) createWorkspace(name) }}><label htmlFor="workspace-name">Workspace name</label><input id="workspace-name" name="name" maxLength={60} required placeholder="e.g. Personal finances" autoFocus/><div className="dialog-actions"><button type="button" className="outline-button" onClick={() => setDialog(false)}>Cancel</button><button type="submit" className="primary-button">Create workspace</button></div></form></div></div>}
  </div>
}
