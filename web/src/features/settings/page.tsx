import { useState } from 'react'
import { account } from '../../../../contracts/v2/samples'
import './settings.css'

const WORD = 'DELETE'

export default function SettingsPage() {
  const [state, setState] = useState<'normal' | 'no-name' | 'loading' | 'error'>('normal')
  const [asking, setAsking] = useState(false)
  const [typed, setTyped] = useState('')
  const [message, setMessage] = useState('')
  const name = state === 'no-name' ? '' : account.name
  const left = account.credits.available
  function close() { setAsking(false); setTyped('') }

  return <section className="content-screen settings-screen" aria-labelledby="settings-title">
    <div className="page-heading"><div><h1 id="settings-title">Settings</h1><p>Your account and your data.</p></div></div>
    {state === 'loading' ? <div className="state-panel" role="status">Loading your account…</div>
      : state === 'error' ? <div className="state-panel" role="alert"><strong>We could not load your account</strong><p>Try again soon.</p><button className="outline-button" onClick={() => setState('normal')}>Try again</button></div>
      : <>
        <div className="panel"><h2>Account</h2><dl>{name && <div><dt>Name</dt><dd>{name}</dd></div>}<div><dt>Email</dt><dd>{account.email}</dd></div></dl><button className="outline-button" onClick={() => window.location.assign('/sign-in')}>Sign out</button></div>
        <div className="panel"><h2>Delete account</h2><p>This deletes your workspaces and reports for good. We keep payment records, without your name.</p>
          {!asking ? <button className="outline-button" onClick={() => { setAsking(true); setMessage('') }}>Delete my account</button>
            : <form className="error-panel" onSubmit={event => { event.preventDefault(); if (typed !== WORD) return; close(); setMessage('Sample only: nothing was deleted.') }} onKeyDown={event => { if (event.key === 'Escape') close() }}>
              <strong>This cannot be undone.</strong>{left > 0 && <p>You still have {left} unused {left === 1 ? 'credit' : 'credits'}. You will lose {left === 1 ? 'it' : 'them'}.</p>}
              <label htmlFor="confirm-delete">Type {WORD} to confirm</label><input id="confirm-delete" value={typed} onChange={event => setTyped(event.target.value)} autoComplete="off" autoCapitalize="characters" autoFocus/>
              <div className="dialog-actions"><button type="button" className="outline-button" onClick={close}>Keep my account</button><button type="submit" className="primary-button" disabled={typed !== WORD}>Delete for good</button></div>
            </form>}
          {message && <p role="status">{message}</p>}
        </div>
      </>}
    <div className="toolbar"><label htmlFor="settings-state">Sample state</label><select id="settings-state" value={state} onChange={event => { setState(event.target.value as typeof state); close(); setMessage('') }}><option value="normal">Normal</option><option value="no-name">No name given</option><option value="loading">Loading</option><option value="error">Error</option></select></div>
  </section>
}
