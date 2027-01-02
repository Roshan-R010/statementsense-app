import { Icon } from '../../components/Icon'
import { EMAIL, PHONE, whatsApp } from '../../contact'
import './support.css'

export default function SupportPage() {
  return <section className="content-screen support-screen" aria-labelledby="support-title">
    <div className="page-heading"><h1 id="support-title">Support</h1></div>
    <div className="support-ways">
      <a href={whatsApp('Hi, I need help with StatementSense.')} target="_blank" rel="noopener noreferrer"><Icon name="chat" size={26}/><strong>WhatsApp</strong><span>{PHONE}</span></a>
      <a href={`mailto:${EMAIL}`}><Icon name="mail" size={26}/><strong>Email</strong><span>{EMAIL}</span></a>
    </div>
    <p>Never send us a password or an OTP.</p>
    {/* A new tab: files that are being sent stay with this one */}
    <a className="support-banks" href="/banks" target="_blank" rel="noopener">Banks we support ↗</a>
  </section>
}
