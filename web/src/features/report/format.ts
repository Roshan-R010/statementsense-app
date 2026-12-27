import type { ReportPage } from '../../../../contracts/v2/types'

const minus = (paise: number) => paise < 0 ? '−' : ''
const whole = (paise: number) => Math.round(Math.abs(paise) / 100)
/** Whole rupees, for totals and months: ₹1,81,70,000 */
export const rupees = (paise: number | null) => paise === null ? 'Not shown' : `${whole(paise) ? minus(paise) : ''}₹${whole(paise).toLocaleString('en-IN')}`
/** The same without the sign, for tables */
export const amount = (paise: number | null) => paise === null ? 'Not shown' : rupees(paise).replace('₹', '')
/** With paise when there are paise, for single entries: 30,851.88 */
export const exact = (paise: number) => `${minus(paise)}${(Math.abs(paise) / 100).toLocaleString('en-IN', { minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 })}`
/** For the side of a chart: ₹7L, ₹1.25L, ₹50K */
export function short(paise: number) {
  const value = Math.abs(paise) / 100
  const [size, unit] = value >= 1e7 ? [1e7, 'Cr'] : value >= 1e5 ? [1e5, 'L'] : value >= 1000 ? [1000, 'K'] : [1, '']
  return value ? `${minus(paise)}₹${Number((value / size).toFixed(2))}${unit}` : '0'
}
export const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-IN')} ${n === 1 ? one : many}`
export const sum = <T,>(list: T[], of: (item: T) => number) => list.reduce((all, item) => all + of(item), 0)

const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const long = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const parts = (date: string) => date.split('-').map(Number)
export const monthYear = (date: string) => { const [year, month] = parts(date); return `${names[month - 1]} ${year}` }
export const fullDay = (date: string) => { const [year, month, day] = parts(date); return `${day} ${names[month - 1]} ${year}` }
export function period(from: string | null, to: string | null) {
  if (!from || !to) return ''
  return `${from.slice(0, 4) === to.slice(0, 4) ? fullDay(from).slice(0, -5) : fullDay(from)} to ${fullDay(to)}`
}
const ordinal = (day: number) => `${day}${day > 10 && day < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][day % 10] ?? 'th'}`

/** Days and months without the year, unless the statement is of more than one year. */
export function dates({ report, cashflow }: ReportPage) {
  const years = new Set([report.periodFrom, report.periodTo, ...cashflow.map(item => item.month)].filter(Boolean).map(item => item!.slice(0, 4)))
  const several = years.size > 1
  const month = (date: string) => { const [year, m] = parts(date); return several ? `${names[m - 1]} ’${String(year).slice(2)}` : names[m - 1] }
  return {
    month,
    day: (date: string) => several ? fullDay(date) : fullDay(date).slice(0, -5),
    /** "December runs to the 15th." */
    partMonths() {
      const said: string[] = []
      if (report.periodFrom) { const [, m, day] = parts(report.periodFrom); if (day > 1) said.push(`${long[m - 1]} starts on the ${ordinal(day)}.`) }
      if (report.periodTo) { const [year, m, day] = parts(report.periodTo); if (day < new Date(year, m, 0).getDate()) said.push(`${long[m - 1]} runs to the ${ordinal(day)}.`) }
      return said.join(' ')
    },
    /** [["May", "4, 19"], ["Jun", "3, 18"]] */
    byMonth(all: string[]) {
      const found = new Map<string, number[]>()
      for (const date of [...all].sort()) found.set(date.slice(0, 7), [...found.get(date.slice(0, 7)) ?? [], parts(date)[2]])
      return [...found].map(([key, days]) => [month(key), days.join(', ')])
    },
  }
}
export type Dates = ReturnType<typeof dates>
