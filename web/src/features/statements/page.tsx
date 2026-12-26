import { useState } from 'react'
import { account, accountWithoutCredits, errors, statements, statementAfterWrongPassword } from '../../../../contracts/samples'
import { LIMITS, REPORTABLE, type Statement, type StatementStatus, type Workspace } from '../../../../contracts/types'
import { Icon } from '../../components/Icon'

const labels: Record<StatementStatus, string> = {
  uploading: 'Uploading', queued: 'Queued', reading: 'Reading your statement', learning_format: 'Learning this layout', needs_password: 'Needs password', ready: 'Ready', ready_check: 'Ready, please check', ready_suspicious: 'SUSPICIOUS', failed: 'Could not read', file_removed: 'File removed',
}
const details: Record<StatementStatus, string> = {
  uploading: 'Upload progress will appear here.', queued: 'Waiting to be read. You can leave this page.', reading: 'Reading your statement. You can leave this page.', learning_format: 'A new layout can take about five minutes.', needs_password: 'Enter the password for this file to continue.', ready: 'Ready to include in a report.', ready_check: 'Some entries need a manual check.', ready_suspicious: 'The statement’s own numbers do not add up.', failed: 'This format could not be read.', file_removed: 'Upload this file again to use it in another report.',
}

export default function StatementsPage({ workspace, selectedFile, onBack, onReport }: { workspace: Workspace, selectedFile: File | null, onBack: () => void, onReport: () => void }) {
  const [selected, setSelected] = useState<string[]>([])
  const [filter, setFilter] = useState<StatementStatus | 'all'>('all')
  const [zeroCredits, setZeroCredits] = useState(false)
  const [wrongPassword, setWrongPassword] = useState(false)
  const [showCreditError, setShowCreditError] = useState(false)
  const available = zeroCredits ? accountWithoutCredits.credits.available : account.credits.available
  const sampleRows = workspace.id === account.defaultWorkspaceId ? Object.values(statements) : []
  const rows = filter === 'all' ? sampleRows : sampleRows.filter(item => item.status === filter)
  function toggle(id: string) { setSelected(previous => previous.includes(id) ? previous.filter(item => item !== id) : previous.length < LIMITS.statementsPerReport ? [...previous, id] : previous) }
  function makeReport() { if (available < 1) { setShowCreditError(true); return } onReport() }
  function card(item: Statement) {
    const canReport = REPORTABLE.includes(item.status)
    const visible = wrongPassword && item.status === 'needs_password' ? statementAfterWrongPassword : item
    return <article className="statement-row" key={item.id}><div className="statement-check">{canReport ? <input type="checkbox" checked={selected.includes(item.id)} onChange={() => toggle(item.id)} aria-label={`Select ${item.fileName}`}/> : <Icon name="file" size={20}/>}</div><div className="statement-main"><div className="statement-title"><strong>{item.fileName}</strong><span className={`status-pill status-${item.status}`}>{labels[item.status]}</span></div><p>{visible.message || visible.error?.message || details[item.status]}</p>{canReport && <small>{item.bank} · {item.periodFrom} to {item.periodTo} · {item.entryCount} entries</small>}{item.status === 'needs_password' && <form className="password-form" onSubmit={event => { event.preventDefault(); setWrongPassword(true) }}><input type="password" aria-label="Statement password" placeholder="Statement password" required/><button className="outline-button" type="submit">Continue</button><small>Sample mode only. Do not enter a real password.</small>{wrongPassword && <span className="error" role="alert">{errors.WRONG_PASSWORD.message}</span>}</form>}{item.status === 'failed' && <small>{item.error?.message}</small>}{item.status === 'file_removed' && <small>Original file removal time · {new Date(item.fileRemovedAt).toLocaleString()}</small>}</div></article>
  }
  return <section className="content-screen" aria-labelledby="statements-title"><button className="text-link back-link" onClick={onBack}>← {workspace.name}</button><div className="page-heading"><div><div className="eyebrow">WORKSPACE STATEMENTS</div><h1 id="statements-title">Statements</h1><p>Follow each file and choose up to {LIMITS.statementsPerReport} ready statements for a report.</p></div><span className="sample-badge">Sample data</span></div>
    {selectedFile && workspace.id === account.defaultWorkspaceId && <div className="selected-file-notice"><Icon name="file" size={20}/><div><strong>{selectedFile.name}</strong><span>Selected in this browser. No file has been uploaded.</span></div></div>}
    <div className="toolbar"><label htmlFor="status-filter">Show</label><select id="status-filter" value={filter} onChange={event => setFilter(event.target.value as StatementStatus | 'all')}><option value="all">All sample states</option>{Object.keys(statements).map(status => <option key={status} value={status}>{labels[status as StatementStatus]}</option>)}</select><label className="toggle-label"><input type="checkbox" checked={zeroCredits} onChange={event => { setZeroCredits(event.target.checked); setShowCreditError(false) }}/>Preview zero credits</label></div>
    <div className="statement-list">{rows.length ? rows.map(card) : <div className="empty-list">No statements in this workspace yet.</div>}</div>
    <div className="report-action"><div><strong>{selected.length} of {LIMITS.statementsPerReport} selected</strong><span>Making a report uses 1 credit when it is ready.</span></div><button className="primary-button" disabled={selected.length === 0} onClick={makeReport}>Make sample report · uses 1 credit</button></div>
    {showCreditError && <div className="error-panel" role="alert"><strong>Not enough credits</strong><p>{errors.INSUFFICIENT_CREDITS.message} Your selection is kept.</p></div>}
    <p className="privacy-note">Uploaded files are removed after {LIMITS.statementFileHours} hours. Reports are kept for {LIMITS.reportDays} days.</p>
  </section>
}
