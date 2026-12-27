import { useEffect, useRef, useState } from 'react'
import type { FlagSection, ReportDetails, ReportPage } from '../../../../contracts/v2/types'
import { useDownload } from './download'
import { dates, period } from './format'
import { Cashflow, Charts, Cheques, Loans, Parties, Recurring, Returns, Summary, Unknown } from './sections'
import './report.css'

export type SectionName = 'summary' | 'recurring' | 'cheques' | 'charts' | FlagSection
export type SectionProps = { page: ReportPage, details: ReportDetails, old: boolean, filled: SectionName[], open: (section: SectionName) => void }
type Section = { menu: string, title?: string, about?: string, show: (props: SectionProps) => React.ReactNode, count?: (details: ReportDetails) => number, has?: (details: ReportDetails, page: ReportPage) => boolean }

// A section with nothing in it is left out of the menu. has: when the count alone does not say so
const sections: Record<SectionName, Section> = {
  summary: { menu: 'Summary', show: Summary },
  cashflow: { menu: 'Cashflow', about: 'Month by month, amounts in ₹', show: Cashflow, has: (_, page) => page.cashflow.length > 0 },
  returns: { menu: 'Returns', title: 'Cheque and ECS returns', about: 'Payments that bounced, amounts in ₹', show: Returns, count: item => item.returns.length, has: item => item.returns.length + item.sentBack.length > 0 },
  recurring: { menu: 'Recurring', title: 'Recurring payments', about: 'Parties paid again and again, biggest first', show: Recurring, count: item => item.recurring.length },
  loans: { menu: 'Loans', about: 'Grouped by lender, amounts in ₹', show: Loans, count: item => item.loans.length },
  parties: { menu: 'Parties', about: 'Who paid in and who was paid, amounts in ₹', show: Parties, has: (item, page) => item.partiesByMonth.length + page.parties.paidIn.length + page.parties.paidOut.length > 0 },
  unknown: { menu: 'Unknown entries', about: 'The bank gives no party name for these, amounts in ₹', show: Unknown, count: item => item.unknown.entries },
  cheques: { menu: 'Cheques', about: 'In cheque number order, amounts in ₹', show: Cheques, count: item => item.cheques.issued.length + item.cheques.deposited.length,
    has: item => item.cheques.issued.length + item.cheques.deposited.length + item.cheques.returned.length > 0 },
  charts: { menu: 'Charts', about: 'The same numbers, drawn', show: Charts, has: (_, page) => page.cashflow.length > 0 },
}

/** What an older report does hold, in the new shape. */
function fromOld({ report, overview, loansAndReturns }: ReportPage): ReportDetails {
  return {
    statements: [{ fileName: '', bank: report.bank ?? '', accountEnds: report.accountEnds.join(', '), periodFrom: report.periodFrom, periodTo: report.periodTo,
      openingBalance: overview.openingBalance, closingBalance: overview.closingBalance, entries: report.entryCount ?? 0 }],
    returns: loansAndReturns.returns.map(item => ({ ...item, amount: item.amount || null, countedIn: item.date.slice(0, 7), balance: null, charge: 0, bankWords: '',
      kind: !item.reason ? 'unknown' : /insufficient|refer to drawer/i.test(item.reason) ? 'funds' : 'technical' })),
    loans: loansAndReturns.loans.map(item => ({ ...item, about: item.type, entries: [] })),
    sentBack: [], recurring: [], partiesByMonth: [], unknown: { moneyIn: 0, moneyOut: 0, entries: 0, listed: [], smallEntries: 0, smallTotal: 0 },
    cheques: { issued: [], deposited: [], returned: [] }, modes: { moneyIn: [], moneyOut: [] },
  }
}

const inAddress = (): SectionName => { const name = new URLSearchParams(window.location.search).get('section') ?? ''; return Object.hasOwn(sections, name) ? name as SectionName : 'summary' }

export default function ReportView({ page, onBack, onList }: { page: ReportPage, onBack: () => void, onList: () => void }) {
  const { report } = page
  const old = !page.details
  const details = page.details ?? fromOld(page)
  const filled = (Object.keys(sections) as SectionName[]).filter(item => { const { has, count } = sections[item]; return has ? has(details, page) : !count || count(details) > 0 })
  const [asked, setName] = useState(inAddress)
  const name = filled.includes(asked) ? asked : 'summary' // an address can ask for an empty section
  const download = useDownload()
  const chosen = useRef<HTMLButtonElement>(null)
  useEffect(() => { const menu = chosen.current?.parentElement; if (menu) menu.scrollLeft = chosen.current!.offsetLeft - menu.offsetLeft - 60 }, [name]) // on phones the menu scrolls sideways
  useEffect(() => { const moved = () => setName(inAddress()); window.addEventListener('popstate', moved); return () => window.removeEventListener('popstate', moved) }, [])
  function open(next: SectionName) {
    if (next !== name) window.history.pushState({}, '', window.location.pathname + (next === 'summary' ? '' : `?section=${next}`))
    setName(next); window.scrollTo(0, 0)
  }
  const { menu, title, about, show: Show } = sections[name]
  const ends = report.accountEnds
  const account = [report.bank, ends.length ? `account${ends.length > 1 ? 's' : ''} ending ${ends.join(', ')}` : ''].filter(Boolean).join(', ')
  return <section className="rp" aria-labelledby="report-title">
    <div className="rp-crumbs"><button onClick={onList}>Workspaces</button> / <button onClick={onBack}>{report.workspaceName}</button> / <b>{page.title}</b></div>
    <nav className="rp-menu" aria-label="Report sections">{filled.map(item => {
      const { menu, count } = sections[item]
      const entries = count?.(details)
      return <button key={item} ref={item === name ? chosen : undefined} aria-current={item === name ? 'page' : undefined} onClick={() => open(item)}><span>{menu}</span>{entries ? <small>{entries.toLocaleString('en-IN')}</small> : null}</button>
    })}</nav>
    <div className="rp-panel">
      <header className="rp-head"><div><h1 id="report-title">{name === 'summary' ? page.title : title ?? menu}</h1><p>{name === 'summary' ? account : about}</p></div>
        <div className="rp-head-side"><span>{period(report.periodFrom, report.periodTo)}</span><button className="rp-download" disabled={download.busy !== null} onClick={() => download.start(report.id)}>{download.busy ? 'Preparing…' : 'Download PDF'}</button></div></header>
      {download.message && <p className="rp-note" role="status">{download.message}</p>}
      <Show key={name} page={page} details={details} old={old} filled={filled} open={open}/>
    </div>
  </section>
}
