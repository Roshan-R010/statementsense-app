import { useState } from 'react'
import { reports, statements } from '../../../../contracts/samples'
import { LIMITS, type ReportStatus } from '../../../../contracts/types'
import { Icon } from '../../components/Icon'

const statusText: Record<ReportStatus, string> = { queued: 'Queued', making: 'Making report', ready: 'Ready', failed: 'Failed', removed: 'Removed' }
export default function ReportPage({ reportId, onBack }: { reportId: string, onBack: () => void }) {
  const [status, setStatus] = useState<ReportStatus>(() => Object.values(reports).find(item => item.id === reportId)?.status || 'ready')
  const [checksOk, setChecksOk] = useState(true)
  const report = reports[status]
  if (!Object.values(reports).some(item => item.id === reportId)) return <section className="content-screen"><h1>Report unavailable</h1><p>We could not find that report.</p><button className="outline-button" onClick={onBack}>Back to statements</button></section>
  return <section className="content-screen report-screen"><button className="text-link back-link" onClick={onBack}>← Statements</button><div className="page-heading"><div><div className="eyebrow">SAMPLE REPORT</div><h1>{report.title}</h1><p>Created {new Date(report.createdAt).toLocaleDateString()} · {report.workspaceName}</p></div><span className={`status-pill status-${status}`}>{statusText[status]}</span></div>
    <div className="toolbar"><label htmlFor="report-status">Preview state</label><select id="report-status" value={status} onChange={event => setStatus(event.target.value as ReportStatus)}>{Object.keys(reports).map(value => <option key={value} value={value}>{statusText[value as ReportStatus]}</option>)}</select><label className="toggle-label"><input type="checkbox" checked={!checksOk} onChange={event => setChecksOk(!event.target.checked)}/>Show manual checks</label></div>
    <div className="report-layout"><div className="panel report-primary"><div className="report-symbol"><Icon name="chart" size={28}/></div><h2>{status === 'ready' ? 'Your report is ready' : statusText[status]}</h2><p>{status === 'ready' ? report.summary : status === 'failed' ? report.error?.message : status === 'removed' ? 'This report has passed its removal date.' : 'You can leave this page and come back later.'}</p>{status === 'ready' && <div className="sample-file-note">PDF preview and download will appear when report generation is connected.</div>}{status === 'ready' && !checksOk && <div className="warning-panel"><strong>Pages to check by hand</strong><p>{statements.ready_check.message}</p></div>}</div><div className="panel report-side"><h2>Report details</h2><dl><dt>Workspace</dt><dd>{report.workspaceName}</dd><dt>Source statement</dt><dd>{statements.ready.fileName}</dd><dt>Source bank</dt><dd>{statements.ready.bank}</dd><dt>Removal date</dt><dd>{new Date(report.removedAt).toLocaleDateString()}</dd></dl><p className="privacy-note">Reports are kept for {LIMITS.reportDays} days.</p></div></div>
  </section>
}
