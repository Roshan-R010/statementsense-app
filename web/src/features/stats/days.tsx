import { useState } from 'react'
import type { Stats } from '../../../../contracts/v2/types'

const short = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' })
/** A round number at or above the highest day, easy to halve. */
function top(most: number) {
  if (most <= 2) return 2
  const step = 10 ** Math.floor(Math.log10(most))
  return [1, 2, 4, 6, 8, 10].map(n => n * step).find(n => n >= most && n % 2 === 0) ?? 10 * step
}

/** Made and failed on each day, one on top of the other. */
export function Days({ days }: { days: Stats['days'] }) {
  const [on, setOn] = useState(-1)
  const high = top(Math.max(...days.map(day => day.made + day.failed)))
  const named = Math.ceil(days.length / 7) // the days written under the chart, counted back from today
  const day = days[on]
  return <div className="days">
    <p className="days-legend"><span><i className="made"/>Made</span><span><i className="failed"/>Failed</span></p>
    <div className="days-plot" aria-hidden="true" onPointerLeave={() => setOn(-1)}>
      {[high, high / 2, 0].map(line => <span key={line} className="days-line" style={{ bottom: `${100 * line / high}%` }}>{line}</span>)}
      <div className="days-area"><div className="days-bars">{days.map((item, index) => <div key={item.day} className={index === on ? 'on' : ''} onPointerEnter={() => setOn(index)} onPointerDown={() => setOn(index)}>
        {item.failed > 0 && <i className="failed" style={{ height: `${100 * item.failed / high}%` }}/>}
        {item.made > 0 && <i className="made" style={{ height: `${100 * item.made / high}%` }}/>}
        {(days.length - 1 - index) % named === 0 && <small>{short(item.day)}</small>}
      </div>)}</div>
        {day && <div className="days-tip" style={on < days.length / 2 ? { left: `${100 * (on + 1) / days.length}%` } : { right: `${100 * (days.length - on) / days.length}%` }}><b>{short(day.day)}</b><span><i className="made"/>{day.made} made</span><span><i className="failed"/>{day.failed} failed</span></div>}
      </div>
    </div>
    <div className="days-table"><table><caption>Reports each day</caption><thead><tr><th>Day</th><th>Made</th><th>Failed</th></tr></thead><tbody>{days.map(item => <tr key={item.day}><th scope="row">{short(item.day)}</th><td>{item.made}</td><td>{item.failed}</td></tr>)}</tbody></table></div>
  </div>
}
