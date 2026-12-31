import { useRef, useState } from 'react'
import { LIMITS, PLANS } from '../../../../contracts/v2/types'
import { Icon } from '../../components/Icon'
import { addFiles, sizeText } from '../upload/choose'

/** Only chooses the files. They stay in this browser until the person has signed in. */
export function UploadBox({ files, onFiles, onGenerate, waiting }: { files: File[], onFiles: (files: File[]) => void, onGenerate: () => void, waiting: boolean }) {
  const input = useRef<HTMLInputElement>(null)
  const [problems, setProblems] = useState<string[]>([])
  const [dragging, setDragging] = useState(false)
  const full = files.length >= LIMITS.filesPerReport
  const choose = () => input.current?.click()
  function add(chosen: File[]) { const { next, refused } = addFiles(files, chosen); setProblems(refused); onFiles(next) }
  return <div className="try">
    <div className={`try-box ${dragging ? 'dragging' : ''} ${files.length ? 'full' : ''}`} role="group" aria-label="Upload statements" onClick={event => { if (!files.length && event.target !== input.current) choose() }}
      onDragOver={event => { event.preventDefault(); setDragging(true) }} onDragLeave={() => setDragging(false)} onDrop={event => { event.preventDefault(); setDragging(false); add([...event.dataTransfer.files]) }}>
      <input ref={input} type="file" multiple accept={LIMITS.fileTypes.join(',')} hidden onChange={event => { add([...(event.target.files ?? [])]); event.target.value = '' }}/>
      {files.length === 0 ? <>
        <button type="button" className="gold"><Icon name="upload" size={19}/>Upload statements</button>
        <p><span className="can-drop">or drop them here · </span>PDF or Excel · up to {LIMITS.filesPerReport} of one bank · {LIMITS.maxFileBytes / 1024 / 1024} MB each</p>
      </> : <>
        <ul>{files.map(file => <li key={`${file.name}-${file.size}-${file.lastModified}`}><Icon name="file" size={19}/><b>{file.name}</b><span>{sizeText(file.size)}</span><button type="button" aria-label={`Remove ${file.name}`} onClick={() => { setProblems([]); onFiles(files.filter(item => item !== file)) }}><Icon name="close" size={14}/></button></li>)}</ul>
        <div className="try-row"><button type="button" className="plain" disabled={full} onClick={choose}>{full ? `${LIMITS.filesPerReport} is the most` : 'Add more'}</button><button type="button" className="gold" disabled={waiting} onClick={onGenerate}>Generate report</button></div>
      </>}
    </div>
    {problems.length > 0 && <div className="try-problem" role="alert">{problems.map(text => <p key={text}>{text}</p>)}</div>}
    <p className="try-note"><b>₹{PLANS[0].pricePaise / 100} for one report, up to {LIMITS.filesPerReport} statements.</b> Your files stay in this browser until you sign in. <a href="/privacy">Privacy</a></p>
  </div>
}
