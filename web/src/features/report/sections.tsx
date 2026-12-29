import { useState } from 'react'
import type { Cheque, FlagLevel, Party, PartySide, ReportPage, ReturnedPayment } from '../../../../contracts/v2/types'
import { Balance, InAndOut, Modes } from './charts'
import { amount, count, dates, exact, fullDay, monthYear, period, rupees, sum } from './format'
import type { SectionProps } from './view'

// ---------------------------------------------------------------- parts used by several sections

const Figures = ({ items }: { items: [string, string | number][] }) => <dl className="rp-figures">{items.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{typeof value === 'number' ? value.toLocaleString('en-IN') : value}</dd></div>)}</dl>

/** "n": numbers, on the right. "w": words after a number, a little further away. */
type Column = [name: string, kind: '' | 'n' | 'w', width: number]
const Table = ({ columns, small, children }: { columns: Column[], small?: boolean, children: React.ReactNode }) => <div className="rp-scroll"><table className={`rp-table ${small ? 'small' : ''}`}>
  <colgroup>{columns.map(([name, , width]) => <col key={name} style={{ width: `${width}%` }}/>)}</colgroup>
  <thead><tr>{columns.map(([name, kind]) => <th key={name} scope="col" className={kind}>{name}</th>)}</tr></thead><tbody>{children}</tbody></table></div>
const Group = ({ name, about, right, span }: { name: string, about?: string, right?: string, span: number }) => <tr className="group"><th colSpan={span} scope="colgroup"><div><span>{name}{about && <small>{about}</small>}</span>{right && <b>{right}</b>}</div></th></tr>
const Balanced = ({ value }: { value: number | null }) => <td className={`n ${value !== null && value < 0 ? 'minus' : ''}`}>{value === null ? '' : amount(value)}</td>
const None = ({ children }: { children: React.ReactNode }) => <p className="rp-none">{children}</p>
const ShowAll = ({ onClick, children }: { onClick: () => void, children: React.ReactNode }) => <button className="rp-more" onClick={onClick}>{children}</button>

// ---------------------------------------------------------------- Summary

const levels: Record<FlagLevel, string> = { high: 'High', watch: 'Watch', info: 'Note' }
const links = { cashflow: 'Cashflow', returns: 'Returns', loans: 'Loans', parties: 'Parties', unknown: 'Unknown entries' }

/** Green: all adds up. Yellow: check it by hand. Red: the statement's own numbers are wrong. */
function Verdict({ page: { report: { problem, files }, checks } }: { page: ReportPage }) {
  const [shown, setShown] = useState(false)
  const kind = problem?.kind ?? 'ok'
  return <div className={`rp-verdict ${kind}`}>
    <div className="rp-verdict-line"><strong>{problem?.missing ? 'Missing' : { ok: 'Verified', check: 'Check', suspicious: 'Problem' }[kind]}</strong>
      <span>{problem ? <>{!problem.missing && <b>{kind === 'suspicious' ? 'Check this statement by hand before you trust it.' : 'Please check this by hand.'}</b>} {problem.long || problem.short}</>
        : `Every balance and total in ${files.length > 1 ? 'these statements' : 'this statement'} adds up.`}</span>
      <button aria-expanded={shown} onClick={() => setShown(!shown)}>{shown ? 'Hide' : problem ? 'Show details' : `Show ${count(checks.length, 'check')}`}</button></div>
    {shown && <div className="rp-verdict-more">
      {problem && problem.places.length > 0 && <Table columns={[['Where', '', 24], ['Date', '', 13], ['Entry', '', 27], ['Should be', 'n', 13], ['Printed', 'n', 13], ['Gap', 'n', 10]]}>{problem.places.map((place, i) => <tr key={i}>
        <td>{place.fileName}, {/\.xlsx?$/i.test(place.fileName) ? 'row' : 'page'} {place.page}</td><td>{fullDay(place.date)}</td><td>{place.description}</td><td className="n">{exact(place.shouldBe)}</td><td className="n">{place.printed === null ? 'Not readable' : exact(place.printed)}</td><td className="n">{place.gap === null ? '' : exact(place.gap)}</td></tr>)}</Table>}
      {problem && problem.entries > problem.places.length && problem.places.length > 0 && <p>The first {problem.places.length} of {problem.entries} are listed.</p>}
      <ul>{checks.map((check, i) => <li key={i} className={check.ok ? '' : 'wrong'}><b>{check.ok ? 'OK' : 'Check'}</b><span>{check.name}{check.detail && <small>{check.detail}</small>}</span></li>)}</ul>
    </div>}
  </div>
}

