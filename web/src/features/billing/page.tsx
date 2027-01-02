import { useCallback, useEffect, useRef, useState } from 'react'
import { backend, creditsChanged, problemOf, useLoaded } from '../../backend'
import { LoadError } from '../../components/ErrorPage'
import { LIMITS, PLANS, type Page, type Payment, type PaymentStatus, type PlanId } from '../../../../contracts/v2/types'
import { keep, kept } from '../upload/kept'
import './billing.css'

const rupees = (paise: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: paise % 100 ? 2 : 0 }).format(paise / 100)
const count = (n: number) => new Intl.NumberFormat('en-IN').format(n)
const credits = (n: number) => `${count(n)} ${n === 1 ? 'credit' : 'credits'}`
const nameOf = (id: PlanId) => PLANS.find(plan => plan.id === id)?.name
const day = (time: string) => new Date(time).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })

const statusText: Record<PaymentStatus, string> = { pending: 'Waiting', paid: 'Paid', failed: 'Failed', cancelled: 'Cancelled', refunded: 'Refunded' }
// Shown when Razorpay sends the person back to /billing?payment=<id>
const results: Record<PaymentStatus, { title: string, text: string }> = {
  pending: { title: 'Checking your payment', text: 'This can take a minute. Your credits appear here as soon as it is confirmed. Please do not pay again.' },
  paid: { title: 'Payment received', text: 'Your credits have been added.' },
  failed: { title: 'Payment failed', text: 'No credits were added. If money left your account, your bank normally returns it.' },
  cancelled: { title: 'Payment not completed', text: 'You have not been charged. You can try again.' },
  refunded: { title: 'Payment refunded', text: 'The money was sent back to you.' },
}
const planAsked = () => PLANS.find(plan => plan.id === new URLSearchParams(window.location.search).get('plan'))?.id // chosen on the landing page
const paymentId = () => new URLSearchParams(window.location.search).get('payment')

