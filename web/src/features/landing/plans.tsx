import { useEffect, useState } from 'react'
import { PLANS, type PlanId } from '../../../../contracts/v2/types'
import { Icon } from '../../components/Icon'
import { GoogleButton } from '../sign-in/google'
import { afterSignIn } from '../upload/kept'

export const rupees = (paise: number) => `₹${new Intl.NumberFormat('en-IN').format(paise / 100)}`

export function Plans({ onBuy }: { onBuy: (plan: PlanId) => void }) {
  return <div className="plans">{PLANS.map(plan => <article key={plan.id} className={plan.id === 'pro' ? 'popular' : ''}>
    <h3>{plan.name}{plan.id === 'pro' && <em>★ Popular</em>}</h3>
    <p className="price">{rupees(plan.pricePaise)}<small>for {plan.days} days</small></p>
    <p className="gets"><strong>{plan.reports} {plan.reports === 1 ? 'report' : 'reports'}</strong>{plan.reports > 1 && <span>about {rupees(Math.round(plan.pricePaise / plan.reports / 100) * 100)} each</span>}</p>
    <button type="button" className={plan.id === 'pro' ? 'gold' : 'plain'} onClick={() => onBuy(plan.id)} aria-label={`Buy ${plan.name}`}>Buy</button></article>)}</div>
}

export const buyTitle = (id: PlanId) => `Sign in to buy ${id === 'single' ? 'a report' : PLANS.find(plan => plan.id === id)!.name}`
/** The page to open once they are signed in: Billing, with this plan chosen. */
export const billing = (plan: PlanId) => `/billing?plan=${plan}`

/** Asks a visitor to sign in. first: what must be written down before leaving for Google. */
export function AskToSignIn({ title, note = 'New here? The same button creates your account.', first, onClose }: { title: string, note?: string, first: () => Promise<void>, onClose: () => void }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return <div className="ask" onClick={onClose}><div role="dialog" aria-modal="true" aria-labelledby="ask-title" onClick={event => event.stopPropagation()}>
    <button type="button" className="ask-close" aria-label="Close" onClick={onClose}><Icon name="close"/></button>
    <img src="/mark.svg" alt="" width="46" height="46"/>
    <h2 id="ask-title">{title}</h2>
    <GoogleButton first={first}/>
    <p>{note}</p>
  </div></div>
}

/** Buying from a page without files. */
export function useBuying(signedIn: boolean) {
  const [plan, setPlan] = useState<PlanId | null>(null)
  return {
    buy: (id: PlanId) => { if (signedIn) window.location.assign(billing(id)); else setPlan(id) },
    ask: plan && <AskToSignIn title={buyTitle(plan)} first={async () => afterSignIn(billing(plan))} onClose={() => setPlan(null)}/>,
  }
}
