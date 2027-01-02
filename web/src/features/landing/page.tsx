import { useCallback, useEffect, useRef, useState } from 'react'
import { LIMITS, PLANS, type PlanId } from '../../../../contracts/v2/types'
import { Icon } from '../../components/Icon'
import { EMAIL, whatsApp } from '../../contact'
import { cameBackWithError } from '../sign-in/google'
import { afterSignIn, keep, kept } from '../upload/kept'
import { Analyses } from './analyses'
import { AskToSignIn, billing, buyTitle, Plans, rupees } from './plans'
import { PDF, Sheets } from './sample'
import { Enter, Shell } from './shell'
import { UploadBox } from './upload-box'

const BOT = 'Statementsensebot'

/** On phones open the Telegram app itself: some mobile networks block t.me. Not installed: the t.me page after all. */
function openTelegram(event: React.MouseEvent<HTMLAnchorElement>) {
  if (!matchMedia('(pointer: coarse)').matches || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  const web = event.currentTarget.href
  let left = false
  const away = () => { left = true }
  document.addEventListener('visibilitychange', away, { once: true }); window.addEventListener('pagehide', away, { once: true })
  window.location.href = `tg://resolve?domain=${BOT}`
  setTimeout(() => { document.removeEventListener('visibilitychange', away); if (!left && document.visibilityState === 'visible') window.location.href = web }, 1500)
}

/** What anyone sees first. Files chosen here wait in this browser (kept.ts) until the person has signed in. */
export default function LandingPage({ signedIn }: { signedIn: boolean }) {
  const [files, setFiles] = useState<File[]>([])
  const [looked, setLooked] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const chosen = useRef(false)
  // What they were about to do when we asked them to sign in
  const [asking, setAsking] = useState<'report' | 'again' | PlanId | null>(!signedIn && cameBackWithError() ? 'again' : null)

  useEffect(() => { void kept(true).then(before => { if (before && !chosen.current) setFiles(before.files); setLooked(true) }) }, [])
  const save = (start: boolean) => keep({ files, workspaceId: '', about: '', key: '', visitor: true, start })
  useEffect(() => { if (looked) void save(false) }, [looked, files])
  // Opened with #pricing or #contact: the page was still empty when the browser looked for it
  useEffect(() => { if (window.location.hash.length > 1 && !window.location.hash.includes('=')) document.getElementById(window.location.hash.slice(1))?.scrollIntoView() }, [])
  useEffect(() => {
    const shown = (event: PageTransitionEvent) => { if (event.persisted) setWaiting(false) }
    window.addEventListener('pageshow', shown)
    return () => window.removeEventListener('pageshow', shown)
  }, [])
  const plan = asking && asking !== 'report' && asking !== 'again' ? asking : null

  const close = useCallback(() => setAsking(null), [])

  async function generate() {
    if (!signedIn) return setAsking('report')
    setWaiting(true); await save(true); window.location.assign('/')
  }
  function buy(plan: PlanId) {
    if (signedIn) window.location.assign(billing(plan))
    else setAsking(plan)
  }
  /** Written down just before going to Google, read by App.tsx when they are back. */
  async function beforeGoogle() {
    afterSignIn(plan ? billing(plan) : null)
    await save(asking === 'report' || asking === 'again' && files.length > 0)
  }

  return <Shell home="#main" bar={<><a href="#analyses">What you get</a><a href="#report">Sample</a><a href="/banks">Banks</a><a href="#pricing">Pricing</a><a href="#contact">Contact</a><Enter signedIn={signedIn}/></>}>
    <main id="main">
      <section className="hero" aria-labelledby="hero-title">
        <h1 id="hero-title">Bank statement analysis.<br/>One clear report.</h1>
        <p className="hero-text">Cashflow, EMIs and cheque returns, ready in minutes.</p>
        <UploadBox files={files} waiting={waiting} onGenerate={generate} onFiles={next => { chosen.current = true; setFiles(next) }}/>
        <div className="sample-link"><a href="/banks">Banks we support <span aria-hidden="true">→</span></a><a href="/sample-report">See a sample report <span aria-hidden="true">→</span></a></div>
      </section>

      <ol className="steps" aria-label="How it works">
        <li><span>1</span><b>Add the statements</b><p>PDF or Excel, locked ones too.</p></li>
        <li><span>2</span><b>We check every balance</b><p>Each entry must lead to the next.</p></li>
        <li><span>3</span><b>Open your report</b><p>On the website and as a PDF.</p></li>
      </ol>

      <Analyses/>

      <section className="sample" id="report" aria-labelledby="report-title">
        <div className="sample-top"><div><h2 id="report-title">See a sample report.</h2><p>An invented business, 12 pages.</p></div><div className="sample-links"><a href="/sample-report">What it says →</a><a className="gold" href={PDF} target="_blank" rel="noopener">Open the full report ↗</a></div></div>
        <Sheets/>
      </section>

      <section className="pricing" id="pricing" aria-labelledby="pricing-title">
        <h2 id="pricing-title">{rupees(PLANS[0].pricePaise)} for up to {LIMITS.filesPerReport} statements.</h2>
        <Plans onBuy={buy}/>
        <p className="pricing-note">One report takes up to {LIMITS.filesPerReport} statements of one bank. Unused reports end after 30 days. Nothing renews by itself. <a href="/pricing">Which plan fits?</a></p>
      </section>

      <section className="safe" aria-labelledby="safe-title">
        <h2 id="safe-title">Your files stay yours.</h2>
        <ul><li><Icon name="bin" size={22}/><b>Statements</b><span>deleted once the report is ready</span></li>
          <li><Icon name="lock" size={22}/><b>Passwords</b><span>encrypted, and deleted with the files</span></li>
          <li><Icon name="document" size={22}/><b>Reports</b><span>kept 180 days, or until you delete them</span></li></ul>
      </section>

      <section className="contact" id="contact" aria-labelledby="contact-title"><div><h2 id="contact-title">Ready to talk?</h2><p>Questions about the plans or the report? Get in touch.</p></div>
        <div className="contact-actions"><a className="gold" href={`mailto:${EMAIL}`}>Email us</a><a href={whatsApp()} target="_blank" rel="noopener noreferrer">WhatsApp ↗</a><a href={`https://t.me/${BOT}`} onClick={openTelegram} target="_blank" rel="noopener noreferrer">Telegram bot ↗</a></div></section>
    </main>
    {asking && <AskToSignIn title={plan ? buyTitle(plan) : asking === 'report' ? 'Sign in to get your report' : 'Sign in'} note={asking === 'report' ? 'Your files are kept.' : undefined} first={beforeGoogle} onClose={close}/>}
  </Shell>
}
