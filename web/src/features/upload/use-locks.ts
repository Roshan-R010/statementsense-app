import { useEffect, useRef, useState } from 'react'
import { opens } from './locked'

/** checking: a moment. locked: needs a password. wrong: `password` did not open it. opened: `password` does.
    given: we cannot try it here, the report maker will. scan: only pictures, no report can be made of it. */
export type Lock = { state: 'checking' | 'open' | 'scan' | 'locked' | 'wrong' | 'opened' | 'given', password: string, sure: boolean, asked: boolean } // asked: its box is shown

/** The passwords of the chosen files. Only in this page's memory, never kept in the browser: after a refresh they are asked for again.
    A password that opened one file is tried on all the others. */
export function useLocks(files: File[]) {
  const locks = useRef(new Map<File, Lock>())
  const going = useRef(new Set<Promise<void>>())
  const [, show] = useState(0)

  const set = (file: File, change: Partial<Lock>) => {
    const now = locks.current.get(file)
    if (now) { locks.current.set(file, { ...now, ...change, asked: change.asked ?? (now.asked || ['locked', 'wrong', 'given'].includes(change.state ?? '')) }); show(n => n + 1) } // not there: taken away meanwhile
  }
  const busy = (work: Promise<void>) => { going.current.add(work); void work.finally(() => going.current.delete(work)); return work }
  const known = () => [...new Set([...locks.current.values()].filter(lock => lock.state === 'opened' || lock.state === 'given').map(lock => lock.password))]

  /** Tries what already opened another file. If nothing fits, the last one is left in the box to be changed. */
  async function tryKnown(file: File, sure: boolean) {
    const tried = new Set<string>()
    for (let next = known().find(item => !tried.has(item)); sure && next !== undefined; next = known().find(item => !tried.has(item))) {
      tried.add(next)
      const answer = await opens(file, next)
      if (answer === 'scan') return set(file, { state: 'scan', asked: false })
      if (answer === 'open') return set(file, { state: 'opened', password: next })
    }
    const last = [...tried].pop() ?? known().pop()
    set(file, last === undefined ? { state: 'locked' } : { state: sure ? 'wrong' : 'given', password: last })
  }
  async function look(file: File) {
    const answer = await opens(file)
    if (answer === 'open' || answer === 'scan') return set(file, { state: answer })
    set(file, { sure: answer === 'locked' })
    await tryKnown(file, answer === 'locked')
  }
  async function give(file: File, password: string) {
    const lock = locks.current.get(file)
    if (!lock || !password || lock.state === 'checking' || (lock.password === password && lock.state !== 'locked')) return
    set(file, { state: 'checking', password })
    const answer = lock.sure ? await opens(file, password) : 'open'
    if (answer === 'scan') return set(file, { state: 'scan', asked: false })
    if (answer !== 'open') return set(file, { state: 'wrong' })
    set(file, { state: lock.sure ? 'opened' : 'given' })
    await Promise.all([...locks.current].filter(([, other]) => other.state === 'locked' || other.state === 'wrong').map(async ([other, { sure }]) => {
      set(other, { state: 'checking' })
      await tryKnown(other, sure)
    }))
  }

  useEffect(() => {
    for (const file of locks.current.keys()) if (!files.includes(file)) locks.current.delete(file)
    for (const file of files) if (!locks.current.has(file)) {
      locks.current.set(file, { state: 'checking', password: '', sure: true, asked: false })
      void busy(look(file))
    }
    show(n => n + 1)
  }, [files])

  return {
    of: (file: File): Lock => locks.current.get(file) ?? { state: 'checking', password: '', sure: true, asked: false },
    /** after: a moment later, so that the page does not move under a click that is still going on. */
    give: (file: File, password: string, after = 0) => busy(new Promise(done => setTimeout(done, after)).then(() => give(file, password))),
    /** After everything being checked is known: the first file that still needs a password, or null. */
    async missing(of: File[]) {
      while (going.current.size) await Promise.all(going.current)
      return of.find(file => { const lock = locks.current.get(file); return lock?.state === 'wrong' || (lock?.state === 'locked' && lock.sure) }) ?? null
    },
    scan: (of: File[]) => of.find(file => locks.current.get(file)?.state === 'scan') ?? null, // ask `missing` first: it waits
    passwords: (of: File[]) => of.map(file => { const lock = locks.current.get(file); return lock?.state === 'opened' || lock?.state === 'given' ? lock.password : null }),
  }
}
