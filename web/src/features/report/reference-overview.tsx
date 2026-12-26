import { useState } from 'react'
import type { FlagLevel, ReportPage } from '../../../../contracts/v2/types'
import { Icon } from '../../components/Icon'
import { useDownload } from './download'

type Tab = 'overview' | 'cashflow' | 'loansAndReturns' | 'parties' | 'checks'
const labels: Record<Tab, string> = {
  overview: 'Overview', cashflow: 'Cashflow', loansAndReturns: 'Loans and returns', parties: 'Parties', checks: 'Checks',
}
const levels: Record<FlagLevel, string> = { high: 'Important', watch: 'Watch', info: 'Note' }
const money = (paise: number | null) => paise === null ? '—' : `${paise < 0 ? '−' : ''}₹${(Math.abs(paise) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
const day = (date: string | null) => date ? new Date(`${date}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : ''
const monthName = (month: string, year = false) => new Date(`${month}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short', ...(year && { year: 'numeric' }) })
const count = (entries: number) => `${entries} ${entries === 1 ? 'entry' : 'entries'}`

export default function ReportOverviewReference({ page, onBack, onList }: { page: ReportPage, onBack: () => void, onList: () => void }) {
  const [tab, setTab] = useState<Tab>('overview')
  const [showEntry, setShowEntry] = useState(false)
  const download = useDownload()
  const { report, overview } = page
  const { problem } = report
  const figures = [
    { label: 'Money in', value: money(overview.moneyIn) },
    { label: 'Money out', value: money(overview.moneyOut) },
    { label: 'Net cashflow', value: money(overview.net) },
    { label: 'Average balance', value: money(overview.averageBalance) },
  ]
  const months = page.cashflow.slice(-12)
  const tallest = Math.max(1, ...months.flatMap(item => [item.moneyIn, item.moneyOut]))
  const none = (text: string) => <p className="reference-none">{text}</p>
  return <section className="report-reference" aria-labelledby="report-title">
    <div className="report-reference-breadcrumb"><button onClick={onList}>Workspaces</button><span> / </span><button className="current" onClick={onBack}>{report.workspaceName}</button></div>
    <div className="report-reference-head"><div><h1 id="report-title">{page.title}</h1><p>{[report.bank, report.accountEnds.length ? `Account ending ${report.accountEnds.join(', ')}` : '', report.periodFrom && report.periodTo ? `${day(report.periodFrom)} – ${day(report.periodTo)}` : ''].filter(Boolean).join(' · ')}</p></div><button className="green-button" disabled={download.busy !== null} onClick={() => download.start(report.id)}><Icon name="download" size={18}/> {download.busy ? 'Preparing…' : 'Download report'}</button></div>
    {download.message && <div className="report-download-note" role="status">{download.message}</div>}
    <div className="report-reference-tabs" role="tablist" aria-label="Report sections">{(Object.keys(labels) as Tab[]).map(value => <button key={value} role="tab" aria-selected={tab === value} className={tab === value ? 'selected' : ''} onClick={() => setTab(value)}>{labels[value]}</button>)}</div>
    {problem && <div className={`report-reference-problem kind-${problem.kind}`}><span className="problem-tag">{problem.kind === 'suspicious' ? 'Problem' : 'Check'}</span><div className="problem-copy"><strong>{problem.kind === 'suspicious' ? 'Check this statement by hand before you trust it' : 'Please check this by hand'}</strong><span>{problem.long || problem.short}</span>{showEntry && problem.places.map((place, index) => <p key={index}>{place.fileName}, page {place.page}, {day(place.date)} · {place.description} · Expected {money(place.shouldBe)} · Printed {place.printed === null ? 'nothing we could read' : money(place.printed)}</p>)}</div>{problem.places.length > 0 && <button className="problem-toggle" aria-expanded={showEntry} onClick={() => setShowEntry(!showEntry)}>{showEntry ? 'Hide' : problem.places.length === 1 ? 'Show entry' : 'Show entries'}</button>}</div>}
    <div className="report-reference-figures">{figures.map(figure => <div key={figure.label}><span>{figure.label}</span><strong title={figure.value}>{figure.value}</strong></div>)}</div>
    {tab === 'overview' ? <div className="report-reference-overview"><section className="report-chart-panel" aria-labelledby="chart-title"><div className="report-panel-head"><h2 id="chart-title">Money in vs out{page.cashflow.length > 12 ? ', last 12 months' : ''}</h2><div className="chart-legend"><span><i className="legend-in"/>Money in</span><span><i className="legend-out"/>Money out</span></div></div><div className="report-bars">{months.map(item => <div className="report-bar-month" key={item.month} title={`${monthName(item.month, true)}: in ${money(item.moneyIn)}, out ${money(item.moneyOut)}`}><div className="report-bar-pair"><i className="bar-in" style={{ height: `${item.moneyIn / tallest * 100}%` }}/><i className="bar-out" style={{ height: `${item.moneyOut / tallest * 100}%` }}/></div><span>{monthName(item.month)}</span></div>)}</div></section><section className="report-watch-panel" aria-labelledby="watch-title"><h2 id="watch-title">Worth a look</h2>{overview.worthALook.length ? <ul>{overview.worthALook.map((item, index) => <li key={index}><span className={`level-${item.level}`}>{levels[item.level]}</span>{item.text}</li>)}</ul> : none('Nothing unusual found.')}</section></div>
      : <div className="report-reference-data">
        {tab === 'cashflow' && <><h2>Cashflow by month</h2>{page.cashflow.map(month => <div className="reference-data-row" key={month.month}><strong>{monthName(month.month, true)}</strong><span>Money in {money(month.moneyIn)}</span><span>Money out {money(month.moneyOut)}</span></div>)}</>}
        {tab === 'loansAndReturns' && <><h2>Loans</h2>{page.loansAndReturns.loans.length ? page.loansAndReturns.loans.map((loan, index) => <div className="reference-data-row" key={index}><strong>{loan.lender}</strong><span>{loan.type}</span><span>Paid {money(loan.paid)}</span></div>) : none('No loan payments found.')}<h2>Returns</h2>{page.loansAndReturns.returns.length ? page.loansAndReturns.returns.map((item, index) => <div className="reference-data-row" key={index}><strong>{item.reason}</strong><span>{day(item.date)}</span><span>{money(item.amount)}</span></div>) : none('No returned payments found.')}</>}
        {tab === 'parties' && <><h2>Money received from</h2>{page.parties.paidIn.length ? page.parties.paidIn.map((item, index) => <div className="reference-data-row" key={index}><strong>{item.name}</strong><span>{count(item.entries)}</span><span>{money(item.amount)}</span></div>) : none('No money came in.')}<h2>Money paid to</h2>{page.parties.paidOut.length ? page.parties.paidOut.map((item, index) => <div className="reference-data-row" key={index}><strong>{item.name}</strong><span>{count(item.entries)}</span><span>{money(item.amount)}</span></div>) : none('No money went out.')}</>}
        {tab === 'checks' && <><h2>Checks</h2>{page.checks.map((item, index) => <div className="reference-data-row" key={index}><strong>{item.name}</strong><span>{item.ok ? 'OK' : 'Please check'}</span><span>{item.detail}</span></div>)}</>}
      </div>}
  </section>
}
