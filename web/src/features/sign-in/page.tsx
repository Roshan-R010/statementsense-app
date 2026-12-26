import { account } from '../../../../contracts/samples'
import { Icon } from '../../components/Icon'

export default function SignInPage({ onContinue }: { onContinue: () => void }) {
  return <section className="sign-in-screen" aria-labelledby="sign-in-title"><div className="sign-in-art"><div className="sign-in-art-card"><Icon name="chart" size={32}/><strong>A clearer view of every statement.</strong><span>Keep your reports organised in one place.</span></div></div><div className="sign-in-content"><div className="eyebrow">WELCOME TO STATEMENTSENSE</div><h1 id="sign-in-title">Your finances, made clear.</h1><p>Sign in to upload statements, follow their progress and read your reports.</p><button className="primary-button sign-in-button" onClick={onContinue}>Continue to sample workspace</button><p className="demo-note">Preview mode uses {account.name}'s invented account. Google sign-in will be connected when the service is ready.</p><p className="legal-note">By continuing, you will be able to review the terms and privacy policy before using the live service.</p></div></section>
}
