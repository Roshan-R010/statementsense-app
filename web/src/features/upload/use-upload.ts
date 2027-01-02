import { useEffect, useRef, useState } from 'react'
import type { Report } from '../../../../contracts/v2/types'
import { backend, creditsChanged, problemOf } from '../../backend'
import { Problem } from '../../backend/backend'
import { keep, kept } from './kept'
import { useLocks } from './use-locks'

export type Upload = ReturnType<typeof useUpload>

/** The files chosen for the next report. Kept for the whole website, so they are still there after opening another page,
    and in this browser (kept.ts), so they are still there after a refresh or after paying. */
export function useUpload(onStarted: (report: Report) => void, onNoCredits: () => void) {
  const [files, setFiles] = useState<File[]>([])
  const [workspaceId, setWorkspaceId] = useState('')
  const [sent, setSent] = useState<number | null>(null) // files sent so far. null: not sending
  const [failure, setFailure] = useState<Problem | null>(null)
  // The same key for the same files and workspace, so that clicking again never makes a second report
  const request = useRef({ about: '', key: '' })
  const started = useRef(onStarted) // the page can have changed while the files were being sent
  started.current = onStarted
  const [looked, setLooked] = useState(false) // for files kept from before a refresh
  const chosen = useRef(false) // already chosen new ones: those count
  const locks = useLocks(files)
  const starting = useRef(false)
  const [auto, setAuto] = useState(false) // Generate was pressed before signing in

  useEffect(() => {
    let left = false
    void kept().then(before => {
      if (left) return
      if (before && !chosen.current) { request.current = { about: before.about, key: before.key }; setFiles(before.files); setWorkspaceId(before.workspaceId); setAuto(before.start === true) }
      setLooked(true)
    })
    return () => { left = true }
  }, [])
  useEffect(() => { if (looked) void keep({ files, workspaceId, ...request.current }) }, [looked, files, workspaceId])
  useEffect(() => { if (auto && files.length) { setAuto(false); void generate(true) } }, [auto, files])

  /** A file still needs its password: nothing is sent, and its box is ready to type in. */
  async function generate(byItself = false, unpaid = false) {
    if (sent !== null || starting.current) return
    starting.current = true
    const without = await locks.missing(files).finally(() => { starting.current = false })
    if (without) { setTimeout(() => document.getElementById(`password-${files.indexOf(without)}`)?.focus(), 50); return } // the box may still have to be drawn
    const scan = locks.scan(files)
    if (scan) return setFailure(new Problem({ code: 'FILE_TYPE_NOT_SUPPORTED', message: `No scans or photos. Remove ${scan.name} and add the original PDF from your bank.`, retryable: false }))
    if (unpaid) return onNoCredits() // the files can be read and wait in this browser: now only the payment is missing
    const about = JSON.stringify([workspaceId, files.map(file => [file.name, file.size, file.lastModified])])
    const before = request.current.about !== about && request.current.key || null // other files than those that were not sent completely
    if (request.current.about !== about) request.current = { about, key: crypto.randomUUID() }
    void keep({ files, workspaceId, ...request.current }) // a refresh while sending: the same report goes on
    setSent(0); setFailure(null)
    try {
      const report = await backend.startReport(files, locks.passwords(files), workspaceId || null, request.current.key, before, setSent)
      request.current = { about: '', key: '' }
      await keep({ files: [], workspaceId: '', about: '', key: '' }) // first, so that sent files never come back
      setFiles([]); setWorkspaceId(''); started.current(report)
    } catch (e) {
      const problem = problemOf(e)
      // Too late or no longer there: the next click starts a new one
      if (!problem.retryable && problem.code !== 'INSUFFICIENT_CREDITS' && problem.code !== 'REPORT_IN_PROGRESS') request.current = { about: '', key: '' }
      setFailure(problem)
      if (problem.code === 'INSUFFICIENT_CREDITS') creditsChanged() // the number shown was an old one
      if (byItself && problem.code === 'INSUFFICIENT_CREDITS') onNoCredits()
    } finally { setSent(null) }
  }
  return {
    files, workspaceId, sent, failure, generate: () => generate(), getCredits: () => generate(false, true), lock: locks.of, givePassword: locks.give,
    choose(next: File[]) { if (sent === null) { chosen.current = true; setFailure(null); setFiles(next) } },
    saveIn(id: string) { if (sent === null) { setFailure(null); setWorkspaceId(id) } },
  }
}
