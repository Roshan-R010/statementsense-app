import { LIMITS, PLANS } from '../../../../contracts/v2/types'
import { Plans, rupees, useBuying } from './plans'
import { PublicBar, Shell } from './shell'

const [single] = PLANS
/** The cheapest way to make this many reports in 30 days: one by one, or the smallest plan that covers them. */
function cheapest(reports: number) {
  const alone = single.pricePaise * reports
  const plan = PLANS.slice(1).filter(item => item.reports >= reports).sort((a, b) => a.pricePaise - b.pricePaise)[0]
  return { reports, alone, ...plan && plan.pricePaise < alone ? { buy: plan.name, pays: plan.pricePaise } : { buy: reports === 1 ? single.name : `${reports} single reports`, pays: alone } }
}
const examples = [1, 10, 18, 50, 100].map(cheapest)

export function PricingPage({ signedIn }: { signedIn: boolean }) {
  const { buy, ask } = useBuying(signedIn)
  return <Shell bar={<PublicBar signedIn={signedIn}/>}>
    <main id="main">
      <section className="pricing" aria-labelledby="page-title">
        <h1 id="page-title">Bank statement analysis pricing.</h1>
        <p className="page-text">{rupees(single.pricePaise)} for one report, up to {LIMITS.filesPerReport} statements of one bank. Nothing renews by itself.</p>
        <Plans onBuy={buy}/>
      </section>
      <section className="analysis"><h2>Which one fits?</h2>
        <div className="card fit"><table><thead><tr><th>Reports in 30 days</th><th>Cheapest</th><th>You pay</th><th>One by one</th></tr></thead>
          <tbody>{examples.map(({ reports, buy: name, pays, alone }) => <tr key={reports}><td>{reports}</td><td>{name}</td><td>{rupees(pays)}</td><td>{pays === alone ? '' : rupees(alone)}</td></tr>)}</tbody></table></div>
      </section>
      <section className="answers" aria-label="Questions about prices">
        <div><h2>What is one report?</h2><p>Up to {LIMITS.filesPerReport} statements of one bank, PDF or Excel. Two banks are two reports, {rupees(single.pricePaise * 2)}.</p></div>
        <div><h2>When do reports end?</h2><p>{single.days} days after you pay. Buy another plan before that, and its new {single.days} days also count for your unused plan reports.</p></div>
        <div><h2>What if a report fails?</h2><p>It does not count. The credit comes back.</p></div>
        <div><h2>Can I get my money back?</h2><p>Within 48 hours, if you made at most one report with a plan, or none with a single report. <a href="/refunds">Refunds</a> · <a href="/terms">Terms</a></p></div>
      </section>
      <section className="contact"><div><h2>Not sure yet?</h2></div><div className="contact-actions"><a className="gold" href="/sample-report">See a sample report</a><a href="/welcome">Upload statements</a></div></section>
    </main>
    {ask}
  </Shell>
}
