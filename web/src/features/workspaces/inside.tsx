import { useRef, useState } from 'react'
import { HAS_REPORT, WORKING, type Report, type Workspace } from '../../../../contracts/v2/types'
import { backend, preload, problemOf } from '../../backend'
import { Menu } from '../../components/Dropdown'
import { useDownload } from '../report/download'
import { notStarted, stillSending } from '../report/waiting'
import { smoothly } from './smooth'
import './inside.css'

const money = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
const steps: Partial<Record<Report['status'], string>> = { queued: 'Waiting to start', reading: 'Reading transactions', learning_format: 'Learning this layout', building_report: 'Building summary' }
// How far a report is, for the bar: the steps are known, not the exact share
const far: Partial<Record<Report['status'], number>> = { queued: 6, reading: 40, learning_format: 60, building_report: 85 }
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
  if (problem.missing) return `${problem.missing} missing`
  if (problem.kind === 'suspicious') return 'Does not add up'
  return problem.places.length ? `${problem.entries} ${problem.entries === 1 ? 'entry' : 'entries'} to check` : 'Please check'
}

type Props = { workspace: Workspace, reports: Report[] | undefined, onDelete: (reportId: string) => Promise<void>, onList: () => void, onAdd: () => void, onReport: (reportId: string) => void }
export default function Inside({ workspace, reports: loaded, onDelete, onList, onAdd, onReport }: Props) {
  const [detailed, setDetailed] = useState(() => localStorage.getItem('workspace-view') === 'detailed')
  const download = useDownload()
  const list = useRef<HTMLDivElement>(null)
  const [deleting, setDeleting] = useState<Report | null>(null)
  const [gone, setGone] = useState<string[]>([]) // deleted here: not shown again while the list is brought up to date
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const close = () => { if (!busy) { setDeleting(null); setProblem('') } }
  async function remove({ id }: Report) {
    if (busy) return
    setBusy(true); setProblem('')
    try { await onDelete(id); setGone(ids => [...ids, id]); setDeleting(null) } catch (e) { setProblem(problemOf(e).message) } finally { setBusy(false) }
  }
  // What is being made or waits for a password comes first, the rest stays in order
  const first = (item: Report) => WORKING.includes(item.status) || item.status === 'needs_password' ? 0 : 1
  const reports = (loaded ?? []).filter(item => !gone.includes(item.id)).sort((a, b) => first(a) - first(b))
  const ahead = (item: Report) => preload(`page ${item.id}`, () => backend.reportPage(item.id))
  const ready = reports.filter(item => HAS_REPORT.includes(item.status))
  const months = timeline(ready)
  const every = Math.ceil(months.length / 14) // with many months only some get a label
  const years = new Set(months.map(month => month.slice(0, 4))).size
  function show(next: boolean) { if (next !== detailed) smoothly(list.current, () => setDetailed(next)); localStorage.setItem('workspace-view', next ? 'detailed' : 'simple') }

  const what = (item: Report) => [item.bank ?? names(item), period(item)].filter(Boolean).join(', ')
  const actions = (item: Report) => <div className="inside-actions">
    {HAS_REPORT.includes(item.status) ? <button data-part="open" onPointerEnter={() => ahead(item)} onFocus={() => ahead(item)} onClick={() => onReport(item.id)}>Open report</button>
      : <button data-part="open" onClick={() => onReport(item.id)}>{WORKING.includes(item.status) ? 'View' : item.status === 'needs_password' ? 'Enter password' : 'View details'}</button>}
    <div data-part="menu"><Menu label={`Options for ${what(item)}`} rows={[...(HAS_REPORT.includes(item.status) ? [{ label: 'Download PDF', icon: 'download' as const, pick: () => void download.start(item.id) }] : []), { label: 'Delete', icon: 'bin', danger: true, pick: () => setDeleting(item) }]}/></div>
  </div>
  const saving = (item: Report) => {
    const text = download.busy === item.id ? 'Preparing your PDF…' : download.about === item.id ? download.message : ''
    return text && <p className="inside-download" data-part="download" role="status">{text}</p>
  }
  const about = (item: Report) => {
    const done = HAS_REPORT.includes(item.status) || item.status === 'removed'
    const note = item.status === 'failed' ? item.error?.message ?? 'No report was made.' : item.status === 'needs_password' ? 'Needs a password' : item.status === 'uploading' ? stillSending(item) ? 'The files are being sent' : 'The files did not all arrive' : item.status === 'removed' ? 'Removed after 180 days' : ''
    return <div className="inside-about">
      <strong data-part="name">{done ? item.bank : names(item)}</strong>
      {detailed && done && item.accountEnds.length > 0 && <span data-part="account">Account ending {item.accountEnds.join(', ')}</span>}
      <span data-part="period">{done ? period(item) : notStarted(item) ? 'Not started yet' : steps[item.status] ?? added(item.uploadedAt)}</span>
      {item.problem && <em data-part={detailed && !item.problem.missing ? 'problem' : 'warning'} className={`kind-${item.problem.kind}`}>{detailed && !item.problem.missing ? item.problem.short : warning(item)}</em>}
      {note && <em data-part="note" className={item.status === 'failed' ? '' : 'kind-check'}>{note}</em>}
    </div>
  }
  const bars = (item: Report) => {
    const tallest = Math.max(1, ...item.months?.flatMap(part => [part.moneyIn, part.moneyOut]) ?? [])
    const wrong = new Set(item.problem?.places.map(place => place.date.slice(0, 7)))
    return <div className="inside-bars" data-part="bars" style={{ gridTemplateColumns: `repeat(${months.length}, minmax(0, 1fr))` }}>{months.map((month, index) => {
      const part = item.months?.find(one => one.month === month)
      const empty = !part || (part.moneyIn === 0 && part.moneyOut === 0)
      const missing = empty && item.problem?.missing?.includes(long(month))
      const named = index % every === 0
      const newYear = years > 1 && named && (index === 0 || month.slice(0, 4) !== months[index - every].slice(0, 4))
      return <div key={month} className={missing ? 'missing' : wrong.has(month) ? `wrong kind-${item.problem?.kind}` : ''} title={`${long(month)}: ${missing ? 'no statement' : empty ? 'no entries' : `in ${money(part.moneyIn)}, out ${money(part.moneyOut)}`}`}>
        <div className="pair">{missing ? months.length <= 8 && 'Missing' : !empty && <><i className="in" style={{ height: `${part.moneyIn / tallest * 100}%` }}/><i className="out" style={{ height: `${part.moneyOut / tallest * 100}%` }}/></>}</div>
        <small>{named && date(month).toLocaleDateString('en-IN', { month: 'short' })}</small>{years > 1 && <small>{newYear && month.slice(0, 4)}</small>}
      </div>
    })}</div>
  }
  const row = (item: Report) => detailed && HAS_REPORT.includes(item.status) && months.length > 0
    ? <article key={item.id} className="with-months">{about(item)}{bars(item)}
      <dl className="inside-sums" data-part="sums"><dt><i className="in"/>In</dt><dd>{money(item.moneyIn ?? 0)}</dd><dt><i className="out"/>Out</dt><dd>{money(item.moneyOut ?? 0)}</dd></dl>{actions(item)}{saving(item)}</article>
    : <article key={item.id}>{about(item)}{WORKING.includes(item.status) && <div className="inside-step" data-part="step" aria-hidden="true"><i style={{ width: `${far[item.status]}%` }}/></div>}{actions(item)}{saving(item)}</article>

  return <section className="inside" aria-labelledby="inside-title">
    <div className="page-crumbs"><button onClick={onList}>Workspaces</button><span> / <b>{workspace.name}</b></span></div>
    <div className="inside-head"><h1 id="inside-title">{workspace.name}</h1><div className="inside-tools"><div className={`inside-switch ${detailed ? 'right' : ''}`} role="group" aria-label="View"><button aria-pressed={!detailed} onClick={() => show(false)}>Simple</button><button aria-pressed={detailed} onClick={() => show(true)}>Detailed</button></div><button className="green-button" onClick={onAdd}>Add statement</button></div></div>
    {!loaded ? <p className="loading-note" role="status">Loading your reports…</p> : reports.length === 0 ? <div className="inside-empty"><strong>No reports yet</strong></div>
      : <div ref={list} className={`inside-list ${ready.length === 1 ? 'one' : ''}`}>{reports.map(row)}</div>}
    {deleting && <div className="dialog-backdrop" onClick={close} onKeyDown={event => { if (event.key === 'Escape') close() }}><div className="dialog" role="dialog" aria-modal="true" aria-labelledby="delete-report-title" onClick={event => event.stopPropagation()}>
      <h2 id="delete-report-title">Delete this report?</h2><p><b>{what(deleting)}</b></p>
      <p>{HAS_REPORT.includes(deleting.status) ? 'The report and its PDF are deleted for good. The credit you used does not come back.'
        : WORKING.includes(deleting.status) || deleting.status === 'needs_password' ? 'This stops the report. Your credit comes back.' : 'It is deleted for good.'}</p>
      {problem && <p className="error" role="alert">{problem}</p>}
      <div className="dialog-actions"><button className="outline-button" autoFocus disabled={busy} onClick={close}>Cancel</button><button className="green-button" disabled={busy} onClick={() => void remove(deleting)}>{busy ? 'Deleting…' : 'Delete report'}</button></div>
    </div></div>}
  </section>
}
