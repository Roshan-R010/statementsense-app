// The files chosen for the next report, kept in this browser so that they are still there after a refresh or after paying.
// They never leave this computer. Each tab has its own. Gone once sent or taken away, when signing out, and after an hour
// (if the tab was closed: the next time the website is opened).
const HOUR = 60 * 60 * 1000

/** visitor: chosen before signing in. start: they pressed Generate, so the report starts once they are signed in. */
export type Kept = { files: File[], workspaceId: string, about: string, key: string, visitor?: boolean, start?: boolean }

let line: Promise<unknown> = Promise.resolve() // one after the other, so that an old save never comes after "forget"
/** Without this storage (some private windows, a full disk) nothing is kept, and the website works as usual. */
function inStore<T>(work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  const mine = line.then(() => new Promise<T>((done, failed) => {
    const open = indexedDB.open('chosen-files', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('tabs')
    open.onerror = () => failed(open.error)
    open.onsuccess = () => {
      const all = open.result.transaction('tabs', 'readwrite')
      const answer = work(all.objectStore('tabs'))
      all.oncomplete = () => { open.result.close(); done(answer.result) }
      all.onabort = () => { open.result.close(); failed(all.error) }
    }
  })).catch(() => undefined)
  line = mine
  return mine
}

/** Without this storage (blocked in the browser) nothing is kept, and the website works as usual. */
const note = {
  read(name: string) { try { return sessionStorage.getItem(name) } catch { return null } },
  write(name: string, value: string | null) { try { if (value === null) sessionStorage.removeItem(name); else sessionStorage.setItem(name, value) } catch { /* nothing is kept */ } },
}
// "Duplicate tab" copies the number of the first tab. Each tab says when it leaves a page: a number without that belongs to a tab
// that is still open. The copy then gets its own number and its own copy of the files, and never touches the first tab's upload.
const known = note.read('chosen-files')
const tab = known !== null && note.read('left-page') !== null ? known : crypto.randomUUID()
note.write('chosen-files', tab)
note.write('left-page', null)
if (typeof window !== 'undefined') { // not while the public pages are being built
  window.addEventListener('pagehide', () => note.write('left-page', '1'))
  window.addEventListener('pageshow', () => note.write('left-page', null))
}
if (known !== null && known !== tab) void inStore(store => {
  const first = store.get(known)
  first.onsuccess = () => { if (first.result) store.put({ ...first.result, about: '', key: '', start: false }, tab) }
  return first
})

export async function keep(what: Kept) {
  await inStore((store): IDBRequest => what.files.length ? store.put({ ...what, at: Date.now() }, tab) : store.delete(tab))
}
/** visitor: nobody is signed in here. Files of someone who was are not shown, but thrown away. */
export async function kept(visitor = false): Promise<Kept | undefined> {
  // First the old ones, also those of tabs that were closed
  await inStore(store => {
    const each = store.openCursor()
    each.onsuccess = () => { const one = each.result; if (!one) return; if (!(Date.now() - one.value.at < HOUR)) one.delete(); one.continue() }
    return each
  })
  const mine = await inStore<Kept | undefined>(store => store.get(tab))
  if (!mine || !visitor || mine.visitor) return mine
  await inStore((store): IDBRequest => store.delete(tab))
}
/** The page to open once they are signed in. null: the main page. */
export function afterSignIn(page: string | null) { note.write('after-sign-in', page) }
export function openAfterSignIn() { const page = note.read('after-sign-in'); afterSignIn(null); if (page) window.history.replaceState({}, '', page) }
/** Of every tab: someone signed out. */
export async function forgetKept() { await inStore(store => store.clear()) }
