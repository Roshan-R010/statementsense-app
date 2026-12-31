import { useEffect, useState } from 'react'
import { signIn } from '../../backend'

/** Google sends a cancelled or refused sign-in back with "error" in the address. */
export const cameBackWithError = () => signIn.on && typeof window !== 'undefined' && /[?&#]error=/.test(window.location.search + window.location.hash)

/** first: what must be done before leaving for Google. */
export function GoogleButton({ first }: { first?: () => Promise<void> }) {
  const [problem, setProblem] = useState(cameBackWithError() ? 'Sign-in was not finished. Try again.' : '')
  const [busy, setBusy] = useState(false)
  // Back from Google without signing in: browsers show the page as it was left, with the button still off
  useEffect(() => {
    const shown = (event: PageTransitionEvent) => { if (event.persisted) setBusy(false) }
    window.addEventListener('pageshow', shown)
    return () => window.removeEventListener('pageshow', shown)
  }, [])
  async function google() {
    setBusy(true); setProblem('')
    await first?.()
    const started = await signIn.withGoogle(window.location.origin + '/').catch(() => false)
    if (!started) { setBusy(false); setProblem('Google sign-in could not be opened. Check your internet and try again.') }
  }
  return <>
    <button type="button" className="green-button" disabled={busy} onClick={google}>{busy ? 'Opening Google…' : 'Continue with Google'}</button>
    {problem && <p className="error" role="alert">{problem}</p>}
  </>
}
