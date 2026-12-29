import { Component, useEffect, useState } from 'react'
import type { Problem } from '../backend/backend'
import './error-page.css'

type Action = { label: string, go: () => void }

/** The one page for everything that goes wrong. The first button is the green one. */
export function ErrorPage({ title, text, actions, whole }: { title: string, text: string, actions: Action[], whole?: boolean }) {
  const page = <section className="error-page" role="alert">
    <span className="error-page-icon" aria-hidden="true"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M12 6v7.500M12 17.800v.1"/></svg></span>
    <h1>{title}</h1><p>{text}</p>
    <div>{actions.map((action, index) => <button key={action.label} type="button" className={index ? 'outline-button' : 'green-button'} onClick={action.go}>{action.label}</button>)}</div>
  </section>
  return whole ? <div className="app-shell"><main className="main error-page-whole">{page}</main></div> : page
}

function useOnline() {
  const [online, setOnline] = useState(navigator.onLine)
  useEffect(() => {
    const change = () => setOnline(navigator.onLine)
    window.addEventListener('online', change); window.addEventListener('offline', change)
    return () => { window.removeEventListener('online', change); window.removeEventListener('offline', change) }
  }, [])
  return online
}

type LoadProps = { problem: Problem, again: () => void, what?: 'report' | 'workspace', back?: () => void, also?: string, whole?: boolean }
/** Something could not be loaded. It tries again by itself when the internet comes back. */
export function LoadError({ problem, again, what, back, also = '', whole }: LoadProps) {
  const online = useOnline()
  const [tried, setTried] = useState<Problem | null>(null) // every try that fails brings a new problem
  useEffect(() => { window.addEventListener('online', again); return () => window.removeEventListener('online', again) }, [again])
  const home = back ? [{ label: 'Back to workspaces', go: back }] : []
  if (problem.code === 'NOT_FOUND' && what) return <ErrorPage whole={whole} title={`We could not find that ${what}`} actions={home}
    text={what === 'report' ? 'It may have been deleted, or its 180 days are over.' : 'It may have been deleted.'}/>
  const [title, text] = !online ? ['You are offline', 'Check your internet. We will load this page when it is back.']
    : problem.unreachable ? ['We could not reach StatementSense', 'Check your internet and try again.']
    : ['We could not load this page', problem.code === 'SERVICE_UNAVAILABLE' ? 'The problem is on our side. Please try again in a minute.' : problem.message]
  return <ErrorPage whole={whole} title={title} text={also ? `${also} ${text}` : text}
    actions={[{ label: tried === problem ? 'Trying…' : 'Try again', go: () => { setTried(problem); again() } }, ...home]}/>
}

type GuardProps = { children: React.ReactNode, whole?: boolean, place?: unknown, home?: () => void }
/** Shows the error page when a page crashes, instead of nothing. A new `place` (another page was opened) starts afresh. */
export class Guard extends Component<GuardProps, { crashed: boolean }> {
  state = { crashed: false }
  static getDerivedStateFromError() { return { crashed: true } }
  componentDidUpdate(before: GuardProps) { if (this.state.crashed && before.place !== this.props.place) this.setState({ crashed: false }) }
  render() {
    if (!this.state.crashed) return this.props.children
    const { home, whole } = this.props
    return <ErrorPage whole={whole} title="Something went wrong" text="This page could not be shown. Your saved reports are safe."
      actions={[{ label: 'Try again', go: () => window.location.reload() }, ...home ? [{ label: 'New analysis', go: home }] : []]}/>
  }
}
