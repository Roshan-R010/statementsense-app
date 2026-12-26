import { useState } from 'react'
import { account, workspaces } from '../../contracts/samples'
import { Icon } from './components/Icon'
import UploadPage from './features/upload/page'
import WorkspacesPage from './features/workspaces/page'

type FeaturePage = React.ComponentType
const featureModules = import.meta.glob<{ default: FeaturePage }>('./features/*/page.tsx', { eager: true })

function pathPage() {
  const path = window.location.pathname
  if (path === '/' || path === '/new-analysis') return 'upload'
  if (path.startsWith('/workspaces')) return 'workspaces'
  if (path.startsWith('/reports/')) return 'report'
  return path.slice(1).split('/')[0] || 'upload'
}

export function App() {
  const [page, setPage] = useState(pathPage)
  const [file, setFile] = useState<File | null>(null)
  const [workspaceName, setWorkspaceName] = useState(workspaces.find(w => w.id === account.defaultWorkspaceId)?.name || 'My statements')
  const [dialog, setDialog] = useState(false)

  const navigate = (next: string) => {
    const url = next === 'upload' ? '/' : next === 'workspaces' ? '/workspaces' : `/${next}`
    window.history.pushState({}, '', url)
    setPage(next)
  }
  window.onpopstate = () => setPage(pathPage())
  const choose = (selected: File) => { setFile(selected); navigate('workspaces') }
  const menu = [
    { key: 'upload', label: 'New analysis', icon: 'document' as const },
    { key: 'workspaces', label: 'Workspaces', icon: 'grid' as const },
    { key: 'reports', label: 'Reports', icon: 'chart' as const },
    { key: 'billing', label: 'Billing', icon: 'card' as const },
  ]
  const AdditionalPage = featureModules[`./features/${page === 'reports' ? 'report-list' : page}/page.tsx`]?.default

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><span className="brand-mark"><Icon name="grid" size={15}/></span><span>StatementSense</span></div>
      <nav aria-label="Main navigation">{menu.map(item => <button key={item.key} className={`nav-item ${page === item.key ? 'active' : ''}`} onClick={() => navigate(item.key)}><Icon name={item.icon} size={15}/><span>{item.label}</span></button>)}</nav>
      <button className={`nav-item settings ${page === 'settings' ? 'active' : ''}`} onClick={() => navigate('settings')}><Icon name="settings" size={15}/><span>Settings</span></button>
    </aside>
    <main className="main"><header className="topbar"><span className="mobile-brand">StatementSense</span><span className="credit">{account.credits.available} credit{account.credits.available === 1 ? '' : 's'} <span className="dot">·</span> <button onClick={() => navigate('billing')}>Buy credits</button></span></header>
      {page === 'upload' ? <UploadPage onChoose={choose} onCreate={() => setDialog(true)}/> : page === 'workspaces' ? <WorkspacesPage file={file} name={workspaceName} onChoose={choose} onRemove={() => setFile(null)} onCreate={() => setDialog(true)}/> : AdditionalPage ? <AdditionalPage/> : <section className="placeholder-screen"><div className="eyebrow">STATEMENTSENSE</div><h1>{menu.find(item => item.key === page)?.label || page[0].toUpperCase() + page.slice(1)}</h1><p>Coming soon</p><button className="outline-button" onClick={() => navigate('upload')}>Back to new analysis</button></section>}
    </main>
    {dialog && <div className="dialog-backdrop" onClick={() => setDialog(false)}><div className="dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title" onClick={event => event.stopPropagation()}><button className="dialog-close icon-button" aria-label="Close" onClick={() => setDialog(false)}><Icon name="close"/></button><div className="eyebrow">STAY ORGANISED</div><h2 id="dialog-title">Create a workspace</h2><p>Group statements and reports for one customer or purpose.</p><form onSubmit={event => { event.preventDefault(); const data = new FormData(event.currentTarget); const name = String(data.get('name') || '').trim(); if (name) { setWorkspaceName(name); setDialog(false); navigate('workspaces') } }}><label htmlFor="workspace-name">Workspace name</label><input id="workspace-name" name="name" maxLength={60} required placeholder="e.g. Personal finances" autoFocus/><div className="dialog-actions"><button type="button" className="outline-button" onClick={() => setDialog(false)}>Cancel</button><button type="submit" className="primary-button">Create workspace</button></div></form></div></div>}
  </div>
}
