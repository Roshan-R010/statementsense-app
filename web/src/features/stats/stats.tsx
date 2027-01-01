// The owner's page, in no menu. Our API answers it only for the owner's account; for everyone else this is "Page not found".
// It is a file of its own, so that nobody else's browser loads it.
import { useEffect, useRef, useState } from 'react'
import type { Stats } from '../../../../contracts/v2/types'
import { backend, useLoaded } from '../../backend'
import { LoadError } from '../../components/ErrorPage'
import { Select } from '../../components/Dropdown'
import { Days } from './days'
import './stats.css'

type Period = '1' | '7' | '30' | 'all'
const periods: { value: Period, label: string }[] = [{ value: '1', label: 'Today' }, { value: '7', label: '7 days' }, { value: '30', label: '30 days' }, { value: 'all', label: 'All' }]
const plans: Record<string, string> = { single: 'Single report', starter: 'Starter', pro: 'Pro', business: 'Business', essential: 'Pro', volume: 'Business', person: 'Extra people' }
// The website's error codes, and the bot's words for the same
const reasons: Record<string, string> = {
  STATEMENT_UNREADABLE: 'Could not be read', FORMAT_NOT_SUPPORTED: 'Bank or layout not supported', NOT_A_STATEMENT: 'Not a bank statement', SCAN_NOT_SUPPORTED: 'Scan or photo',
  FILE_NOT_SAFE: 'File not safe', DIFFERENT_BANKS: 'Different banks together', TOO_MANY_PASSWORD_TRIES: 'Wrong password 3 times', UPLOAD_EXPIRED: 'No password came', SERVICE_UNAVAILABLE: 'Problem on our side',
  rejected: 'Could not be read', unreadable: 'File could not be opened', not_statement: 'Not a bank statement', scan: 'Scan or photo', unsafe: 'File not safe',
}
const count = (n: number) => new Intl.NumberFormat('en-IN').format(n)
const many = (n: number, one: string, more = `${one}s`) => `${count(n)} ${n === 1 ? one : more}`
const rupees = (paise: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: paise % 100 ? 2 : 0, minimumFractionDigits: paise % 100 ? 2 : 0 }).format(paise / 100)
const time = (at: string) => new Date(at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })
const SILENT = 20 * 60_000 // both programs are heard every 5 minutes
const silent = (at: string) => Date.now() - Date.parse(at) > SILENT

export default function StatsPage({ bot, go, missing }: { bot: boolean, go: (path: string) => void, missing: React.ReactNode }) {
  const [period, setPeriod] = useState<Period>('7')
  const which = bot ? 'bot' : 'web'
  const { value, error, reload } = useLoaded(`stats ${which} ${period}`, () => backend.stats(which, period === 'all' ? null : Number(period)))
  // Another period: the numbers before stay until the new ones are here. Never the other page's
  const before = useRef<{ which: string, stats: Stats | null } | null>(null)
  if (value) before.current = { which, stats: value.stats }
  const stats = value ? value.stats : before.current?.which === which ? before.current.stats : undefined
  useEffect(() => { if (value) document.title = 'Stats | StatementSense' }, [value])
  useEffect(() => {
    const fresh = () => { if (document.visibilityState === 'visible') reload() }
    const timer = setInterval(fresh, 60_000)
    document.addEventListener('visibilitychange', fresh)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', fresh) }
  }, [reload])
  if (error?.code === 'NOT_FOUND') return missing
  if (error) return <LoadError problem={error} again={reload}/>
  if (stats === undefined) return <p className="loading-note" role="status">Loading…</p>
  return <section className="content-screen stats-screen" aria-labelledby="stats-title">
    <h1 className="page-name" id="stats-title">Stats</h1>
    <div className="stats-top">
      <nav aria-label="Which stats">{(['web', 'bot'] as const).map(one => <button key={one} type="button" aria-current={one === which ? 'page' : undefined} onClick={() => go(one === 'bot' ? '/stats/bot' : '/stats')}>{one === 'web' ? 'Web' : 'Bot'}</button>)}</nav>
      <div className="stats-period"><Select label="Period" value={period} options={periods} onChange={setPeriod}/></div>
      {stats && <p>Counted {time(stats.at)}</p>}
    </div>
    {stats ? <Numbers stats={stats} bot={bot}/> : <p className="stats-none">The bot has not sent its numbers yet.</p>}
  </section>
}

