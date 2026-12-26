import { useRef, useState } from 'react'
import { errors } from '../../../../contracts/samples'
import { LIMITS } from '../../../../contracts/types'
import { Icon } from '../../components/Icon'

export default function UploadPage({ onChoose, onCreate }: { onChoose: (file: File) => void, onCreate: () => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [error, setError] = useState('')
  const [dragging, setDragging] = useState(false)
  function accept(file?: File) {
    if (!file) return
    const extension = `.${file.name.split('.').pop()?.toLowerCase()}`
    if (!(LIMITS.fileTypes as readonly string[]).includes(extension)) { setError(errors.FILE_TYPE_NOT_SUPPORTED.message); return }
    if (file.size > LIMITS.maxFileBytes) { setError(errors.FILE_TOO_LARGE.message); return }
    setError('')
    onChoose(file)
  }
  return <section className="upload-screen" aria-labelledby="upload-title">
    <div className="intro"><div className="eyebrow">YOUR FINANCES, MADE CLEAR</div><h1 id="upload-title">Analyse your first statement</h1><p>Upload a bank statement and get the report in a few minutes. No setup needed.</p></div>
    <div className={`dropzone ${dragging ? 'dragging' : ''}`} role="group" aria-label="Upload a statement" onDragOver={event => { event.preventDefault(); setDragging(true) }} onDragLeave={() => setDragging(false)} onDrop={event => { event.preventDefault(); setDragging(false); accept(event.dataTransfer.files[0]) }}>
      <div className="upload-icon"><Icon name="upload" size={25}/></div><strong>Drop your statement here</strong><span className="or">PDF or Excel · up to 20 MB</span><button className="primary-button" onClick={() => input.current?.click()}>Choose file</button><input ref={input} type="file" accept=".pdf,.xlsx,.xls,application/pdf" hidden onChange={event => accept(event.target.files?.[0])}/>
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    <div className="under-upload">Handling many customers? Keep their statements together.<br/><button className="text-link" onClick={onCreate}>Create a workspace</button></div>
  </section>
}
