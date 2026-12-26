import { useCallback, useEffect, useRef, useState } from 'react'
import { problemOf, type Problem } from './backend'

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
        const value = await latest.current.load()
        if (stopped) return
        busy = latest.current.working(value)
        setState({ key, value })
      } catch (e) {
        if (stopped) return
        const error = problemOf(e)
        // A short break in the internet does not take away what is on the screen
        setState(previous => previous.key === key && previous.value !== undefined && error.retryable ? previous : { key, error })
        busy = busy && error.retryable
      }
      if (busy) timer = setTimeout(run, Date.now() - started < 60_000 ? 3_000 : 10_000)
    }
    void run()
    return () => { stopped = true; clearTimeout(timer) }
  }, [key, turn])
  const reload = useCallback(() => setTurn(previous => previous + 1), [])
  const now = state.key === key ? state : { value: undefined, error: undefined }
  return { value: now.value, error: now.error, reload }
}