export function Summary({ page, details, filled, open }: SectionProps) {
  const { overview, cashflow } = page
  return <>
    <Verdict page={page}/>
    <Figures items={[[`Money in, ${count(sum(cashflow, item => item.entriesIn), 'entry', 'entries')}`, rupees(overview.moneyIn)], [`Money out, ${count(sum(cashflow, item => item.entriesOut), 'entry', 'entries')}`, rupees(overview.moneyOut)],
      ['Net cashflow', rupees(overview.net)], ['Average balance', rupees(overview.averageBalance)]]}/>
    <h2>Flags</h2>
    {overview.worthALook.length ? <ul className="rp-flags">{overview.worthALook.map(({ level, text, section }, i) => <li key={i} className={level}><strong>{levels[level]}</strong><span>{text}</span>{section && filled.includes(section) && <button onClick={() => open(section)}>{links[section]}</button>}</li>)}</ul> : <None>Nothing unusual found.</None>}
    <h2>{details.statements.length > 1 ? 'Statements' : 'Statement'}</h2>
    <Table columns={[['Bank', '', 20], ['Account', '', 14], ['Period', '', 26], ['Opening', 'n', 13], ['Closing', 'n', 14], ['Entries', 'n', 13]]}>{details.statements.map((item, i) => <tr key={i}>
      <td>{item.bank}</td><td>{item.accountEnds ? `Ending ${item.accountEnds}` : 'Not shown'}</td><td>{period(item.periodFrom, item.periodTo) || 'Not shown'}</td><td className="n">{amount(item.openingBalance)}</td><td className="n">{amount(item.closingBalance)}</td><td className="n">{item.entries.toLocaleString('en-IN')}</td></tr>)}</Table>
  </>
}

// ---------------------------------------------------------------- Cashflow

type MonthRow = Omit<ReportPage['cashflow'][number], 'month' | 'returns'> & { returns: number | null }
function together(months: ReportPage['cashflow'], share = 1): MonthRow {
  const known = months.filter(item => item.averageBalance !== null)
  const all = (of: (item: ReportPage['cashflow'][number]) => number) => Math.round(sum(months, of) / share)
  return { moneyIn: all(item => item.moneyIn), moneyOut: all(item => item.moneyOut), entriesIn: all(item => item.entriesIn), entriesOut: all(item => item.entriesOut),
    averageBalance: known.length ? Math.round(sum(known, item => item.averageBalance!) / known.length) : null, returns: share === 1 ? all(item => item.returns) : null }
}

export function Cashflow({ page }: SectionProps) {
  const { overview, cashflow } = page
  const row = (name: string, item: MonthRow, kind = '') => <tr key={name} className={kind}><td>{name}</td><td className="n">{amount(item.moneyIn)}</td><td className="n">{amount(item.moneyOut)}</td><Balanced value={item.moneyIn - item.moneyOut}/><Balanced value={item.averageBalance}/>
    <td className="n">{item.entriesIn.toLocaleString('en-IN')}</td><td className="n">{item.entriesOut.toLocaleString('en-IN')}</td><td className={`n ${kind ? '' : item.returns ? 'returned' : 'nil'}`}>{item.returns}</td></tr>
  const given = cashflow.filter(item => !item.noStatement), left = cashflow.filter(item => item.noStatement).map(item => monthYear(item.month))
  const recent = [3, 6, 9, 12].filter(n => n < cashflow.length)
  return <>
    <Figures items={[['Money in', rupees(overview.moneyIn)], ['Money out', rupees(overview.moneyOut)], ['Net cashflow', rupees(overview.net)], ['Average balance', rupees(overview.averageBalance)]]}/>
    <Table columns={[['Month', '', 16], ['Money in', 'n', 13], ['Money out', 'n', 13], ['Net', 'n', 13], ['Avg balance', 'n', 13], ['Entries in', 'n', 10.5], ['Entries out', 'n', 12], ['Returns', 'n', 9.5]]}>
      {cashflow.map(item => item.noStatement ? <tr key={item.month}><td>{monthYear(item.month)}</td><td colSpan={7} className="nil">No statement given</td></tr> : row(monthYear(item.month), item))}
      {cashflow.length > 0 && row('Total', { ...together(cashflow), averageBalance: overview.averageBalance }, 'total')}
      {cashflow.length > 1 && row('Monthly average', together(cashflow, given.length), 'plain')}
      {recent.length > 0 && <Group name="Recent months" span={8}/>}
      {recent.map(n => row(`Last ${n} months`, together(cashflow.slice(-n)), 'plain'))}
    </Table>
    <p className="rp-foot">Average balance is the average of each day’s closing balance. {dates(page).partMonths()}{left.length > 0 && ` The averages leave out ${left.join(', ')}: no statement was given.`}</p>
  </>
}