function Numbers({ stats, bot }: { stats: Stats, bot: boolean }) {
  const { reports, people, money, claude, fixes } = stats
  const tries = reports.made + reports.failed
  const fixed = fixes.claude + fixes.saved
  const late = bot ? silent(stats.at) : stats.workerAt !== null && silent(stats.workerAt)
  return <>
    {late && <p className="stats-late" role="alert"><b>{bot ? 'The bot' : 'The report maker'} has been silent since {time(bot ? stats.at : stats.workerAt!)}.</b></p>}
    <ul className="stats-tiles">
      <li><h2>Reports</h2><strong>{count(reports.made)}</strong><p>{many(reports.failed, bot ? 'statement' : 'report')} failed</p></li>
      <li><h2>Active people</h2><strong>{count(people.active)}</strong><p>{count(people.signUps)} new{people.signIns !== null && ` · ${many(people.signIns, 'sign-in')}`}</p></li>
      <li><h2>Money</h2><strong>{rupees(money.paise)}</strong><p>{many(money.plans.reduce((sum, item) => sum + item.payments, 0), 'payment')}</p></li>
      <li><h2>Claude</h2><strong>{rupees(claude.paise)}</strong><p>{tries > 0 && `${rupees(Math.round(claude.paise / tries))} a report · `}{rupees(claude.todayPaise)} today{claude.limitPaise !== null && ` of ${rupees(claude.limitPaise)}`}</p></li>
    </ul>
    <section className="stats-box"><h2>Each day</h2><Days days={stats.days}/></section>
    <div className="stats-pair">
      <List title="Why they failed" none="Nothing failed" rows={stats.reasons.map(item => [reasons[item.name] ?? item.name, count(item.count)])}/>
      <List title="To look at" rows={[['Suspicious', count(reports.suspicious)], ['Please check', count(reports.check)], ['Claude wrote a fix', count(fixes.claude)], ['An earlier fix worked', count(fixes.saved)], ['No fix worked', count(fixes.failed)],
        ['Fixes that worked', fixed + fixes.failed ? `${Math.round(100 * fixed / (fixed + fixes.failed))}%` : '–']]}/>
      <Table title="Banks" none="No banks yet" heads={['Bank', 'Read', 'Failed']} rows={stats.banks.map(bank => [bank.name, count(bank.made), count(bank.failed)])}/>
      <Table title="Money" none="No payments" heads={['Plan', 'Payments', 'Amount']} rows={money.plans.map(item => [plans[item.plan] ?? item.plan, count(item.payments), rupees(item.paise)])}/>
    </div>
    <Table title={`Customers (${count(stats.customers.length)})`} none="No customers yet" heads={[bot ? 'Telegram id' : 'Email', 'Plan', 'Left', 'Reports', 'Paid', bot ? 'Last report' : 'Last here']}
      rows={stats.customers.map(one => [one.who, one.plan ? plans[one.plan] ?? one.plan : '–', count(one.left), count(one.reports), rupees(one.paidPaise), one.lastAt ? time(one.lastAt) : '–'])}/>
  </>
}

function List({ title, rows, none }: { title: string, rows: [string, string][], none?: string }) {
  return <section className="stats-box"><h2>{title}</h2>{rows.length ? <dl>{rows.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl> : <p>{none}</p>}</section>
}

function Table({ title, heads, rows, none }: { title: string, heads: string[], rows: string[][], none: string }) {
  return <section className="stats-box"><h2>{title}</h2>{rows.length ? <div className="stats-scroll" tabIndex={0} role="group" aria-label={title}><table>
    <thead><tr>{heads.map(head => <th key={head} scope="col">{head}</th>)}</tr></thead>
    <tbody>{rows.map((row, index) => <tr key={index}>{row.map((cell, at) => at ? <td key={at}>{cell}</td> : <th key={at} scope="row">{cell}</th>)}</tr>)}</tbody></table></div> : <p>{none}</p>}</section>
}
