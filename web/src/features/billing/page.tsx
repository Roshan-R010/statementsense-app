import { useCallback, useEffect, useRef, useState } from 'react'
import { backend, creditsChanged, problemOf, useLoaded } from '../../backend'
import { LoadError } from '../../components/ErrorPage'
import { LIMITS, type Page, type Payment, type PaymentStatus } from '../../../../contracts/v2/types'
import './billing.css'

const rupees = (paise: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: paise % 100 ? 2 : 0 }).format(paise / 100)
const credits = (count: number) => `${count} ${count === 1 ? 'credit' : 'credits'}`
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
const paymentId = () => new URLSearchParams(window.location.search).get('payment')

export default function BillingPage() {
  const person = useLoaded('account', () => backend.account())
  const first = useLoaded('payments', () => backend.payments())
  const [returned] = useState(paymentId)
  const back = useLoaded(returned && `payment ${returned}`, () => backend.payment(returned!), item => item.status === 'pending')
  const [more, setMore] = useState<Page<Payment> | null>(null)
  const [amount, setAmount] = useState('1')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const [moreProblem, setMoreProblem] = useState('')
  // The same key when trying the same amount again, so nobody pays twice
  const request = useRef({ count: 0, key: '' })
  const count = /^\d+$/.test(amount) ? Number(amount) : 0
  const valid = count >= 1 && count <= LIMITS.creditsPerPayment
  const list = [...first.value?.items ?? [], ...more?.items ?? []]
  const next = more ? more.nextCursor : first.value?.nextCursor
  const status = back.value?.status
  const { reload: reloadPerson } = person
  const { reload: reloadPayments } = first
  useEffect(() => { if (status && status !== 'pending') { reloadPerson(); reloadPayments(); setMore(null); creditsChanged() } }, [status, reloadPerson, reloadPayments])

  // Back from Razorpay without paying: browsers show the page as it was left, with the button still off
  useEffect(() => {
    const shown = (event: PageTransitionEvent) => { if (event.persisted) { setBusy(false); request.current = { count: 0, key: '' }; reloadPerson(); reloadPayments() } }
    window.addEventListener('pageshow', shown)
    return () => window.removeEventListener('pageshow', shown)
  }, [reloadPerson, reloadPayments])

  function change(value: string) { setAmount(value); setProblem('') }
  async function pay() {
    if (!valid || busy) return
    setBusy(true); setProblem('')
    if (request.current.count !== count) request.current = { count, key: crypto.randomUUID() }
    try { window.location.assign((await backend.startPayment(count, request.current.key)).checkoutUrl) }
    catch (e) { setProblem(problemOf(e).message); setBusy(false) }
  }
  async function showMore() {
    if (!next || busy) return
    setBusy(true); setMoreProblem('')
    try { const page = await backend.payments(next); setMore({ items: [...more?.items ?? [], ...page.items], nextCursor: page.nextCursor }) }
    catch (e) { setMoreProblem(problemOf(e).message) } finally { setBusy(false) }
  }
  const failed = person.error || first.error
  const again = useCallback(() => { reloadPerson(); reloadPayments() }, [reloadPerson, reloadPayments])

  return <section className="content-screen billing-screen" aria-labelledby="billing-title">
    <p className="page-name">Billing</p>
    {!failed && (!person.value || !first.value) ? <p className="loading-note" id="billing-title" role="status">Loading your credits and payments…</p>
      : failed || !person.value ? <LoadError problem={failed!} also="Your credits are safe." again={again}/>
      : <>
        {status && <div className={`state-panel payment-result status-${status}`} role="status"><strong>{results[status].title}</strong><p>{results[status].text}</p></div>}
        {back.error && back.error.code !== 'NOT_FOUND' && <div className="state-panel" role="alert"><strong>We could not check your payment</strong><p>Please do not pay again yet. {back.error.message}</p><button className="outline-button" onClick={back.reload}>Check again</button></div>}
        <div className="billing-top">
          <div className="billing-balance"><h1 id="billing-title">{credits(person.value.credits.available)} left</h1><p>1 credit = 1 report, {rupees(person.value.creditPricePaise)}</p>{person.value.credits.held > 0 && <p>{credits(person.value.credits.held)} more on hold for a report being made.</p>}</div>
          <form className="panel buy-panel" onSubmit={event => { event.preventDefault(); void pay() }}>
            <div className="buy-row"><label htmlFor="credit-count">Credits to buy</label><div className="stepper"><button type="button" className="outline-button" aria-label="One less" disabled={count <= 1} onClick={() => change(String(Math.min(count, LIMITS.creditsPerPayment + 1) - 1))}>−</button><input id="credit-count" inputMode="numeric" autoComplete="off" maxLength={3} value={amount} onChange={event => change(event.target.value)} aria-invalid={!valid} aria-describedby="buy-message"/><button type="button" className="outline-button" aria-label="One more" disabled={count >= LIMITS.creditsPerPayment} onClick={() => change(String(count + 1))}>+</button></div></div>
            <button type="submit" className="green-button" disabled={!valid || busy}>{valid ? `Pay ${rupees(count * person.value.creditPricePaise)}` : 'Pay'}</button>
            <p id="buy-message" className="buy-message" role="status">{!valid ? `Choose 1 to ${LIMITS.creditsPerPayment} credits.` : problem}</p>
          </form>
        </div>
        <h2 className="payments-title">Past payments</h2>
        {list.length === 0 ? <p className="no-payments">No payments yet</p>
          : <ul className="payment-list">{list.map(item => <li key={item.id}><time dateTime={item.createdAt}>{day(item.createdAt)}</time><span>{credits(item.credits)}</span>{item.status !== 'paid' && <span className={`status-pill status-${item.status}`}>{statusText[item.status]}</span>}<strong>{rupees(item.amountPaise)}</strong></li>)}</ul>}
        {next && <button className="outline-button" disabled={busy} onClick={showMore}>Show more</button>}
        {moreProblem && <p className="error" role="alert">{moreProblem}</p>}
      </>}
  </section>
}
