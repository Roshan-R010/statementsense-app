import { useEffect, useRef, useState } from 'react'
import { LIMITS, PLANS } from '../../../../contracts/v2/types'
import { Select } from '../../components/Dropdown'
import { Icon } from '../../components/Icon'
import { addFiles, sizeText } from './choose'
import type { Lock } from './use-locks'
import type { Upload } from './use-upload'

const [single, starter] = PLANS
type Props = { upload: Upload, workspaces: { id: string, name: string }[], first: boolean, credits?: number, onCreate: () => void, onBuy: () => void }

const about = (file: File, { state }: Lock) => ({ locked: 'Password needed', wrong: 'This password did not open it. Change it.', opened: `${sizeText(file.size)} · Password OK`, given: 'Password added', scan: 'No scans or photos. Add the PDF from your bank.' } as Partial<Record<Lock['state'], string>>)[state] ?? sizeText(file.size)

/** The box beside a locked file. It stays while a password is being tried, and goes when the file opens. */
function PasswordBox({ file, id, lock, off, give }: { file: File, id: string, lock: Lock, off: boolean, give: Upload['givePassword'] }) {
  const [typed, setTyped] = useState(lock.password)
  useEffect(() => { if (lock.password) setTyped(lock.password) }, [lock.password])
  const trying = lock.state === 'checking'
  return <form className="file-password" onSubmit={event => { event.preventDefault(); void give(file, typed) }}>
    <input id={id} type="password" autoComplete="off" maxLength={128} placeholder="Password" aria-label={`Password for ${file.name}`} aria-invalid={lock.state === 'wrong'} value={typed} readOnly={trying || off}
      onChange={event => setTyped(event.target.value)} onFocus={event => event.target.select()} onBlur={() => { if (typed) void give(file, typed, 250) }}/>
    <button disabled={!typed || trying || off}>{trying ? 'Checking…' : 'Unlock'}</button>
  </form>
}

export default function UploadPage({ upload, workspaces, first, credits, onCreate, onBuy }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const { files, workspaceId, sent, failure } = upload
  const [problems, setProblems] = useState<string[]>([])
  const [dragging, setDragging] = useState(false)
  const empty = failure?.code === 'INSUFFICIENT_CREDITS'
  const unpaid = sent === null && (credits === undefined ? empty : credits === 0) // paying is then the one thing left to do
  const full = files.length >= LIMITS.filesPerReport

  function add(chosen: File[]) {
    if (sent !== null) return
    const { next, refused } = addFiles(files, chosen)
    upload.choose(next); setProblems(refused)
  }
  const choose = () => input.current?.click()
  const generate = () => { setProblems([]); void upload.generate() }

  return <section className="upload-screen" aria-labelledby="upload-title">
    <div className="intro"><h1 id="upload-title">{first ? 'Analyse your first statement' : 'New analysis'}</h1></div>
    <div className={`dropzone ${dragging ? 'dragging' : ''} ${files.length ? 'has-files' : 'empty'}`} role="group" aria-label="Upload statements" onClick={event => { if (!files.length && event.target !== input.current) choose() }} onDragOver={event => { event.preventDefault(); setDragging(true) }} onDragLeave={() => setDragging(false)} onDrop={event => { event.preventDefault(); setDragging(false); add([...event.dataTransfer.files]) }}>
      <input ref={input} type="file" multiple accept={LIMITS.fileTypes.join(',')} hidden onChange={event => { add([...(event.target.files ?? [])]); event.target.value = '' }}/>
      {files.length === 0 ? <><div className="upload-icon"><Icon name="upload" size={25}/></div><strong>Drop your statements here</strong><span className="or">PDF or Excel · up to 20 MB each</span><button className="primary-button">Choose files</button></>
        : <>
          <div className="chosen-heading"><strong>{files.length} of {LIMITS.filesPerReport} statements</strong><button className="text-link" onClick={choose} disabled={full || sent !== null}>{full ? 'No more can be added' : 'Add more'}</button></div>
          <ul className="chosen-files">{files.map((file, index) => { const lock = upload.lock(file); const ask = lock.asked && lock.state !== 'opened'; return <li key={`${file.name}-${file.size}-${file.lastModified}`} className={lock.state}><span className="file-icon"><Icon name={ask ? 'lock' : 'file'} size={20}/></span><div className="file-info"><strong>{file.name}</strong><span role="status">{about(file, lock)}</span></div><button className="icon-button" disabled={sent !== null} onClick={() => { upload.choose(files.filter((_, i) => i !== index)); setProblems([]) }} aria-label={`Remove ${file.name}`}><Icon name="close" size={16}/></button>{ask && <PasswordBox file={file} id={`password-${index}`} lock={lock} off={sent !== null} give={upload.givePassword}/>}</li> })}</ul>
          <div className="generate-row"><div className="save-to"><Select label="Save in" value={workspaceId} disabled={sent !== null} onChange={upload.saveIn} options={[{ value: '', label: 'New workspace' }, ...workspaces.map(item => ({ value: item.id, label: item.name }))]}/></div>{!unpaid && <button className="primary-button" disabled={sent !== null} onClick={generate}>{sent === null ? 'Generate report' : 'Sending…'}</button>}</div>
          {unpaid ? <div className="pay-now"><strong>Your report is one step away.</strong>
            <button className="green-button" onClick={() => { setProblems([]); void upload.getCredits() }}>Get my report · ₹{single.pricePaise / 100}</button>
            <button className="text-link" onClick={onBuy}>or {starter.reports} reports for ₹{starter.pricePaise / 100}</button></div>
          : <p className="generate-note" role="status">{sent === null ? 'All from the same bank. One report uses 1 credit.' : `Sending your files: ${sent} of ${files.length} sent. Keep this tab open.`}</p>}
        </>}
    </div>
    {problems.length > 0 && <div className="error" role="alert">{problems.map(text => <p key={text}>{text}</p>)}</div>}
    {failure && !(empty && unpaid) && <div className="error" role="alert"><p>{failure.message}</p>{empty && <button className="outline-button" onClick={onBuy}>Buy credits</button>}</div>}
    <div className="under-upload"><button className="text-link" onClick={onCreate}>Create a workspace</button><a className="text-link" href="/banks" target="_blank" rel="noopener">Banks we support ↗</a></div>
  </section>
}
