import { useState } from 'react'
import { backend, problemOf, signIn, useLoaded } from '../../backend'
import './settings.css'

const WORD = 'DELETE'

export default function SettingsPage() {
  const person = useLoaded('settings account', () => backend.account())
  const [busy, setBusy] = useState(false)
  const [asking, setAsking] = useState(false)
  const [typed, setTyped] = useState('')
  const [message, setMessage] = useState('')
  const name = person.value?.name
  const left = person.value?.credits.available ?? 0
  function close() { setAsking(false); setTyped('') }
  async function leave() {
    setBusy(true)
    await signIn.signOut().catch(() => {})
    window.location.assign(signIn.on ? '/' : '/sign-in') // a fresh page keeps nothing of this person
  }
  async function deleteAccount() {
    if (busy || typed !== WORD) return
    setBusy(true); setMessage('')
    try {
      await backend.deleteAccount()
      if (signIn.on) return await leave()
      close(); setMessage('Sample only: nothing was deleted.')
    } catch (e) { setMessage(problemOf(e).message) }
    setBusy(false)
  }

  return <section className="content-screen settings-screen" aria-labelledby="settings-title">
    <div className="page-heading"><div><h1 id="settings-title">Settings</h1><p>Your account and your data.</p></div></div>
    {!person.error && !person.value ? <div className="state-panel" role="status">Loading your account…</div>
      : !person.value ? <div className="state-panel" role="alert"><strong>We could not load your account</strong><p>{person.error?.message}</p><button className="outline-button" onClick={person.reload}>Try again</button></div>
      : <>
        <div className="panel"><h2>Account</h2><dl>{name && <div><dt>Name</dt><dd>{name}</dd></div>}<div><dt>Email</dt><dd>{person.value.email}</dd></div></dl><button className="outline-button" disabled={busy} onClick={leave}>Sign out</button></div>
        <div className="panel"><h2>Delete account</h2><p>This deletes your workspaces and reports for good. We keep payment records, without your name.</p>
          {!asking ? <button className="outline-button" onClick={() => { setAsking(true); setMessage('') }}>Delete my account</button>
            : <form className="error-panel" onSubmit={event => { event.preventDefault(); void deleteAccount() }} onKeyDown={event => { if (event.key === 'Escape') close() }}>
              <strong>This cannot be undone.</strong>{left > 0 && <p>You still have {left} unused {left === 1 ? 'credit' : 'credits'}. You will lose {left === 1 ? 'it' : 'them'}.</p>}
              <label htmlFor="confirm-delete">Type {WORD} to confirm</label><input id="confirm-delete" value={typed} onChange={event => setTyped(event.target.value)} autoComplete="off" autoCapitalize="characters" autoFocus/>
              <div className="dialog-actions"><button type="button" className="outline-button" onClick={close}>Keep my account</button><button type="submit" className="primary-button" disabled={busy || typed !== WORD}>{busy ? 'Deleting…' : 'Delete for good'}</button></div>
            </form>}
          {message && <p role="status">{message}</p>}
        </div>
      </>}
  </section>
}
