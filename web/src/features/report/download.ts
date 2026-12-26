import { useState } from 'react'
import { backend, problemOf } from '../../backend'

/** Gets a fresh link (it works for 5 minutes) and lets the browser save the PDF. */
export function useDownload() {
  const [state, setState] = useState<{ busy: string | null, about: string, message: string }>({ busy: null, about: '', message: '' })
  async function start(id: string) {
    if (state.busy) return
    setState({ busy: id, about: id, message: '' })
    try {
      const url = await backend.pdf(id)
      if (url) window.location.assign(url) // sent as a file to save, so the page stays
      setState({ busy: null, about: id, message: url ? '' : 'Sample data: there is no PDF to download.' })
    } catch (e) { setState({ busy: null, about: id, message: problemOf(e).message }) }
  }
  return { ...state, start }
}