// ---------------------------------------------------------------- Returns

const kinds: [ReturnedPayment['kind'], string][] = [['funds', 'Insufficient funds'], ['technical', 'Technical reasons'], ['unknown', 'Reason not stated']]
const deposited = (item: ReturnedPayment) => item.direction.startsWith('Deposited')
export function Returns({ page, details: { returns, sentBack }, old }: SectionProps) {
  const { day } = dates(page)
  const charges = sum(returns, item => item.charge)
  const onlyCharge = returns.filter(item => item.amount === null && item.charge > 0)
  return <>
    <Figures items={[['Returns', returns.length], ['Amount returned', rupees(sum(returns, item => item.amount ?? 0))], ...(old ? [] : [['Return charges', rupees(charges)] as [string, string]])]}/>
    {returns.length ? <Table columns={[['Date', '', 14], ['Amount', 'n', 14], ['Balance after', 'n', 16], ['Reason', 'w', 24], ['Bank’s words', '', 32]]}>{kinds.map(([kind, name]) => {
      const list = returns.filter(item => item.kind === kind)
      const total = sum(list, item => item.amount ?? 0)
      return list.length > 0 && [<Group key={kind} name={name} about={count(list.length, 'return')} right={total ? rupees(total) : ''} span={5}/>, ...list.map((item, i) => <tr key={kind + i}>
        <td>{day(item.date)}</td><td className="n">{item.amount === null ? 'Not shown' : <b>{exact(item.amount)}</b>}</td><Balanced value={item.balance}/><td className="w">{item.reason || 'Not stated'}</td>
        <td>{item.bankWords}{(item.chequeNo || deposited(item)) && <small>{[item.chequeNo && `Cheque ${item.chequeNo}`, deposited(item) && 'deposited by the borrower'].filter(Boolean).join(', ')}</small>}</td></tr>)]
    })}</Table> : <None>No cheque or ECS payment came back.</None>}
    {onlyCharge.map((item, i) => <p key={i} className="rp-foot">For the {day(item.date)} return, the statement shows only the {rupees(item.charge)} return charge.{item.countedIn !== item.date.slice(0, 7) && ` The payment came back in ${monthYear(item.countedIn)}.`}</p>)}
    {sentBack.length > 0 && <><h2>Transfers sent back</h2><p className="rp-under">NEFT, IMPS and other transfers that were reversed. They are not counted as returns.</p>
      <Table columns={[['Date', '', 14], ['Money in', 'n', 14], ['Money out', 'n', 16], ['Reason', 'w', 24], ['Bank’s words', '', 32]]}>{sentBack.map((item, i) => <tr key={i}><td>{day(item.date)}</td><td className="n plus">{item.moneyIn ? exact(item.moneyIn) : ''}</td><td className="n"><b>{item.moneyOut ? exact(item.moneyOut) : ''}</b></td><td className="w">{item.reason || 'Not stated'}</td><td>{item.bankWords}</td></tr>)}</Table></>}
  </>
}

// ---------------------------------------------------------------- Recurring

const FIRST_PARTIES = 25
export function Recurring({ page, details: { recurring } }: SectionProps) {
  const [all, setAll] = useState(false)
  const { byMonth, day } = dates(page)
  if (!recurring.length) return <None>No party was paid 3 times or more.</None>
  return <>
    <Figures items={[['Total paid', rupees(sum(recurring, item => item.total))], ['Payments', sum(recurring, item => item.payments)], ['Parties', recurring.length]]}/>
    <div className="rp-parties">{recurring.slice(0, all ? undefined : FIRST_PARTIES).map((item, i) => <details key={i} open={i === 0}>
      <summary><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg><strong>{item.party}</strong><span>{count(item.payments, 'payment')}</span><b>{rupees(item.total)}</b></summary>
      <div className="rp-times">{item.lines.map((line, n) => <div key={n}>
        <strong>{line.amount === null ? 'Different amounts' : `₹${exact(line.amount)}`}{line.amount === null && <small>{rupees(line.total)} in all</small>}</strong><span>{count(line.payments, 'time')}</span><span>{line.pattern}{line.about && <small>{line.about}</small>}</span>
        <p>{byMonth(line.dates).map(([month, days]) => <span key={month}>{month} <i>{days}</i></span>)}{line.others.length > 0 && <small>Of these: {line.others.map(other => `₹${exact(other.amount)} on ${day(other.date)}`).join(', ')}</small>}</p></div>)}</div>
    </details>)}</div>
    {!all && recurring.length > FIRST_PARTIES && <ShowAll onClick={() => setAll(true)}>Show all {recurring.length} parties</ShowAll>}
  </>
}

