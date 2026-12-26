import { useState } from 'react'
import { account, accountWithoutCredits, payments as samplePayments } from '../../../../contracts/v2/samples'
import { LIMITS, type Payment, type PaymentStatus } from '../../../../contracts/v2/types'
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
const past: Payment[] = [
  { ...samplePayments.paid, id: 'pay_1', credits: 5, amountPaise: 5 * account.creditPricePaise, createdAt: '2026-12-24T09:00:00Z' },
  { ...samplePayments.cancelled, id: 'pay_2', createdAt: '2026-12-12T09:00:00Z' },
  { ...samplePayments.paid, id: 'pay_3', createdAt: '2026-11-27T09:00:00Z' },
  { ...samplePayments.refunded, id: 'pay_4', createdAt: '2026-11-19T09:00:00Z' },
  { ...samplePayments.paid, id: 'pay_5', createdAt: '2026-11-03T09:00:00Z' },
]

export default function BillingPage() {
  const [state, setState] = useState<'normal' | 'empty' | 'loading' | 'error'>('normal')
  const [result, setResult] = useState<PaymentStatus | ''>('')
  const [amount, setAmount] = useState('1')
  const [clicked, setClicked] = useState(false)
  const person = state === 'empty' ? accountWithoutCredits : account
  const list = state === 'empty' ? [] : past
  const count = /^\d+$/.test(amount) ? Number(amount) : 0
  const valid = count >= 1 && count <= LIMITS.creditsPerPayment
  function change(next: string) { setAmount(next); setClicked(false) }

  return <section className="content-screen" aria-labelledby="billing-title">
    {state === 'loading' ? <div className="state-panel" role="status"><h1 id="billing-title">Billing</h1>Loading your credits and payments…</div>
      : state === 'error' ? <div className="state-panel" role="alert"><strong id="billing-title">We could not load your billing</strong><p>Your credits are safe. Try again soon.</p><button className="outline-button" onClick={() => setState('normal')}>Try again</button></div>
      : <>
        {result && <div className={`state-panel payment-result status-${result}`} role="status"><strong>{results[result].title}</strong><p>{results[result].text}</p></div>}
        <div className="billing-top">
          <div className="billing-balance"><h1 id="billing-title">{credits(person.credits.available)} left</h1><p>One credit makes one report, from up to {LIMITS.filesPerReport} statements. {rupees(person.creditPricePaise)} each.</p>{person.credits.held > 0 && <p>{credits(person.credits.held)} more on hold for a report being made.</p>}</div>
          <form className="panel buy-panel" onSubmit={event => { event.preventDefault(); if (valid) setClicked(true) }}>
            <div className="buy-row"><label htmlFor="credit-count">Credits to buy</label><div className="stepper"><button type="button" className="outline-button" aria-label="One less" disabled={count <= 1} onClick={() => change(String(Math.min(count, LIMITS.creditsPerPayment + 1) - 1))}>−</button><input id="credit-count" inputMode="numeric" autoComplete="off" maxLength={3} value={amount} onChange={event => change(event.target.value)} aria-invalid={!valid} aria-describedby="buy-message"/><button type="button" className="outline-button" aria-label="One more" disabled={count >= LIMITS.creditsPerPayment} onClick={() => change(String(count + 1))}>+</button></div></div>
            <button type="submit" className="primary-button" disabled={!valid || clicked}>{valid ? `Pay ${rupees(count * person.creditPricePaise)}` : 'Pay'}</button>
            <p id="buy-message" className="buy-message" role="status">{!valid ? `Choose 1 to ${LIMITS.creditsPerPayment} credits.` : clicked ? 'Sample only: Razorpay would open here. Nothing is charged.' : 'You pay on Razorpay’s secure page.'}</p>
          </form>
        </div>
        <h2 className="payments-title">Past payments</h2>
        {list.length === 0 ? <div className="statement-list"><div className="empty-list">No payments yet. They appear here after you buy credits.</div></div>
          : <ul className="statement-list payment-list">{list.map(item => <li className="statement-row" key={item.id}><time dateTime={item.createdAt}>{day(item.createdAt)}</time><span>{credits(item.credits)}</span>{item.status !== 'paid' && <span className={`status-pill status-${item.status}`}>{statusText[item.status]}</span>}<strong>{rupees(item.amountPaise)}</strong></li>)}</ul>}
      </>}
    <div className="toolbar sample-controls"><label htmlFor="billing-state">Sample state</label><select id="billing-state" value={state} onChange={event => setState(event.target.value as typeof state)}><option value="normal">Normal</option><option value="empty">No credits or payments</option><option value="loading">Loading</option><option value="error">Error</option></select><label htmlFor="billing-result">Back from paying</label><select id="billing-result" value={result} onChange={event => setResult(event.target.value as typeof result)}><option value="">Not shown</option>{Object.entries(statusText).map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select></div>
  </section>
}
