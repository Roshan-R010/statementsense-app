import { useRef, useState } from 'react'
import { HAS_REPORT, WORKING, type Report, type ReportStatus } from '../../../../contracts/v2/types'
import { backend, problemOf, useLoaded } from '../../backend'
import { Icon } from '../../components/Icon'
import Generating from './generating'
import ReportOverviewReference from './reference-overview'

const statusLabels: Record<ReportStatus, string> = { uploading: 'Uploading', queued: 'Queued', reading: 'Reading transactions', learning_format: 'Learning this layout', building_report: 'Building summary', needs_password: 'Needs password', ready: 'Ready', ready_check: 'Ready, please check', ready_suspicious: 'Statement does not add up', failed: 'Failed', removed: 'Removed' }
const said: Partial<Record<ReportStatus, string>> = {
  uploading: 'These files did not all arrive. Choose them again to make the report.',
}

type Props = { report: Report, onChanged: () => void, onAgain: () => void, onBack: () => void, onList: () => void }
export default function ReportPage({ report, onChanged, onAgain, onBack, onList }: Props) {
  const ready = HAS_REPORT.includes(report.status)
  const page = useLoaded(ready ? `page ${report.id}` : null, () => backend.reportPage(report.id))
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const working = WORKING.includes(report.status)
  const watched = useRef(false) // the person saw it being made: the animation stays until the report opens
  if (working) watched.current = true
  if (ready && page.value) return <ReportOverviewReference page={page.value} onBack={onBack}/>
  if (working || (ready && watched.current && !page.error)) return <Generating report={report} onBack={onBack} onList={onList}/>
  if (ready) return <section className="content-screen report-screen"><div className="state-panel" role={page.error ? 'alert' : 'status'}>{page.error ? <><strong>We could not open this report</strong><p>{page.error.message}</p><button className="outline-button" onClick={page.reload}>Try again</button></> : 'Opening your report…'}</div></section>

  async function send(work: () => Promise<unknown>) {
    if (busy) return
    setBusy(true); setProblem('')
    try { await work(); onChanged() } catch (e) { setProblem(problemOf(e).message) } finally { setBusy(false) }
  }
  const { status } = report
  const locked = report.files.find(file => file.state === 'wrong_password') ?? report.files.find(file => file.state === 'needs_password')
  const stopped = report.files.find(file => file.state === 'failed')
  return <section className="content-screen report-screen"><button className="text-link back-link" onClick={onBack}>← {report.workspaceName}</button><div className="page-heading"><div><div className="eyebrow">REPORT</div><h1>{report.bank || report.files.map(file => file.fileName).join(', ')}</h1><p>{report.workspaceName} · {report.files.length} statement{report.files.length === 1 ? '' : 's'}</p></div><span className={`status-pill status-${status}`} role="status">{statusLabels[status]}</span></div>
    {status === 'removed' ? <div className="state-panel"><strong>Report removed</strong><p>The PDF and all its numbers were removed after 30 days. File names, bank, dates and entry count remain.</p><p>{report.files.map(file => file.fileName).join(', ')} · {report.bank} · {report.periodFrom} to {report.periodTo} · {report.entryCount} entries</p></div>
      : <div className="panel report-primary"><div className="report-symbol"><Icon name="chart" size={28}/></div><h2>{statusLabels[status]}</h2>
        {status !== 'needs_password' && <p>{said[status] || report.error?.message || report.message}</p>}
        {status === 'needs_password' && locked && <form className="password-form" key={locked.id + locked.state} onSubmit={event => { event.preventDefault(); const password = String(new FormData(event.currentTarget).get('password') || ''); if (password) void send(() => backend.givePassword(report.id, locked.id, password)) }}><label htmlFor="file-password">Password for {locked.fileName}</label><input id="file-password" name="password" type="password" autoComplete="off" maxLength={128} required autoFocus/><button className="outline-button" disabled={busy}>{busy ? 'Sending…' : 'Continue'}</button><small>Used once to open this file, then deleted.</small>{locked.state === 'wrong_password' && !problem && <span className="error" role="alert">That password did not open {locked.fileName}. Try again.</span>}</form>}
        {status === 'failed' && <>{stopped && <p>The file that stopped it: {stopped.fileName}</p>}{report.error?.retryable && <button className="primary-button" disabled={busy} onClick={() => send(() => backend.retry(report.id))}>Try again</button>}</>}
        {(status === 'failed' || status === 'uploading') && <button className="outline-button" onClick={onAgain}>Choose files again</button>}
        {problem && <p className="error" role="alert">{problem}</p>}
      </div>}
  </section>
}
