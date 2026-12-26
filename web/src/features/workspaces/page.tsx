import { useRef } from 'react'
import { LIMITS } from '../../../../contracts/types'
import { Icon } from '../../components/Icon'

export default function WorkspacesPage({ file, name, onChoose, onRemove, onCreate }: { file: File | null, name: string, onChoose: (file: File) => void, onRemove: () => void, onCreate: () => void }) {
  const input = useRef<HTMLInputElement>(null)
  return <section className="workspace-screen" aria-labelledby="workspace-title">
    <div className="workspace-heading"><div><div className="eyebrow">WORKSPACE</div><h1 id="workspace-title">{name}</h1><p>Keep your statements and reports together in one place.</p></div><button className="outline-button" onClick={onCreate}>+ New workspace</button></div>
    <div className="workspace-grid"><div className="panel statement-panel"><div className="panel-heading"><h2>Statements</h2><span className="count">{file ? '1 file' : '0 files'}</span></div>
      {file ? <div className="file-row"><span className="file-icon"><Icon name="file" size={22}/></span><div className="file-info"><strong>{file.name}</strong><span>{Math.max(1, Math.round(file.size / 1024))} KB · selected file</span></div><span className="status">Ready to upload</span><button className="icon-button" onClick={onRemove} aria-label="Remove file"><Icon name="close" size={16}/></button></div> : <div className="empty-state"><Icon name="document" size={25}/><strong>No statements yet</strong><span>Choose a statement to begin your first analysis.</span></div>}
      <div className="panel-footer"><button className="primary-button" onClick={() => input.current?.click()}><Icon name="upload" size={16}/>Choose another file</button><input ref={input} type="file" hidden accept={LIMITS.fileTypes.join(',')} onChange={event => { const file = event.target.files?.[0]; if (file) onChoose(file) }}/></div>
    </div><div className="panel next-panel"><div className="panel-heading"><h2>Your report</h2></div><div className="report-empty"><div className="report-symbol"><Icon name="grid" size={25}/></div><strong>Insights are on their way</strong><p>Your report will appear here once statement analysis is connected.</p></div></div></div>
    <p className="privacy-note">Once connected, uploaded statements will be removed after {LIMITS.statementFileHours} hours and reports after {LIMITS.reportDays} days.</p>
  </section>
}