// ---------------------------------------------------------------- Loans

export function Loans({ page, details: { loans }, old }: SectionProps) {
  const { day } = dates(page)
  if (!loans.length) return <None>No loan payments found.</None>
  const emis = sum(loans.filter(item => item.payments), item => item.emi ?? 0)
  const received = sum(loans, item => item.received)
  return <>
    <Figures items={[['Total paid', rupees(sum(loans, item => item.paid))], ...(emis ? [['Usual EMIs, per month', rupees(emis)] as [string, string]] : []), ['Payments', sum(loans, item => item.payments)], ...(received ? [['Received from lenders', rupees(received)] as [string, string]] : [])]}/>
    <Table columns={[['Date', '', 18], ['Paid', 'n', 19], ['Received', 'n', 20.5], ['Details', 'w', 42.5]]}>{loans.map((loan, i) => [
      <Group key={i} name={loan.lender} about={loan.about} span={4} right={[loan.paid && `Paid ${rupees(loan.paid)}`, loan.received && `Received ${rupees(loan.received)}`].filter(Boolean).join(', ')}/>,
      ...loan.entries.map((item, n) => <tr key={`${i} ${n}`}><td>{day(item.date)}</td><td className="n"><b>{item.paid ? exact(item.paid) : ''}</b></td><td className="n plus">{item.received ? exact(item.received) : ''}</td><td className="w">{item.what}</td></tr>)])}</Table>
    {old && <p className="rp-foot">This older report has only the totals here. The PDF lists every payment.</p>}
  </>
}

// ---------------------------------------------------------------- Parties

const FIRST_ROWS = 9
function Side({ name, side, none }: { name: string, side: PartySide, none: string }) {
  const [all, setAll] = useState(false)
  const cut = !all && side.rows.length > FIRST_ROWS + 1
  const rows = cut ? side.rows.slice(0, FIRST_ROWS) : side.rows
  const others = [...cut ? side.rows.slice(FIRST_ROWS) : [], ...side.rest ? [side.rest] : []]
  const row = (item: Party, kind = '') => <tr key={kind + item.name} className={kind}><td>{item.name}</td><td className="n">{amount(item.amount)}</td><td className="n">{item.entries.toLocaleString('en-IN')}</td></tr>
  return <section><h2>{name}</h2>{side.entries ? <Table small columns={[['Party', '', 56], ['Amount', 'n', 24], ['Entries', 'n', 20]]}>
    {row({ name: 'Total', amount: side.total, entries: side.entries }, 'total')}
    {rows.map((item, i) => <tr key={i}><td>{item.name}</td><td className="n">{amount(item.amount)}</td><td className="n">{item.entries.toLocaleString('en-IN')}</td></tr>)}
    {others.length > 0 && row({ name: 'Other parties', amount: sum(others, item => item.amount), entries: sum(others, item => item.entries) }, 'others')}</Table> : <None>{none}</None>}
    {cut && <ShowAll onClick={() => setAll(true)}>Show {side.rows.length - FIRST_ROWS} more parties</ShowAll>}</section>
}
export function Parties({ page, details: { partiesByMonth }, old }: SectionProps) {
  const [chosen, setChosen] = useState(0)
  const { month } = dates(page)
  const whole = (rows: Party[], total: number): PartySide => {
    const small = rows.filter(item => item.name.startsWith('Txn total')), named = rows.filter(item => !small.includes(item))
    return { total, entries: sum(rows, item => item.entries), rows: named, rest: small[0] ?? null }
  }
  const shown = old ? { month: '', moneyIn: whole(page.parties.paidIn, page.overview.moneyIn), moneyOut: whole(page.parties.paidOut, page.overview.moneyOut) } : partiesByMonth[chosen]
  if (!shown) return <None>The statement has no entries.</None>
  return <>
    {!old && <div className="rp-months" role="group" aria-label="Month">{partiesByMonth.map((item, i) => <button key={item.month} aria-pressed={i === chosen} onClick={() => setChosen(i)}>{month(item.month)}</button>)}</div>}
    <div className="rp-two" key={shown.month}><Side name="Received from" side={shown.moneyIn} none="No money came in this month."/><Side name="Paid to" side={shown.moneyOut} none="No money went out this month."/></div>
    {old && <p className="rp-foot">This older report has only the whole period, and at most 50 parties on each side.</p>}
  </>
}

// ---------------------------------------------------------------- Unknown entries

