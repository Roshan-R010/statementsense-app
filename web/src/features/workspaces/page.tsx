import { useRef, useState } from 'react'
import { errors, reports, statements } from '../../../../contracts/samples'
import { LIMITS, type Workspace } from '../../../../contracts/types'
import { Icon } from '../../components/Icon'

type Props = { workspaces: Workspace[], workspace: Workspace | null | undefined, file: File | null, onChoose: (file: File) => void, onRemove: () => void, onCreate: () => void, onOpen: (id: string) => void, onStatements: (id: string) => void, onReport: () => void }
export default function WorkspacesPage({ workspaces, workspace, file, onChoose, onRemove, onCreate, onOpen, onStatements, onReport }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const [error, setError] = useState('')
  const [previewState, setPreviewState] = useState<'normal' | 'loading' | 'error' | 'empty'>('normal')
  function accept(selected?: File) {
    if (!selected) return
    const extension = `.${selected.name.split('.').pop()?.toLowerCase()}`
    if (!(LIMITS.fileTypes as readonly string[]).includes(extension)) { setError(errors.FILE_TYPE_NOT_SUPPORTED.message); return }
    if (selected.size > LIMITS.maxFileBytes) { setError(errors.FILE_TOO_LARGE.message); return }
    setError(''); onChoose(selected)
  }
  if (workspace === undefined) return <section className="content-screen"><h1>Workspace unavailable</h1><p>We could not find that workspace.</p><button className="outline-button" onClick={() => onOpen(workspaces[0].id)}>Open my statements</button></section>
  if (workspace === null) return <section className="content-screen"><div className="page-heading"><div><div className="eyebrow">YOUR WORKSPACES</div><h1>Workspaces</h1><p>Keep each customer's statements and reports together.</p></div><button className="primary-button" onClick={onCreate}>+ New workspace</button></div><div className="toolbar"><label htmlFor="workspace-state">Sample state</label><select id="workspace-state" value={previewState} onChange={event => setPreviewState(event.target.value as typeof previewState)}><option value="normal">Normal</option><option value="loading">Loading</option><option value="error">Error</option><option value="empty">Empty</option></select></div>{previewState === 'loading' ? <div className="state-panel" role="status">Loading workspaces…</div> : previewState === 'error' ? <div className="state-panel" role="alert">We could not load your workspaces. Try again when the service is available.</div> : previewState === 'empty' ? <div className="state-panel"><strong>No workspaces yet</strong><p>Create one to keep your statements and reports together.</p><button className="outline-button" onClick={onCreate}>Create workspace</button></div> : <div className="workspace-cards">{workspaces.map(item => <button className="workspace-card" key={item.id} onClick={() => onOpen(item.id)}><span className="workspace-card-icon"><Icon name="grid" size={21}/></span><strong>{item.name}</strong><span>{item.statementCount} statements · {item.reportCount} reports</span><small>Open workspace →</small></button>)}</div>}</section>
  return <section className="workspace-screen" aria-labelledby="workspace-title">
    <div className="workspace-heading"><div><div className="eyebrow">WORKSPACE</div><h1 id="workspace-title">{workspace.name}</h1><p>Keep your statements and reports together in one place.</p></div><button className="outline-button" onClick={onCreate}>+ New workspace</button></div>
    <div className="workspace-grid"><div className="panel statement-panel"><div className="panel-heading"><h2>Statements</h2><span className="count">{file ? '1 selected file' : `${workspace.statementCount} sample statements`}</span></div>
      {file ? <div className="file-row"><span className="file-icon"><Icon name="file" size={22}/></span><div className="file-info"><strong>{file.name}</strong><span>{Math.max(1, Math.round(file.size / 1024))} KB · selected locally</span></div><span className="status">Preview only</span><button className="icon-button" onClick={onRemove} aria-label="Remove file"><Icon name="close" size={16}/></button></div> : <div className="empty-state"><Icon name="document" size={25}/><strong>{workspace.statementCount ? statements.ready.fileName : 'No statements yet'}</strong><span>{workspace.statementCount ? 'Explore sample statement statuses and report selection.' : 'Choose a statement to begin your first analysis.'}</span></div>}
      <div className="panel-footer panel-actions"><button className="primary-button" onClick={() => input.current?.click()}><Icon name="upload" size={16}/>Choose file</button><button className="outline-button" onClick={() => onStatements(workspace.id)}>View statements</button><input ref={input} type="file" hidden accept={LIMITS.fileTypes.join(',')} onChange={event => accept(event.target.files?.[0])}/></div>{error && <p className="error" role="alert">{error}</p>}
    </div><div className="panel next-panel"><div className="panel-heading"><h2>Your report</h2></div><div className="report-empty"><div className="report-symbol"><Icon name="grid" size={25}/></div><strong>{workspace.reportCount ? reports.ready.title : 'Insights are on their way'}</strong><p>{workspace.reportCount ? reports.ready.summary : 'Your report will appear here after analysis.'}</p>{workspace.reportCount > 0 && <button className="outline-button" onClick={onReport}>View sample report</button>}</div></div></div>
    <p className="privacy-note">Once connected, uploaded statements will be removed after {LIMITS.statementFileHours} hours and reports after {LIMITS.reportDays} days.</p>
  </section>
}
