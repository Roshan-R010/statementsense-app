import { useState } from 'react'
import { account } from '../../../../contracts/v2/samples'
import { signIn } from '../../backend'
import { Icon } from '../../components/Icon'

export default function SignInPage({ onContinue }: { onContinue?: () => void }) {
  // Google sends a cancelled or refused sign-in back with "error" in the address
  const [problem, setProblem] = useState(signIn.on && /[?&#]error=/.test(window.location.search + window.location.hash) ? 'Sign-in was not finished. Try again.' : '')
  const [busy, setBusy] = useState(false)
  async function google() {
    setBusy(true); setProblem('')
    const started = await signIn.withGoogle(window.location.origin + '/').catch(() => false)
    if (!started) { setBusy(false); setProblem('Google sign-in could not be opened. Check your internet and try again.') }
  }
  return <section className="sign-in-screen" aria-labelledby="sign-in-title"><div className="sign-in-art"><div className="sign-in-art-card"><Icon name="chart" size={32}/><strong>A clearer view of every statement.</strong><span>Keep your reports organised in one place.</span></div></div><div className="sign-in-content"><div className="eyebrow">WELCOME TO STATEMENTSENSE</div><h1 id="sign-in-title">Your finances, made clear.</h1><p>Sign in to upload statements, follow their progress and read your reports.</p>{signIn.on ? <><button type="button" className="primary-button sign-in-button" disabled={busy} onClick={google}>{busy ? 'Opening Google…' : 'Continue with Google'}</button>{problem && <p className="error" role="alert">{problem}</p>}</> : <><form className="sign-in-form" onSubmit={event => { event.preventDefault(); onContinue?.() }}><label htmlFor="sign-in-email">Email</label><input id="sign-in-email" type="email" autoComplete="email" defaultValue={account.email} required/><label htmlFor="sign-in-password">Password</label><input id="sign-in-password" type="password" autoComplete="current-password" placeholder="Any sample password" required/><button className="primary-button sign-in-button" type="submit">Preview sign in</button></form><div className="sign-in-links"><button type="button" className="text-link" disabled title="Available when sign-in is connected">Forgot password?</button><button type="button" className="text-link" disabled title="Available when sign-in is connected">Create an account</button></div><p className="demo-note">Sample mode uses {account.name}'s invented account. The password stays in this form and is not sent or saved.</p></>}</div></section>
}
