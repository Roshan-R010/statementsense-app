import { useRef, useState } from 'react'
import { HAS_REPORT, WORKING, type Report } from '../../../../contracts/v2/types'
import { backend, problemOf, useLoaded } from '../../backend'
import { whatsApp } from '../../contact'
import { LoadError } from '../../components/ErrorPage'
import Generating from './generating'
import ReportView from './view'
import { notStarted, stillSending } from './waiting'

type Props = { report: Report, onChanged: () => void, onAgain: () => void, onBack: () => void, onList: () => void }
export default function ReportPage({ report, onChanged, onAgain, onBack, onList }: Props) {
  const ready = HAS_REPORT.includes(report.status)
  const page = useLoaded(ready ? `page ${report.id}` : null, () => backend.reportPage(report.id))
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const working = WORKING.includes(report.status)
  const watched = useRef(false) // the person saw it being made: the animation stays until the report opens
  if (working) watched.current = true
  else notStarted(report) // remembers this step: after a password or "Try again" it waits anew
  if (ready && page.value) return <ReportView page={page.value} onBack={onBack} onList={onList}/>
  if (working || (ready && watched.current && !page.error)) return <Generating report={report} onBack={onBack} onList={onList}/>

  async function send(work: () => Promise<unknown>) {
    if (busy) return
    setBusy(true); setProblem('')
    try { await work(); onChanged() } catch (e) { setProblem(problemOf(e).message) } finally { setBusy(false) }
  }
  const { status, error } = report
  const names = report.files.map(file => file.fileName).join(', ')
  const locked = report.files.find(file => file.state === 'wrong_password') ?? report.files.find(file => file.state === 'needs_password')
  const stopped = report.files.length > 1 ? report.files.find(file => file.state === 'failed') : undefined
  const newLayout = error?.code === 'FORMAT_NOT_SUPPORTED'
  return <section className="generating"><div className="page-crumbs"><button onClick={onList}>Workspaces</button><span> / </span><button className="current" onClick={onBack}>{report.workspaceName}</button></div>
    {ready ? page.error ? <LoadError problem={page.error} again={page.reload} what="report" back={onList}/> : <p className="loading-note" role="status">Opening your report…</p>
      : status === 'needs_password' && locked ? <form className="generating-card report-note" key={locked.id + locked.state} onSubmit={event => { event.preventDefault(); const password = String(new FormData(event.currentTarget).get('password') || ''); if (password) void send(() => backend.givePassword(report.id, locked.id, password)) }}>
        <h1>This statement has a password</h1><label htmlFor="file-password">Password for {locked.fileName}</label><input id="file-password" name="password" type="password" autoComplete="off" maxLength={128} required autoFocus/>
        {(problem || locked.state === 'wrong_password') && <p className="error" role="alert">{problem || `That password did not open ${locked.fileName}. Try again.`}</p>}
        <p>Used once to open this file, then deleted.</p><div><button className="green-button" disabled={busy}>{busy ? 'Sending…' : 'Continue'}</button></div></form>
      : <div className="generating-card report-note">
        {status === 'removed' ? <><h1>This report was removed</h1><p>Reports are kept for 180 days. The PDF and all its numbers are gone.</p><p>{names}<br/>{report.bank}, {report.entryCount} entries</p></>
          : status === 'uploading' && stillSending(report) ? <><h1>The files are being sent</h1><p>{names}</p><p>Keep the tab open where you chose them.</p></>
          : status === 'uploading' ? <><h1>The files did not all arrive</h1><p>{names}</p><p>No credit was used. Choose the files again to make the report.</p></>
          : <><h1>{newLayout ? 'We cannot read this statement yet' : 'No report was made'}</h1><p>{names}</p>
            <p>{newLayout ? 'We do not know the layout of this statement yet, so choosing the same file again will not help. Your credit was returned.' : error?.message || report.message}</p>
            {stopped && <p>The file that stopped it: <b>{stopped.fileName}</b></p>}</>}
        {problem && <p className="error" role="alert">{problem}</p>}
        <div>{error?.retryable && status === 'failed' && <button className="green-button" disabled={busy} onClick={() => send(() => backend.retry(report.id))}>Try again</button>}
          <button className={error?.retryable ? 'outline-button' : 'green-button'} onClick={onAgain}>{newLayout || status === 'removed' ? 'Choose another statement' : 'Choose files again'}</button>
          {status === 'failed' && <a className="outline-button" href={whatsApp(`Hi, I need help with my report ${report.id}.`)} target="_blank" rel="noopener noreferrer">Get help ↗</a>}</div>
      </div>}
  </section>
}
