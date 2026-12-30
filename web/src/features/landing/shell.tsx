import type { ReactNode } from 'react'
import './landing.css'

/** The dark bar and the footer of every page that opens without signing in. */
export function Shell({ children, bar, home = '/welcome' }: { children: ReactNode, bar: ReactNode, home?: string }) {
  return <div className="site">
    <a className="skip-link" href="#main">Skip to content</a>
    <header className="site-header">
      <a className="wordmark" href={home}><img src="/mark.svg" alt="" width="38" height="38"/><b>Statement</b><span>Sense</span></a>
      <nav aria-label="Main navigation">{bar}</nav>
    </header>
    {children}
    <footer className="site-footer"><p>© 2026 StatementSense · Chennai, Tamil Nadu</p>
      <nav aria-label="Policies"><a href="/welcome#contact">Contact</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a><a href="/refunds">Cancellation & Refunds</a><a href="/shipping">Delivery</a></nav></footer>
  </div>
}
