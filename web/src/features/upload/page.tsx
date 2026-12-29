import { useRef, useState } from 'react'
import { errors } from '../../../../contracts/v2/samples'
import { LIMITS } from '../../../../contracts/v2/types'
import { Select } from '../../components/Dropdown'
import { Icon } from '../../components/Icon'
import type { Upload } from './use-upload'

type Props = { upload: Upload, workspaces: { id: string, name: string }[], first: boolean, onCreate: () => void, onBuy: () => void }

function sizeText(bytes: number) { return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB` }

export default function UploadPage({ upload, workspaces, first, onCreate, onBuy }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const { files, workspaceId, sent, failure } = upload
  const [problems, setProblems] = useState<string[]>([])
  const [dragging, setDragging] = useState(false)
  const full = files.length >= LIMITS.filesPerReport

  // Good files are kept even when others are refused. Each refused file is named.
  function add(chosen: File[]) {
    if (sent !== null) return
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
    upload.choose(next); setProblems(refused)
  }
  const choose = () => input.current?.click()
  function generate() { setProblems([]); void upload.generate() }

  return <section className="upload-screen" aria-labelledby="upload-title">
    <div className="intro"><h1 id="upload-title">{first ? 'Analyse your first statement' : 'New analysis'}</h1></div>
    <div className={`dropzone ${dragging ? 'dragging' : ''} ${files.length ? 'has-files' : 'empty'}`} role="group" aria-label="Upload statements" onClick={event => { if (!files.length && event.target !== input.current) choose() }} onDragOver={event => { event.preventDefault(); setDragging(true) }} onDragLeave={() => setDragging(false)} onDrop={event => { event.preventDefault(); setDragging(false); add([...event.dataTransfer.files]) }}>
      <input ref={input} type="file" multiple accept={LIMITS.fileTypes.join(',')} hidden onChange={event => { add([...(event.target.files ?? [])]); event.target.value = '' }}/>
      {files.length === 0 ? <><div className="upload-icon"><Icon name="upload" size={25}/></div><strong>Drop your statements here</strong><span className="or">PDF or Excel · up to 20 MB each</span><button className="primary-button">Choose files</button></>
        : <>
          <div className="chosen-heading"><strong>{files.length} of {LIMITS.filesPerReport} statements</strong><button className="text-link" onClick={choose} disabled={full || sent !== null}>{full ? 'No more can be added' : 'Add more'}</button></div>
          <ul className="chosen-files">{files.map((file, index) => <li key={`${file.name}-${file.size}-${file.lastModified}`}><span className="file-icon"><Icon name="file" size={20}/></span><div className="file-info"><strong>{file.name}</strong><span>{sizeText(file.size)}</span></div><button className="icon-button" disabled={sent !== null} onClick={() => { upload.choose(files.filter((_, i) => i !== index)); setProblems([]) }} aria-label={`Remove ${file.name}`}><Icon name="close" size={16}/></button></li>)}</ul>
          <div className="generate-row"><div className="save-to"><Select label="Save in" value={workspaceId} disabled={sent !== null} onChange={upload.saveIn} options={[{ value: '', label: 'New workspace' }, ...workspaces.map(item => ({ value: item.id, label: item.name }))]}/></div><button className="primary-button" disabled={sent !== null} onClick={generate}>{sent === null ? 'Generate report' : 'Sending…'}</button></div>
          <p className="generate-note" role="status">{sent === null ? 'All from the same bank. One report uses 1 credit.' : `Sending your files: ${sent} of ${files.length} sent. Keep this tab open.`}</p>
        </>}
    </div>
    {problems.length > 0 && <div className="error" role="alert">{problems.map(text => <p key={text}>{text}</p>)}</div>}
    {failure && <div className="error" role="alert"><p>{failure.message}</p>{failure.code === 'INSUFFICIENT_CREDITS' && <button className="outline-button" onClick={onBuy}>Buy credits</button>}</div>}
    <div className="under-upload"><button className="text-link" onClick={onCreate}>Create a workspace</button></div>
  </section>
}
