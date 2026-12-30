import { signIn } from '../../backend'
import { Icon } from '../../components/Icon'
import { afterSignIn } from '../upload/kept'
import { GoogleButton } from './google'
import './sign-in.css'

export default function SignInPage({ onContinue }: { onContinue?: () => void }) {
  return <main className="sign-in" aria-labelledby="sign-in-title">
    <a className="brand" href="/"><img className="brand-mark" src="/mark.svg" width="32" height="32" alt=""/><span>StatementSense</span></a>
    <div className="sign-in-card">
      <div className="sign-in-icon"><Icon name="enter" size={24}/></div>
      <h1 id="sign-in-title">{signIn.on ? 'Sign in' : 'Sign in with email'}</h1>
      {signIn.on ? <>
        <GoogleButton first={async () => afterSignIn(null)}/>
        <p className="sign-in-new">New here? The same button creates your account. <a href="/terms">Terms</a> · <a href="/privacy">Privacy</a></p>
      </> : <form onSubmit={event => { event.preventDefault(); onContinue?.() }}>
        <label><Icon name="mail" size={18}/><input type="email" aria-label="Email" placeholder="Email" autoComplete="off"/></label>
        <label><Icon name="lock" size={18}/><input type="password" aria-label="Password" placeholder="Password" autoComplete="off"/></label>
        <button className="green-button">Sign in</button>
        <p className="sign-in-new">Sample page: nothing is sent or saved.</p>
      </form>}
    </div>
  </main>
}
