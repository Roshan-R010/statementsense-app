import type { ModeShare, ReportPage } from '../../../../contracts/v2/types'
import { rupees, short, sum, type Dates } from './format'

/** The next round step: 6,33,680 -> 7,00,000 */
function round(step: number) {
  const size = 10 ** Math.floor(Math.log10(Math.max(step, 100)))
  return ([1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 7, 8, 10].find(item => item * size >= step) ?? 10) * size
}
function scale(values: number[], lines: number) {
  const high = Math.max(0, ...values), low = Math.min(0, ...values)
  const step = round((high - low) / lines)
  const top = Math.max(1, Math.ceil(high / step)), bottom = Math.floor(low / step)
  const ticks = Array.from({ length: top - bottom + 1 }, (_, i) => (bottom + i) * step)
  return { ticks, at: (value: number) => (value - bottom * step) / ((top - bottom) * step) * 100 }
}
type Months = ReportPage['cashflow']
const Lines = ({ ticks, at }: ReturnType<typeof scale>) => <>{ticks.map(tick => <div key={tick} className={`rp-line ${tick === 0 ? 'zero' : ''}`} style={{ bottom: `${at(tick)}%` }}><span>{short(tick)}</span></div>)}</>
/** With many months only some get a name. */
const Names = ({ months, dates }: { months: Months, dates: Dates }) => {
  const every = Math.ceil(months.length / 13)
  return <div className={`rp-chart-months ${months.length > 6 ? 'many' : ''}`}>{months.map((item, i) => <span key={item.month}>{i % every === 0 ? dates.month(item.month) : ''}</span>)}</div>
}

export function InAndOut({ months, dates }: { months: Months, dates: Dates }) {
  const axis = scale(months.flatMap(item => [item.moneyIn, item.moneyOut]), 5)
  return <div className="rp-chart"><div className="rp-plot bars"><Lines {...axis}/><div className="rp-bars">{months.map(item =>
    <div key={item.month} title={`${dates.month(item.month)}: in ${rupees(item.moneyIn)}, out ${rupees(item.moneyOut)}`}><i className="in" style={{ height: `${axis.at(item.moneyIn)}%` }}/><i className="out" style={{ height: `${axis.at(item.moneyOut)}%` }}/></div>)}</div></div>
    <Names months={months} dates={dates}/></div>
}

export function Balance({ months, dates }: { months: Months, dates: Dates }) {
  const known = months.map((item, i) => ({ month: item.month, value: item.averageBalance, x: (i + .5) / months.length * 100 })).filter((item): item is { month: string, value: number, x: number } => item.value !== null)
  if (!known.length) return <p className="rp-none">The statement prints no balances.</p>
  const axis = scale(known.map(item => item.value), 2)
  const highest = known.reduce((best, item, i) => item.value > known[best].value ? i : best, 0)
  // The first, the highest and the last are written out, unless they would touch
  const named = [0, known.length - 1].filter(i => i === highest || Math.abs(known[i].x - known[highest].x) > 10).concat(highest)
  return <div className="rp-chart"><div className="rp-plot line"><Lines {...axis}/>
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polyline points={known.map(item => `${item.x},${100 - axis.at(item.value)}`).join(' ')}/></svg>
    {known.map((item, i) => {
      const under = i !== highest && (known[i + 1] ?? known[i - 1])?.value > item.value
      return <span key={item.month} className="rp-dot" style={{ left: `${item.x}%`, bottom: `${axis.at(item.value)}%` }} title={`${dates.month(item.month)}: ${rupees(item.value)}`}>{named.includes(i) && <b className={under ? 'under' : ''} style={{ '--x': `${item.x}%` } as React.CSSProperties}>{rupees(item.value)}</b>}</span>
    })}</div>
    <Names months={months} dates={dates}/></div>
}

/** The five largest, and the rest together. */
export function Modes({ shares, side }: { shares: ModeShare[], side: 'in' | 'out' }) {
  const own = shares.filter(item => item.mode && item.mode !== 'Other')
  const top = own.slice(0, own.length === shares.length && own.length <= 6 ? 6 : 5)
  const rest = shares.filter(item => !top.includes(item))
  const rows = [...top, ...rest.length ? [{ mode: 'Other', percent: sum(rest, item => item.percent), amount: sum(rest, item => item.amount) }] : []]
  if (!rows.length) return <p className="rp-none">{side === 'in' ? 'No money came in.' : 'No money went out.'}</p>
  return <div className="rp-modes">{rows.map(item => <div key={item.mode} title={rupees(item.amount)}><span>{item.mode}</span><i><b className={side} style={{ width: `${item.percent}%` }}/></i><strong>{item.percent.toFixed(1)}%</strong></div>)}</div>
}
