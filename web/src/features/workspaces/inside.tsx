import { useState } from 'react'
import { HAS_REPORT, WORKING, type Report, type Workspace } from '../../../../contracts/v2/types'
import { backend, preload } from '../../backend'
import { useDownload } from '../report/download'
import './inside.css'

const money = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
const steps: Partial<Record<Report['status'], string>> = { queued: 'Waiting to start', reading: 'Reading transactions', learning_format: 'Learning this layout', building_report: 'Building summary' }
const date = (month: string) => new Date(`${month.slice(0, 7)}-01T00:00:00`)
const long = (month: string, year = true) => date(month).toLocaleDateString('en-IN', { month: 'long', ...(year && { year: 'numeric' }) })
const names = (report: Report) => report.files.map(file => file.fileName).join(', ')

function period({ periodFrom: from, periodTo: to }: Report) {
  if (!from || !to) return ''
  if (from.slice(0, 7) === to.slice(0, 7)) return long(from)
  return `${long(from, from.slice(0, 4) !== to.slice(0, 4))} to ${long(to)}`
}
function added(time: string) {
  const minutes = Math.floor((Date.now() - new Date(time).getTime()) / 60_000)
  if (minutes < 2) return 'Added just now'
  if (minutes < 60) return `Added ${minutes} minutes ago`
  return `Added ${new Date(time).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' })}`
}
/** Every month from the first to the last one of all reports. */
function timeline(reports: Report[]) {
  const all = reports.flatMap(item => item.months?.map(part => part.month) ?? []).sort()
  const months: string[] = []
  if (!all.length) return months
  let [year, month] = all[0].split('-').map(Number)
  for (let now = all[0]; now <= all[all.length - 1]; now = `${year}-${String(month).padStart(2, '0')}`) { months.push(now); if (++month > 12) { month = 1; year++ } }
  return months
}
/** What to check, in a few words. "check" is never called suspicious. */
function warning({ problem }: Report) {
  if (!problem) return ''
  if (problem.kind === 'suspicious') return 'Does not add up'
  return problem.places.length ? `${problem.entries} ${problem.entries === 1 ? 'entry' : 'entries'} to check` : 'Please check'
}

