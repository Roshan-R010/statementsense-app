import { PLANS } from '../../../../contracts/v2/types'
import { rupees } from './plans'
import { PublicBar, Shell } from './shell'

export const PDF = '/report/StatementSense-sample-report.pdf'
export const sheets = [
  { id: 'overview', name: 'Overview & checks', page: 1, height: 1261, alt: 'Money in and out, two flags, and every check passed' },
  { id: 'cashflow', name: 'Cashflow', page: 2, height: 1349, alt: 'Money in, money out and average balance for each month' },
  { id: 'charts', name: 'Charts', page: 12, height: 1459, alt: 'Money in and out by month, average balance and payment modes' },
]
export const Sheets = () => <div className="sheets">{sheets.map(item => <a className="sheet" key={item.id} href={`${PDF}#page=${item.page}`} target="_blank" rel="noopener"><b>{item.name}</b><span><img src={`/report/${item.id}.webp`} alt={item.alt} width="1408" height={item.height} loading="lazy" decoding="async"/></span></a>)}</div>

// Every number here is in the sample PDF, on the page that is named
const page = (number: number) => <a className="pdf-page" href={`${PDF}#page=${number}`} target="_blank" rel="noopener">Page {number} of the PDF ↗</a>
const months = [['August', '₹5,61,050', '₹5,18,100', '₹42,950'], ['September', '₹7,88,000', '₹8,33,350', '−₹45,350'], ['October', '₹11,06,700', '₹5,91,340', '₹5,15,360'], ['November', '₹7,62,550', '₹8,94,290', '−₹1,31,740']]
const returns = [['16 Oct', '481207', '₹31,200', '₹590'], ['9 Nov', '481233', '₹42,600', '₹590']]
const loans = [['Bajaj Finance', '₹24,000', '5th', '4', '₹96,000'], ['Tata Capital', '₹18,000', '12th', '4', '₹72,000']]
const Rows = ({ head, rows }: { head: string[], rows: string[][] }) => <table><thead><tr>{head.map(name => <th key={name}>{name}</th>)}</tr></thead>
  <tbody>{rows.map(row => <tr key={row[0]}>{row.map((cell, i) => <td key={i} className={cell.startsWith('−') ? 'bad' : ''}>{cell}</td>)}</tr>)}</tbody></table>

export function SamplePage({ signedIn }: { signedIn: boolean }) {
  return <Shell bar={<PublicBar signedIn={signedIn}/>}>
    <main id="main">
      <section className="page-top"><h1>Sample bank statement analysis report.</h1>
        <p className="page-text">Meenakshi Garments, an invented business. 221 entries, August to November 2026.</p>
        <div className="page-actions"><a className="gold" href={PDF} target="_blank" rel="noopener">Open the 12-page PDF ↗</a><a className="plain" href="/welcome">Make your own · {rupees(PLANS[0].pricePaise)}</a></div>
      </section>
      <div>
        <section className="analysis"><div><h2>More came in than went out.</h2><p className="page-text">But not in September and November.</p>{page(2)}</div>
          <div className="card"><p><strong className="good">Cashflow</strong>₹32,18,300 in, ₹28,37,080 out, ₹3,81,220 left.</p><Rows head={['Month', 'In', 'Out', 'Left']} rows={months}/></div></section>
        <section className="analysis"><div><h2>Two cheques came back.</h2><p className="page-text">The ₹590 debits are the bank’s charges, not more returns.</p>{page(3)}</div>
          <div className="card"><p><strong className="bad">2 returns</strong>₹73,800 returned for insufficient funds, ₹1,180 in charges.</p><Rows head={['Date', 'Cheque', 'Amount', 'Charge']} rows={returns}/></div></section>
        <section className="analysis"><div><h2>Two lenders, ₹42,000 a month.</h2><p className="page-text">Every payment is listed with its date.</p>{page(5)}</div>
          <div className="card"><p><strong>8 payments</strong>₹1,68,000 in four months.</p><Rows head={['Lender', 'EMI', 'Paid on', 'Times', 'Total']} rows={loans}/></div></section>
        <section className="analysis"><div><h2>Every balance adds up.</h2><p className="page-text">Each entry must lead to the next. This cannot prove that a statement is genuine.</p>{page(1)}</div>
          <div className="card"><p><strong className="good">Verified</strong>221 of 221 entries checked.</p><dl><div><dt>Opening balance</dt><dd>₹1,85,000</dd></div><div><dt>Left over</dt><dd>₹3,81,220</dd></div><div><dt>Closing balance</dt><dd>₹5,66,220</dd></div></dl></div></section>
      </div>
      <section className="sample" aria-labelledby="pages-title"><div className="sample-top"><h2 id="pages-title">How it looks.</h2></div><Sheets/></section>
      <section className="contact"><div><h2>Try it with your statement.</h2></div><div className="contact-actions"><a className="gold" href="/welcome">Upload statements</a><a href="/pricing">See prices</a></div></section>
    </main>
  </Shell>
}