export default function BillingPage() {
  const person = useLoaded('account', () => backend.account())
  const first = useLoaded('payments', () => backend.payments())
  const [returned] = useState(paymentId)
  const back = useLoaded(returned && `payment ${returned}`, () => backend.payment(returned!), item => item.status === 'pending')
  const [more, setMore] = useState<Page<Payment> | null>(null)
  const [wanted] = useState(planAsked)
  const [waiting, setWaiting] = useState(0) // files chosen already, kept in this browser
  useEffect(() => { void kept().then(before => setWaiting(before?.files.length ?? 0)) }, [])
  const [busy, setBusy] = useState<PlanId | 'more' | ''>('')
  const [singles, setSingles] = useState(1) // how many single reports to buy. 0: the box is empty
  const [problem, setProblem] = useState('')
  const [moreProblem, setMoreProblem] = useState('')
  // The same key when trying the same again, so nobody pays twice
  const request = useRef<{ plan?: PlanId, many?: number, key: string }>({ key: '' })
  const list = [...first.value?.items ?? [], ...more?.items ?? []]
  const next = more ? more.nextCursor : first.value?.nextCursor
  const status = back.value?.status
  const { reload: reloadPerson } = person
  const { reload: reloadPayments } = first
  useEffect(() => { if (status && status !== 'pending') { reloadPerson(); reloadPayments(); setMore(null); creditsChanged() } }, [status, reloadPerson, reloadPayments])

  // Back from Razorpay without paying: browsers show the page as it was left, with the button still off
  useEffect(() => {
    const shown = (event: PageTransitionEvent) => { if (event.persisted) { setBusy(''); request.current = { key: '' }; reloadPerson(); reloadPayments() } }
    window.addEventListener('pageshow', shown)
    return () => window.removeEventListener('pageshow', shown)
  }, [reloadPerson, reloadPayments])

  async function pay(plan: PlanId) {
    const many = plan === 'single' ? singles : 1
    if (busy || !many) return
    setBusy(plan); setProblem('')
    if (request.current.plan !== plan || request.current.many !== many) request.current = { plan, many, key: crypto.randomUUID() }
    try { window.location.assign((await backend.startPayment(plan, request.current.key, many)).checkoutUrl) }
    catch (e) { setProblem(problemOf(e).message); setBusy('') }
  }
  /** Paid: the report of the files that were waiting starts by itself. */
  async function make() {
    const before = await kept()
    if (before) await keep({ ...before, start: true })
    window.location.assign('/')
  }
  async function showMore() {
    if (!next || busy) return
    setBusy('more'); setMoreProblem('')
    try { const page = await backend.payments(next); setMore({ items: [...more?.items ?? [], ...page.items], nextCursor: page.nextCursor }) }
    catch (e) { setMoreProblem(problemOf(e).message) } finally { setBusy('') }
  }
  const running = person.value?.plan
  const unused = person.value?.singles
  const failed = person.error || first.error
  const again = useCallback(() => { reloadPerson(); reloadPayments() }, [reloadPerson, reloadPayments])

  return <section className="content-screen billing-screen" aria-labelledby="billing-title">
    <p className="page-name">Billing</p>
    {!failed && (!person.value || !first.value) ? <p className="loading-note" id="billing-title" role="status">Loading your credits and payments…</p>
      : failed || !person.value ? <LoadError problem={failed!} also="Your credits are safe." again={again}/>
      : <>
        {status && <div className={`state-panel payment-result status-${status}`} role="status"><strong>{results[status].title}</strong><p>{results[status].text}</p>{status === 'paid' && <button className="green-button" onClick={make}>{waiting ? 'Generate your report' : 'Make a report'}</button>}</div>}
        {back.error && back.error.code !== 'NOT_FOUND' && <div className="state-panel" role="alert"><strong>We could not check your payment</strong><p>Please do not pay again yet. {back.error.message}</p><button className="outline-button" onClick={back.reload}>Check again</button></div>}
        <div className="billing-top">
          <div className="billing-balance"><h1 id="billing-title">{credits(person.value.credits.available)} left</h1><p>1 credit = 1 report</p>{waiting > 0 && person.value.credits.available === 0 && <p><b>Your {waiting === 1 ? 'statement is' : `${waiting} statements are`} ready.</b> Choose a plan to get the report.</p>}{running && <p><b>{nameOf(running.id)}</b>: {credits(running.left)} until {day(running.endsAt)}</p>}{unused && <p><b>{unused.left === 1 ? 'Single report' : 'Single reports'}</b>: {credits(unused.left)}{unused.left > 1 ? ', the first to end on' : ' until'} {day(unused.endsAt)}</p>}{person.value.credits.held > 0 && <p>{credits(person.value.credits.held)} more on hold for a report being made.</p>}</div>
        </div>
        <ul className="plan-list">{PLANS.map(plan => { const many = plan.id === 'single' ? singles || 1 : 1; const reports = plan.reports * many; return <li key={plan.id} className={plan.id === wanted ? 'wanted' : ''}>
          <h2>{plan.name}{plan.id === 'pro' && <em>★ Popular</em>}</h2>
          <p className="plan-price">{rupees(plan.pricePaise * many)}</p>
          <p>{count(reports)} {reports === 1 ? 'report' : 'reports'} · {plan.days} days</p>
          <div className="plan-buy">{plan.id === 'single' && <div className="how-many" role="group" aria-label="How many reports">
            <button type="button" aria-label="One less" disabled={busy !== '' || singles <= 1} onClick={() => setSingles(singles - 1)}>−</button>
            <input inputMode="numeric" aria-label="Number of reports" value={singles || ''} disabled={busy !== ''} onFocus={event => event.target.select()} onBlur={() => setSingles(singles || 1)}
              onChange={event => setSingles(Math.min(Number(event.target.value.replace(/\D/g, '')), LIMITS.singlesAtOnce))}/>
            <button type="button" aria-label="One more" disabled={busy !== '' || singles >= LIMITS.singlesAtOnce} onClick={() => setSingles(singles + 1)}>+</button>
          </div>}<button type="button" className={plan.id === (wanted ?? 'pro') ? 'green-button' : 'outline-button'} aria-label={`Buy ${plan.name}`} autoFocus={plan.id === wanted} disabled={busy !== '' || (plan.id === 'single' && !singles)} onClick={() => pay(plan.id)}>{busy === plan.id ? 'Opening…' : 'Buy'}</button></div>
        </li> })}</ul>
        {problem && <p className="error buy-problem" role="alert">{problem}</p>}
        {running && <p className="plan-note">Buying a plan now starts a new 30 days{running.left > 0 && `, and your ${count(running.left)} unused ${running.left === 1 ? 'credit moves' : 'credits move'} into it`}.</p>}
        <h2 className="payments-title">Past payments</h2>
        {list.length === 0 ? <p className="no-payments">No payments yet</p>
          : <ul className="payment-list">{list.map(item => <li key={item.id}><time dateTime={item.createdAt}>{day(item.createdAt)}</time><span>{item.plan && item.plan !== 'single' ? `${nameOf(item.plan)} · ${credits(item.credits)}` : credits(item.credits)}</span>{item.status !== 'paid' && <span className={`status-pill status-${item.status}`}>{statusText[item.status]}</span>}<strong>{rupees(item.amountPaise)}</strong></li>)}</ul>}
        {next && <button className="outline-button" disabled={busy !== ''} onClick={showMore}>Show more</button>}
        <p className="plan-note">Payment problem? <a href="/support">Get help</a></p>
        {moreProblem && <p className="error" role="alert">{moreProblem}</p>}
      </>}
  </section>
}