type Props = { workspace: Workspace, reports: Report[] | undefined,  onList: () => void, onAdd: () => void, onReport: (reportId: string) => void }
export default function Inside({ workspace, reports: loaded, onList, onAdd, onReport }: Props) {
  const [detailed, setDetailed] = useState(() => localStorage.getItem('workspace-view') === 'detailed')
  const download = useDownload()
  const reports = loaded ?? []
  const ahead = (item: Report) => preload(`page ${item.id}`, () => backend.reportPage(item.id))
  const ready = reports.filter(item => HAS_REPORT.includes(item.status))
  const months = timeline(ready)
  const every = Math.ceil(months.length / 14) // with many months only some get a label
  const moneyIn = ready.reduce((sum, item) => sum + (item.moneyIn ?? 0), 0)
  const accounts = new Set(ready.flatMap(item => item.accountEnds.length ? item.accountEnds.map(end => `${item.bank}:${end}`) : [item.id])).size
  const toCheck = ready.filter(item => item.problem).length
  function show(next: boolean) { setDetailed(next); localStorage.setItem('workspace-view', next ? 'detailed' : 'simple') }

  const actions = (item: Report) => <div className="inside-actions">
    {HAS_REPORT.includes(item.status) ? <><button onPointerEnter={() => ahead(item)} onFocus={() => ahead(item)} onClick={() => onReport(item.id)}>Open report</button><button disabled={download.busy !== null} onClick={() => download.start(item.id)}>{download.busy === item.id ? 'Preparing…' : 'Download'}</button></>
      : WORKING.includes(item.status) ? <button className="quiet" onClick={() => onReport(item.id)}>{steps[item.status]}</button>
      : item.status === 'needs_password' ? <button onClick={() => onReport(item.id)}>Enter password</button>
      : <button onClick={() => onReport(item.id)}>View details</button>}
    {download.message && download.about === item.id && <small role="status">{download.message}</small>}
  </div>
  const about = (item: Report) => {
    const done = HAS_REPORT.includes(item.status) || item.status === 'removed'
    const note = item.status === 'failed' ? item.error?.message ?? 'No report was made.' : item.status === 'needs_password' ? 'Needs a password' : item.status === 'uploading' ? 'The files did not all arrive' : item.status === 'removed' ? 'Removed after 30 days' : ''
    return <div className="inside-about">
      <strong>{done ? item.bank : names(item)}{!detailed && item.problem && <em className={`kind-${item.problem.kind}`}>{warning(item)}</em>}</strong>
      <span>{!done ? added(item.uploadedAt) : detailed && item.accountEnds.length ? `Account ending ${item.accountEnds.join(', ')}` : period(item)}</span>
      {detailed && item.problem && <em className={`kind-${item.problem.kind}`}>{item.problem.short}</em>}
      {note && <em className={item.status === 'failed' ? 'kind-suspicious' : 'kind-check'}>{note}</em>}
    </div>
  }
  const bars = (item: Report) => {
    const tallest = Math.max(1, ...item.months?.flatMap(part => [part.moneyIn, part.moneyOut]) ?? [])
    const wrong = new Set(item.problem?.places.map(place => place.date.slice(0, 7)))
    return <div className="inside-bars" style={{ gridTemplateColumns: `repeat(${months.length}, minmax(0, 1fr))` }}>{months.map(month => {
      const part = item.months?.find(one => one.month === month)
      const empty = !part || (part.moneyIn === 0 && part.moneyOut === 0)
      return <div key={month} className={`${empty ? 'empty' : ''} ${wrong.has(month) ? `wrong kind-${item.problem?.kind}` : ''}`} title={`${long(month)}: ${empty ? 'no entries' : `in ${money(part.moneyIn)}, out ${money(part.moneyOut)}`}`}>{part && !empty && <><i className="in" style={{ height: `${part.moneyIn / tallest * 100}%` }}/><i className="out" style={{ height: `${part.moneyOut / tallest * 100}%` }}/></>}</div>
    })}</div>
  }

  return <section className="inside" aria-labelledby="inside-title">
    <div className="report-reference-breadcrumb"><button onClick={onList}>Workspaces</button><span> / <b>{workspace.name}</b></span></div>
    <div className="inside-head"><h1 id="inside-title">{workspace.name}</h1><div className="inside-tools"><div className="inside-switch" role="group" aria-label="View"><button aria-pressed={!detailed} onClick={() => show(false)}>Simple</button><button aria-pressed={detailed} onClick={() => show(true)}>Detailed</button></div><button className="green-button" onClick={onAdd}>Add statement</button></div></div>
    {detailed && ready.length > 0 && <p className="inside-sum">{money(moneyIn)} came in across {accounts} {accounts === 1 ? 'account' : 'accounts'}.{toCheck > 0 && ` ${toCheck} ${toCheck === 1 ? 'report needs' : 'reports need'} checking.`}</p>}
    {!loaded ? <p className="loading-note" role="status">Loading your reports…</p> : reports.length === 0 ? <div className="inside-empty"><strong>No reports yet</strong><p>Add 1 to 6 statements from the same bank to make the first report.</p></div>
      : detailed ? <div className="inside-table detailed">
        {months.length > 0 && <div className="inside-months"><span>Accounts</span><div style={{ gridTemplateColumns: `repeat(${months.length}, minmax(0, 1fr))` }}>{months.map((month, index) => <span key={month}>{index % every === 0 && <>{date(month).toLocaleDateString('en-IN', { month: 'short' })}{(index === 0 || month.slice(0, 4) !== months[Math.max(0, index - every)].slice(0, 4)) && <small>{month.slice(0, 4)}</small>}</>}</span>)}</div><span>Total</span></div>}
        {reports.map(item => <article key={item.id}>{about(item)}{HAS_REPORT.includes(item.status) ? bars(item) : <div className="inside-line"/>}<div className="inside-total">{HAS_REPORT.includes(item.status) && <><strong>{money(item.moneyIn ?? 0)}</strong><span>in, {money(item.moneyOut ?? 0)} out</span></>}{actions(item)}</div></article>)}
        {months.length > 0 && <div className="inside-legend"><span><i className="in"/>Money in</span><span><i className="out"/>Money out</span><span>Dotted line: no entries for that month.</span></div>}
      </div>
      : <div className="inside-table">{reports.map(item => <article key={item.id}>{about(item)}{actions(item)}</article>)}</div>}
    <p className="inside-note">Reports are kept for 30 days.</p>
  </section>
}
