import { useCallback, useEffect, useRef, useState } from 'react'
import { problemOf, type Problem } from './backend'

// What was loaded last, so that a page opens at once and is brought up to date behind the scenes.
// Only in this tab's memory, and emptied when the person signs out.
const last = new Map<string, unknown>()
export const remember = (key: string, value: unknown) => { last.set(key, value) }
export const forgetAll = () => { last.clear(); coming.clear() }
const coming = new Map<string, Promise<unknown>>() // on their way: a page opened meanwhile waits for the same answer
/** After deleting it. */
export const forget = (key: string) => { last.delete(key); coming.delete(key) }
/** Loads something before its page is opened. */
export function preload<T>(key: string, load: () => Promise<T>) {
  if (last.has(key) || coming.has(key)) return
  const answer = load()
  coming.set(key, answer)
  const mine = () => coming.get(key) === answer && coming.delete(key) // not after signing out
  answer.then(value => { if (mine()) remember(key, value) }, mine) // the page itself says what went wrong
}

/**
 * Loads something for a page and keeps it fresh. `key` says what it is: a new key loads again, null loads nothing.
 * While `working` says so it asks again: every 3 seconds, and every 10 seconds after a minute.
 */
export function useLoaded<T>(key: string | null, load: () => Promise<T>, working: (value: T) => boolean = () => false) {
  const [state, setState] = useState<{ key: string | null, value?: T, error?: Problem }>({ key: null })
  const [turn, setTurn] = useState(0)
  const latest = useRef({ load, working })
  latest.current = { load, working }
  useEffect(() => {
    if (key === null) return
    let stopped = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let busy = false
    const started = Date.now()
    const run = async () => {
      try {
        const value = await (coming.get(key) as Promise<T> | undefined ?? latest.current.load())
        if (stopped) return
        busy = latest.current.working(value)
        remember(key, value)
        setState({ key, value })
      } catch (e) {
        if (stopped) return
        const error = problemOf(e)
        // A short break in the internet does not take away what is on the screen
        if (error.retryable && last.has(key)) setState({ key, value: last.get(key) as T })
        else { last.delete(key); setState({ key, error }) }
        busy = busy && error.retryable
      }
      if (busy) timer = setTimeout(run, Date.now() - started < 60_000 ? 3_000 : 10_000)
    }
    void run()
    return () => { stopped = true; clearTimeout(timer) }
  }, [key, turn])
  const reload = useCallback(() => setTurn(previous => previous + 1), [])
  const now = key !== null && state.key === key ? state : { value: key === null ? undefined : last.get(key) as T | undefined, error: undefined }
  return { value: now.value, error: now.error, reload }
}
