import type { ReactNode } from 'react'

// Everything the report looks at, one card each. The numbers are those of the sample PDF (an invented business), except the last card.
type Row = [label: string, value: string, bad?: boolean][]
const Facts = ({ row }: { row: Row }) => <dl>{row.map(([label, value, bad]) => <div key={label}><dt>{label}</dt><dd className={bad ? 'bad' : ''}>{value}</dd></div>)}</dl>
const List = ({ head, rows }: { head: string[], rows: string[][] }) => <table><thead><tr>{head.map(name => <th key={name}>{name}</th>)}</tr></thead><tbody>{rows.map(row => <tr key={row.join()}>{row.map((cell, i) => <td key={i}>{cell}</td>)}</tr>)}</tbody></table>

const months = [['Aug', 5.61, 5.18], ['Sep', 7.88, 8.33], ['Oct', 11.07, 5.91], ['Nov', 7.63, 8.94]] as const

const analyses: { title: string, tag: string, tone: 'good' | 'bad' | 'calm', says: string, card: ReactNode }[] = [
  { title: 'Every month’s cashflow.', tag: 'Cashflow', tone: 'good', says: '₹3,81,220 more came in than went out.', card: <>
    <div className="bars" aria-hidden="true">{months.map(([name, cameIn, out]) => <div key={name}><span><i style={{ height: `${cameIn / .1107}%` }}/><i style={{ height: `${out / .1107}%` }}/></span>{name}</div>)}</div>
    <Facts row={[['Money in', '₹32,18,300'], ['Money out', '₹28,37,080'], ['Average balance', '₹3,47,800']]}/></> },
  { title: 'Every cheque and ECS return.', tag: '2 returns', tone: 'bad', says: 'Both for insufficient funds.', card:
    <List head={['Date', 'Reason', 'Amount', 'Charge']} rows={[['16 Oct', 'Funds insufficient', '₹31,200', '₹590'], ['09 Nov', 'Funds insufficient', '₹42,600', '₹590']]}/> },
  { title: 'Every loan and EMI.', tag: '2 lenders', tone: 'calm', says: 'About ₹42,000 a month.', card:
    <List head={['Lender', 'EMI', 'Paid on', 'Total paid']} rows={[['Bajaj Finance', '₹24,000', '5th', '₹96,000'], ['Tata Capital', '₹18,000', '12th', '₹72,000']]}/> },
  { title: 'Payments that repeat.', tag: 'Recurring', tone: 'calm', says: 'Same party, same amount, month after month.', card:
    <List head={['Paid to', 'Amount', 'Pattern', 'Times']} rows={[['Northfield Supplies', '₹47,200', 'About monthly', '5'], ['Selvi K', '₹16,000', 'Monthly, 1st', '3'], ['Anbu S', '₹14,500', 'Monthly, 1st', '3']]}/> },
  { title: 'Who pays in. Who gets paid.', tag: 'Parties', tone: 'calm', says: 'The largest in October.', card:
    <List head={['Paid in', 'Amount', 'Paid out', 'Amount ']} rows={[['Kaveri Textiles', '₹2,46,450', 'Prime Dyeing Works', '₹2,05,000'], ['Sri Balaji Agencies', '₹2,06,850', 'Northfield Supplies', '₹1,29,200']]}/> },
  { title: 'Something doesn’t add up? You’ll know.', tag: 'Problem', tone: 'bad', says: 'From another invented statement: check it by hand.', card:
    <Facts row={[['Where', 'november.pdf, page 3'], ['Date', '19 Nov'], ['Should be', '₹1,25,590'], ['Printed', '₹1,25,000'], ['Gap', '₹590', true]]}/> },
]

export function Analyses() {
  return <div id="analyses">{analyses.map(({ title, tag, tone, says, card }) => <section className="analysis" key={title}>
    <h2>{title}</h2>
    <div className="card"><p><strong className={tone}>{tag}</strong>{says}</p>{card}</div>
  </section>)}
    <p className="also"><b>Also in every report</b>{['Cheque list', 'Unknown entries', 'Payment modes', 'Average balances', 'Flags to look at', 'Charts', 'Every balance check'].map(name => <span key={name}>{name}</span>)}</p>
  </div>
}
