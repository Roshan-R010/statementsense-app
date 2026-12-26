import { useRef, useState } from 'react'
import { errors } from '../../../../contracts/v2/samples'
import { LIMITS, type Report } from '../../../../contracts/v2/types'
import { backend, problemOf } from '../../backend'
import type { Problem } from '../../backend/backend'
import { Icon } from '../../components/Icon'

type Props = { into: string, workspaces: { id: string, name: string }[], first: boolean, onStarted: (report: Report) => void, onCreate: () => void, onBuy: () => void }

function sizeText(bytes: number) { return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB` }

export default function UploadPage({ into, workspaces, first, onStarted, onCreate, onBuy }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const [files, setFiles] = useState<File[]>([])
  const [workspaceId, setWorkspaceId] = useState(into)
  const [problems, setProblems] = useState<string[]>([])
  const [dragging, setDragging] = useState(false)
  const [sent, setSent] = useState<number | null>(null) // files sent so far. null: not sending
  const [failure, setFailure] = useState<Problem | null>(null)
  // The same key for the same files and workspace, so that clicking again never makes a second report
  const request = useRef({ about: '', key: '' })
  const full = files.length >= LIMITS.filesPerReport

  // Good files are kept even when others are refused. Each refused file is named.
  function add(chosen: File[]) {
    if (sent !== null) return
    setFailure(null)
    const next = [...files]
    const refused: string[] = []
    for (const file of chosen) {
      const extension = `.${file.name.split('.').pop()?.toLowerCase()}`
      if (!(LIMITS.fileTypes as readonly string[]).includes(extension)) refused.push(`${file.name}: ${errors.FILE_TYPE_NOT_SUPPORTED.message}`)
      else if (file.size > LIMITS.maxFileBytes) refused.push(`${file.name}: ${errors.FILE_TOO_LARGE.message}`)
      else if (file.size === 0) refused.push(`${file.name}: This file is empty.`)
      else if (next.some(item => item.name === file.name && item.size === file.size && item.lastModified === file.lastModified)) refused.push(`${file.name}: Already added.`)
      else if (next.length >= LIMITS.filesPerReport) refused.push(`${file.name}: Not added. One report takes up to ${LIMITS.filesPerReport} statements.`)
      else next.push(file)
    }
    setFiles(next); setProblems(refused)
  }
  const choose = () => input.current?.click()
  async function generate() {
    if (sent !== null) return
    const about = JSON.stringify([workspaceId, files.map(file => [file.name, file.size, file.lastModified])])
    if (request.current.about !== about) request.current = { about, key: crypto.randomUUID() }
    setSent(0); setFailure(null); setProblems([])
    try {
      const report = await backend.startReport(files, workspaceId || null, request.current.key, setSent)
      request.current = { about: '', key: '' }
      setFiles([]); onStarted(report)
    } catch (e) {
      const problem = problemOf(e)
      // Too late or no longer there: the next click starts a new one
      if (!problem.retryable && problem.code !== 'INSUFFICIENT_CREDITS' && problem.code !== 'REPORT_IN_PROGRESS') request.current = { about: '', key: '' }
      setFailure(problem)
    } finally { setSent(null) }
  }

  return <section className="upload-screen" aria-labelledby="upload-title">
    <div className="intro"><h1 id="upload-title">{first ? 'Analyse your first statement' : 'New analysis'}</h1><p>Upload up to {LIMITS.filesPerReport} statements from the same bank and get one report in a few minutes.</p></div>
    <div className={`dropzone ${dragging ? 'dragging' : ''} ${files.length ? 'has-files' : ''}`} role="group" aria-label="Upload statements" onDragOver={event => { event.preventDefault(); setDragging(true) }} onDragLeave={() => setDragging(false)} onDrop={event => { event.preventDefault(); setDragging(false); add([...event.dataTransfer.files]) }}>
      <input ref={input} type="file" multiple accept={LIMITS.fileTypes.join(',')} hidden onChange={event => { add([...(event.target.files ?? [])]); event.target.value = '' }}/>
      {files.length === 0 ? <><div className="upload-icon"><Icon name="upload" size={25}/></div><strong>Drop your statements here</strong><span className="or">PDF or Excel · up to 20 MB each</span><button className="primary-button" onClick={choose}>Choose files</button></>
        : <>
          <div className="chosen-heading"><strong>{files.length} of {LIMITS.filesPerReport} statements</strong><button className="text-link" onClick={choose} disabled={full || sent !== null}>{full ? 'No more can be added' : 'Add more'}</button></div>
          <ul className="chosen-files">{files.map((file, index) => <li key={`${file.name}-${file.size}-${file.lastModified}`}><span className="file-icon"><Icon name="file" size={20}/></span><div className="file-info"><strong>{file.name}</strong><span>{sizeText(file.size)}</span></div><button className="icon-button" disabled={sent !== null} onClick={() => { setFailure(null); setFiles(files.filter((_, i) => i !== index)); setProblems([]) }} aria-label={`Remove ${file.name}`}><Icon name="close" size={16}/></button></li>)}</ul>
          <div className="generate-row"><div className="save-to"><label htmlFor="save-to">Save in</label><select id="save-to" value={workspaceId} disabled={sent !== null} onChange={event => { setFailure(null); setWorkspaceId(event.target.value) }}><option value="">New workspace</option>{workspaces.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div><button className="primary-button" disabled={sent !== null} onClick={generate}>{sent === null ? 'Generate report' : 'Sending…'}</button></div>
          <p className="generate-note" role="status">{sent === null ? 'All from the same bank. One report uses 1 credit.' : `Sending your files: ${sent} of ${files.length} sent. Keep this page open.`}</p>
        </>}
    </div>
    {problems.length > 0 && <div className="error" role="alert">{problems.map(text => <p key={text}>{text}</p>)}</div>}
    {failure && <div className="error" role="alert"><p>{failure.message}</p>{failure.code === 'INSUFFICIENT_CREDITS' && <button className="outline-button" onClick={onBuy}>Buy credits</button>}</div>}
    <div className="under-upload">Handling many customers? Keep their statements together.<br/><button className="text-link" onClick={onCreate}>Create a workspace</button></div>
  </section>
}
