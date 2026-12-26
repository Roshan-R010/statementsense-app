import { useState } from 'react'
import { reportPages } from '../../../../contracts/v2/samples'
import type { Report } from '../../../../contracts/v2/types'

type Tab = 'overview' | 'cashflow' | 'loansAndReturns' | 'parties' | 'checks'
const labels: Record<Tab, string> = {
  overview: 'Overview', cashflow: 'Cashflow', loansAndReturns: 'Loans and returns', parties: 'Parties', checks: 'Checks',
}
const bars = [
  { month: 'Dec', moneyIn: 29, moneyOut: 26 }, { month: 'Jan', moneyIn: 27, moneyOut: 35 },
  { month: 'Feb', moneyIn: 31, moneyOut: 34 }, { month: 'Mar', moneyIn: 14, moneyOut: 14 },
  { month: 'Apr', moneyIn: 48, moneyOut: 50 }, { month: 'May', moneyIn: 63, moneyOut: 61 },
  { month: 'Jun', moneyIn: 67, moneyOut: 59 }, { month: 'Jul', moneyIn: 82, moneyOut: 89 },
  { month: 'Aug', moneyIn: 78, moneyOut: 72 }, { month: 'Sep', moneyIn: 43, moneyOut: 52 },
  { month: 'Oct', moneyIn: 52, moneyOut: 48 }, { month: 'Nov', moneyIn: 31, moneyOut: 35 },
]
const money = (paise: number) => `${paise < 0 ? '−' : ''}₹${(Math.abs(paise) / 100).toLocaleString('en-IN')}`

export default function ReportOverviewReference({ report, onBack }: { report: Report, onBack: () => void }) {
  const [tab, setTab] = useState<Tab>('overview')
  const [showEntry, setShowEntry] = useState(false)
  const [showDownloadInfo, setShowDownloadInfo] = useState(false)
  const page = reportPages.ready_suspicious
  const problem = page.report.problem
  const place = problem?.places[0]
  const figures = [
    { label: 'Money in', value: money(7_680_000_000) },
    { label: 'Money out', value: money(7_770_000_000) },
    { label: 'Net cashflow', value: money(-90_000_000) },
    { label: 'Average balance', value: money(486_000_000) },
  ]
  return <section className="report-reference" aria-labelledby="report-title">
    <div className="report-reference-breadcrumb"><button onClick={onBack}>Workspaces</button><span> / {report.workspaceName}</span></div>
    <div className="report-reference-head"><div><h1 id="report-title">{page.title}</h1><p>{report.bank} · 1 Dec 2025 – 3 Dec 2026 · Sample data</p></div><button className="report-download" onClick={() => setShowDownloadInfo(true)}><span aria-hidden="true">↧</span> Download report</button></div>
    {showDownloadInfo && <div className="report-download-note" role="status">PDF download will be available when the API is connected. <button onClick={() => setShowDownloadInfo(false)}>Dismiss</button></div>}
    <div className="report-reference-tabs" role="tablist" aria-label="Report sections">{(Object.keys(labels) as Tab[]).map(value => <button key={value} role="tab" aria-selected={tab === value} className={tab === value ? 'selected' : ''} onClick={() => setTab(value)}>{labels[value]}</button>)}</div>
    {problem && <div className="report-reference-problem"><span className="problem-tag">Problem</span><div className="problem-copy"><strong>Check this statement by hand before you trust it</strong><span>{problem.entries} of {problem.checked} entries does not add up: page {place?.page}, 19 Nov, gap of {money(place?.gap || 0)}.</span>{showEntry && place && <p>{place.fileName}, page {place.page} · {place.description} · Expected {money(place.shouldBe)} · Printed {place.printed === null ? 'Unknown' : money(place.printed)}</p>}</div><button className="problem-toggle" onClick={() => setShowEntry(!showEntry)}>{showEntry ? 'Hide entry' : 'Show entry'}</button></div>}
    <div className="report-reference-figures">{figures.map(figure => <div key={figure.label}><span>{figure.label}</span><strong>{figure.value}</strong></div>)}</div>
    {tab === 'overview' ? <div className="report-reference-overview"><section className="report-chart-panel" aria-labelledby="chart-title"><div className="report-panel-head"><h2 id="chart-title">Money in vs out</h2><div className="chart-legend"><span><i className="legend-in"/>Money in</span><span><i className="legend-out"/>Money out</span></div></div><div className="report-bars">{bars.map(item => <div className="report-bar-month" key={item.month}><div className="report-bar-pair"><i className="bar-in" style={{ height: `${item.moneyIn}%` }}/><i className="bar-out" style={{ height: `${item.moneyOut}%` }}/></div><span>{item.month}</span></div>)}</div></section><section className="report-watch-panel" aria-labelledby="watch-title"><h2 id="watch-title">Worth a look</h2><ul><li><span>Watch</span>Loan EMIs of about ₹3,00,000 a month</li><li><span>Watch</span>2 payments returned, ₹4,50,000</li><li><span>Watch</span>Some parties both pay in and get paid</li></ul></section></div>
      : <div className="report-reference-data">{tab === 'cashflow' && <><h2>Cashflow by month</h2>{page.cashflow.map(month => <div className="reference-data-row" key={month.month}><strong>{month.month}</strong><span>Money in {money(month.moneyIn)}</span><span>Money out {money(month.moneyOut)}</span></div>)}</>}{tab === 'loansAndReturns' && <><h2>Loans</h2>{page.loansAndReturns.loans.map(loan => <div className="reference-data-row" key={loan.lender}><strong>{loan.lender}</strong><span>{loan.type}</span><span>Paid {money(loan.paid)}</span></div>)}<h2>Returns</h2>{page.loansAndReturns.returns.map(item => <div className="reference-data-row" key={item.chequeNo}><strong>{item.reason}</strong><span>{item.date}</span><span>{money(item.amount)}</span></div>)}</>}{tab === 'parties' && <><h2>Money received from</h2>{page.parties.paidIn.map(item => <div className="reference-data-row" key={item.name}><strong>{item.name}</strong><span>{item.entries} entries</span><span>{money(item.amount)}</span></div>)}<h2>Money paid to</h2>{page.parties.paidOut.map(item => <div className="reference-data-row" key={item.name}><strong>{item.name}</strong><span>{item.entries} entries</span><span>{money(item.amount)}</span></div>)}</>}{tab === 'checks' && <><h2>Checks</h2>{page.checks.map(item => <div className="reference-data-row" key={item.name}><strong>{item.name}</strong><span>{item.ok ? 'OK' : 'Please check'}</span><span>{item.detail}</span></div>)}</>}</div>}
  </section>
}
