import { useEffect, useState } from 'react'
import { signIn } from '../../backend'
import { Icon } from '../../components/Icon'
import './sign-in.css'

export default function SignInPage({ onContinue }: { onContinue?: () => void }) {
  // Google sends a cancelled or refused sign-in back with "error" in the address
  const [problem, setProblem] = useState(signIn.on && /[?&#]error=/.test(window.location.search + window.location.hash) ? 'Sign-in was not finished. Try again.' : '')
  const [busy, setBusy] = useState(false)
  // Back from Google without signing in: browsers show the page as it was left, with the button still off
  useEffect(() => {
    const shown = (event: PageTransitionEvent) => { if (event.persisted) setBusy(false) }
    window.addEventListener('pageshow', shown)
    return () => window.removeEventListener('pageshow', shown)
  }, [])
  async function google() {
    setBusy(true); setProblem('')
    const started = await signIn.withGoogle(window.location.origin + '/').catch(() => false)
    if (!started) { setBusy(false); setProblem('Google sign-in could not be opened. Check your internet and try again.') }
  }
  return <main className="sign-in" aria-labelledby="sign-in-title">
    <div className="brand"><img className="brand-mark" src="/mark.svg" width="32" height="32" alt=""/><span>StatementSense</span></div>
    <div className="sign-in-card">
      <div className="sign-in-icon"><Icon name="enter" size={24}/></div>
      <h1 id="sign-in-title">{signIn.on ? 'Sign in' : 'Sign in with email'}</h1>
      {signIn.on ? <>
        <button type="button" className="green-button" disabled={busy} onClick={google}>{busy ? 'Opening Google…' : 'Continue with Google'}</button>
        {problem && <p className="error" role="alert">{problem}</p>}
        <p className="sign-in-new">New here? The same button creates your account.</p>
      </> : <form onSubmit={event => { event.preventDefault(); onContinue?.() }}>
        <label><Icon name="mail" size={18}/><input type="email" aria-label="Email" placeholder="Email" autoComplete="off"/></label>
        <label><Icon name="lock" size={18}/><input type="password" aria-label="Password" placeholder="Password" autoComplete="off"/></label>
        <button className="green-button">Sign in</button>
        <p className="sign-in-new">Sample page: nothing is sent or saved.</p>
      </form>}
    </div>
  </main>
}