const FIRST_ENTRIES = 50
export function Unknown({ page, details: { unknown } }: SectionProps) {
  const [all, setAll] = useState(false)
  const { day } = dates(page)
  if (!unknown.entries) return <None>The bank names the party of every entry.</None>
  const { listed } = unknown
  const months = [...new Set(listed.slice(0, all ? undefined : FIRST_ENTRIES).map(item => item.date.slice(0, 7)))]
  return <>
    <Figures items={[['Money in', rupees(unknown.moneyIn)], ['Money out', rupees(unknown.moneyOut)], ['Entries', unknown.entries]]}/>
    {listed.length > 0 && <Table columns={[['Date', '', 16], ['Money in', 'n', 19.5], ['Money out', 'n', 18.5], ['Bank’s words', 'w', 46]]}>{months.map(key => {
      const list = listed.filter(item => item.date.startsWith(key)) // whole months, so that each total fits its rows
      const [into, out] = [sum(list, item => item.moneyIn), sum(list, item => item.moneyOut)]
      return [<Group key={key} name={monthYear(key)} right={[into && `In ${rupees(into)}`, out && `${into ? 'out' : 'Out'} ${rupees(out)}`].filter(Boolean).join(', ')} span={4}/>,
        ...list.map((item, i) => <tr key={key + i}><td>{day(item.date)}</td><td className="n plus">{item.moneyIn ? exact(item.moneyIn) : ''}</td><td className="n"><b>{item.moneyOut ? exact(item.moneyOut) : ''}</b></td><td className="w">{item.bankWords}</td></tr>)]
    })}</Table>}
    {!all && listed.some(item => !months.includes(item.date.slice(0, 7))) && <ShowAll onClick={() => setAll(true)}>Show all {listed.length} entries</ShowAll>}
    {unknown.smallEntries > 0 && <p className="rp-foot">{listed.length ? 'Not listed: ' : ''}{count(unknown.smallEntries, 'entry', 'entries')} under ₹10,000, {rupees(unknown.smallTotal)} in all.</p>}
  </>
}

// ---------------------------------------------------------------- Cheques

const FIRST_CHEQUES = 10
function ChequeRows({ name, list, day }: { name: string, list: Cheque[], day: (date: string) => string }) {
  const [all, setAll] = useState(false)
  const cut = !all && list.length > FIRST_CHEQUES + 2
  if (!list.length) return null
  return <><Group name={name} right={rupees(sum(list, item => item.amount))} span={4}/>
    {(cut ? list.slice(0, FIRST_CHEQUES) : list).map((item, i) => <tr key={i}><td>{day(item.date)}</td><td>{item.chequeNo || 'Not shown'}</td><td className="n"><b>{exact(item.amount)}</b></td><td className="w">{item.party || 'Unknown'}</td></tr>)}
    {cut && <tr className="more"><td colSpan={4}><ShowAll onClick={() => setAll(true)}>Show all {list.length} cheques</ShowAll></td></tr>}</>
}
export function Cheques({ page, details: { cheques: { issued, deposited, returned } } }: SectionProps) {
  const { day } = dates(page)
  if (!issued.length && !deposited.length && !returned.length) return <None>No cheques in this statement.</None>
  return <>
    <Figures items={[['Cheques issued', issued.length], ['Total issued', rupees(sum(issued, item => item.amount))], ...(deposited.length ? [['Cheques deposited', deposited.length], ['Total deposited', rupees(sum(deposited, item => item.amount))]] as [string, string | number][] : [])]}/>
    <Table columns={[['Date', '', 18.5], ['Cheque no', '', 19], ['Amount', 'n', 20], ['Party', 'w', 42.5]]}>
      <ChequeRows name="Cheques issued" list={issued} day={day}/><ChequeRows name="Cheques deposited" list={deposited} day={day}/><ChequeRows name="Cheques returned" list={returned} day={day}/></Table>
  </>
}

// ---------------------------------------------------------------- Charts

export function Charts({ page, details: { modes }, old }: SectionProps) {
  const at = dates(page)
  if (!page.cashflow.length) return <None>The statement has no entries.</None>
  return <>
    <div className="rp-chart-head"><h2>Money in and out by month</h2><p><span><i className="in"/>Money in</span><span><i className="out"/>Money out</span></p></div>
    <InAndOut months={page.cashflow} dates={at}/>
    <h2 className="rp-chart-title">Average balance by month</h2>
    <Balance months={page.cashflow} dates={at}/>
    {!old && <div className="rp-two modes"><section><h2>Money in by payment mode</h2><Modes shares={modes.moneyIn} side="in"/></section><section><h2>Money out by payment mode</h2><Modes shares={modes.moneyOut} side="out"/></section></div>}
  </>
}
