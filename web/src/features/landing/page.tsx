import { useEffect, useRef, useState } from 'react'
import { PLANS, type PlanId } from '../../../../contracts/v2/types'
import { Icon } from '../../components/Icon'
import { cameBackWithError, GoogleButton } from '../sign-in/google'
import { afterSignIn, keep, kept } from '../upload/kept'
import { Analyses } from './analyses'
import { Shell } from './shell'
import { UploadBox } from './upload-box'

const PDF = '/report/StatementSense-sample-report.pdf'
const BOT = 'Statementsensebot'
const rupees = (paise: number) => `₹${new Intl.NumberFormat('en-IN').format(paise / 100)}`

const sheets = [
  { id: 'overview', name: 'Overview & checks', page: 1, height: 1261, alt: 'Money in and out, two flags, and every check passed' },
  { id: 'cashflow', name: 'Cashflow', page: 2, height: 1349, alt: 'Money in, money out and average balance for each month' },
  { id: 'charts', name: 'Charts', page: 12, height: 1459, alt: 'Money in and out by month, average balance and payment modes' },
]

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
  useEffect(() => {
    if (!asking) return
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setAsking(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [asking])

  async function generate() {
    if (!signedIn) return setAsking('report')
    setWaiting(true); await save(true); window.location.assign('/')
  }
  function buy(plan: PlanId) {
    if (signedIn) window.location.assign(`/billing?plan=${plan}`)
    else setAsking(plan)
  }
  /** Written down just before going to Google, read by App.tsx when they are back. */
  async function beforeGoogle() {
    const plan = PLANS.find(item => item.id === asking)
    afterSignIn(plan ? `/billing?plan=${plan.id}` : null)
    await save(asking === 'report' || asking === 'again' && files.length > 0)
  }
  const wanted = PLANS.find(item => item.id === asking)

  return <Shell home="#main" bar={<><a href="#analyses">What you get</a><a href="#report">Sample</a><a href="#pricing">Pricing</a><a href="#contact">Contact</a>{signedIn ? <a className="enter" href="/">Open app</a> : <a className="enter" href="/sign-in">Sign in</a>}</>}>
    <main id="main">
      <section className="hero" aria-labelledby="hero-title">
        <h1 id="hero-title">Bank statements.<br/>One clear report.</h1>
        <p className="hero-text">Cashflow, loans and cheque returns, ready in minutes.</p>
        <UploadBox files={files} waiting={waiting} onGenerate={generate} onFiles={next => { chosen.current = true; setFiles(next) }}/>
        <a className="sample-link" href="#report">See a sample report <span aria-hidden="true">↓</span></a>
      </section>

      <ol className="steps" aria-label="How it works">
        <li><span>1</span><b>Add the statements</b><p>PDF or Excel, locked ones too.</p></li>
        <li><span>2</span><b>We check every balance</b><p>Each entry must lead to the next.</p></li>
        <li><span>3</span><b>Open your report</b><p>On the website and as a PDF.</p></li>
      </ol>

      <Analyses/>

      <section className="sample" id="report" aria-labelledby="report-title">
        <div className="sample-top"><div><h2 id="report-title">See a sample report.</h2><p>An invented business, 12 pages.</p></div><a className="gold" href={PDF} target="_blank" rel="noopener">Open the full report ↗</a></div>
        <div className="sheets">{sheets.map(item => <a className="sheet" key={item.id} href={`${PDF}#page=${item.page}`} target="_blank" rel="noopener"><b>{item.name}</b><span><img src={`/report/${item.id}.webp`} alt={item.alt} width="1408" height={item.height} loading="lazy" decoding="async"/></span></a>)}</div>
      </section>

      <section className="pricing" id="pricing" aria-labelledby="pricing-title">
        <h2 id="pricing-title">Straightforward plans.</h2>
        <div className="plans">{PLANS.map(plan => <article key={plan.id} className={plan.id === 'pro' ? 'popular' : ''}>
          <h3>{plan.name}{plan.id === 'pro' && <em>★ Popular</em>}</h3>
          <p className="price">{rupees(plan.pricePaise)}<small>for {plan.days} days</small></p>
          <p className="gets"><strong>{plan.reports} {plan.reports === 1 ? 'report' : 'reports'}</strong>{plan.reports > 1 && <span>{rupees(Math.round(plan.pricePaise / plan.reports / 100) * 100)} each</span>}</p>
          <button type="button" className={plan.id === 'pro' ? 'gold' : 'plain'} onClick={() => buy(plan.id)} aria-label={`Buy ${plan.name}`}>Buy</button></article>)}</div>
        <p className="pricing-note">One report takes up to 6 statements of one bank. Unused reports end after 30 days. Nothing renews by itself.</p>
      </section>

      <section className="safe" aria-labelledby="safe-title">
        <h2 id="safe-title">Your files stay yours.</h2>
        <ul><li><Icon name="bin" size={22}/><b>Statements</b><span>deleted once the report is ready</span></li>
          <li><Icon name="lock" size={22}/><b>Passwords</b><span>encrypted, and deleted with the files</span></li>
          <li><Icon name="document" size={22}/><b>Reports</b><span>kept 180 days, or until you delete them</span></li></ul>
      </section>

      <section className="contact" id="contact" aria-labelledby="contact-title"><div><h2 id="contact-title">Ready to talk?</h2><p>Questions about the plans or the report? Get in touch.</p></div>
        <div className="contact-actions"><a className="gold" href="mailto:hey.statementsense@gmail.com">Email us</a><a href="https://wa.me/918778605489" target="_blank" rel="noopener noreferrer">WhatsApp ↗</a><a href={`https://t.me/${BOT}`} onClick={openTelegram} target="_blank" rel="noopener noreferrer">Telegram bot ↗</a></div></section>
    </main>
    {asking && <div className="ask" onClick={() => setAsking(null)}><div role="dialog" aria-modal="true" aria-labelledby="ask-title" onClick={event => event.stopPropagation()}>
      <button type="button" className="ask-close" aria-label="Close" onClick={() => setAsking(null)}><Icon name="close"/></button>
      <img src="/mark.svg" alt="" width="46" height="46"/>
      <h2 id="ask-title">{wanted ? `Sign in to buy ${wanted.id === 'single' ? 'a report' : wanted.name}` : asking === 'report' ? 'Sign in to get your report' : 'Sign in'}</h2>
      <GoogleButton first={beforeGoogle}/>
      <p>{asking === 'report' ? 'Your files are kept.' : 'New here? The same button creates your account.'}</p>
    </div></div>}
  </Shell>
}
