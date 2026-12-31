import type { PDFDocumentProxy } from 'pdfjs-dist'

// Finds out, in this browser, whether a statement needs a password and whether a password opens it. Nothing is sent.
// "unsure": an Excel file that is locked in a way we cannot try here. The report maker tries its password.
// "scan": it opens, but its pages are only pictures. The report maker cannot read those.
export type Answer = 'open' | 'locked' | 'unsure' | 'scan'

const OLE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]
const letters = (bytes: Uint8Array) => new TextDecoder('latin1').decode(bytes)

/** Anything that cannot be looked at counts as open: the report maker then says what is wrong with it. */
export async function opens(file: File, password = ''): Promise<Answer> {
  try {
    const bytes = new Uint8Array(await file.arrayBuffer())
    if (OLE.every((byte, i) => bytes[i] === byte)) return await excelOpens(bytes, password)
    return letters(bytes.subarray(0, 1024)).includes('%PDF-') ? await pdfOpens(bytes, password) : 'open'
  } catch { return 'open' }
}

// ---------------------------------------------------------------- PDF

// Loaded only when a PDF is chosen
let library: Promise<typeof import('pdfjs-dist')> | undefined
function pdfjs() {
  library ??= Promise.all([import('pdfjs-dist/legacy/build/pdf.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')])
    .then(([pdf, worker]) => { pdf.GlobalWorkerOptions.workerSrc = worker.default; return pdf as unknown as typeof import('pdfjs-dist') })
    .catch(e => { library = undefined; throw e })
  return library
}
async function pdfOpens(data: Uint8Array, password: string): Promise<Answer> {
  const task = (await pdfjs()).getDocument({ data, password, verbosity: 0 })
  try { return await Promise.race([onlyPictures(await task.promise), new Promise<boolean>(done => setTimeout(done, 10_000, false))]) ? 'scan' : 'open' }
  catch (e) { return (e as Error).name === 'PasswordException' ? 'locked' : 'open' }
  finally { void task.destroy() }
}

const LETTERS = 60 // a page with fewer has no text of its own: "Scanned by CamScanner", a page number. The same as in the report maker
async function onlyPictures(pdf: PDFDocumentProxy) {
  const { OPS } = await pdfjs()
  for (const number of new Set([1, 2, 3, pdf.numPages].filter(n => n <= pdf.numPages))) {
    const page = await pdf.getPage(number)
    const { items } = await page.getTextContent()
    if (items.reduce((n, item) => n + ('str' in item ? item.str.replace(/\s/g, '').length : 0), 0) >= LETTERS) return false
    // Letters of some fonts are drawn without our knowing which they are: that is text too
    const { fnArray, argsArray } = await page.getOperatorList()
    if (fnArray.reduce((n, what, i) => n + (what === OPS.showText ? (argsArray[i][0] as unknown[]).length : 0), 0) >= LETTERS) return false
  }
  return true
}

// ---------------------------------------------------------------- Excel

async function excelOpens(bytes: Uint8Array, password: string): Promise<Answer> {
  const text = letters(bytes)
  if (!text.includes([...'EncryptedPackage'].join('\0'))) return oldExcelLocked(bytes) ? 'unsure' : 'open'
  const lock = /<(?:\w+:)?encryptedKey\s[^>]*>/.exec(text)?.[0]
  if (!lock) return 'unsure'
  // Excel itself opens files with this password without asking
  try { return await agile(lock, password || 'VelvetSweatshop') ? 'open' : 'locked' } catch { return 'unsure' }
}

/** .xls: right after the start of the workbook comes a "FilePass" record. */
function oldExcelLocked(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  for (let start = 512; start + 8 < bytes.length; start += 512) {
    if (view.getUint32(start, true) !== 0x00100809 || view.getUint32(start + 4, true) !== 0x00050600) continue
    for (let at = start, n = 0; at + 4 <= bytes.length && n < 8; n++) {
      if (view.getUint16(at, true) === 0x2f) return true
      at += 4 + view.getUint16(at + 2, true)
    }
  }
  return false
}

/** .xlsx, "agile encryption" ([MS-OFFCRYPTO] 2.3.4.13): does this password open the lock? */
async function agile(lock: string, password: string) {
  const value = (name: string) => new RegExp(`\\s${name}="([^"]*)"`).exec(lock)?.[1] ?? ''
  const raw = (name: string) => Uint8Array.from(atob(value(name)), letter => letter.charCodeAt(0))
  // 100,000 small steps: the browser's own hashing takes 4 seconds for them, this one less than half a second
  const [{ sha256, sha384, sha512 }, { sha1 }] = await Promise.all([import('@noble/hashes/sha2.js'), import('@noble/hashes/legacy.js')])
  const hash = { SHA1: sha1, SHA256: sha256, SHA384: sha384, SHA512: sha512 }[value('hashAlgorithm').replace('-', '')]
  if (!hash) throw new Error('unknown lock')
  const join = (...parts: Uint8Array[]) => { const all = new Uint8Array(parts.reduce((n, part) => n + part.length, 0)); let at = 0; for (const part of parts) { all.set(part, at); at += part.length } return all }
  const digest = (...parts: Uint8Array[]) => hash(join(...parts))
  const salt = raw('saltValue')
  const typed = new Uint8Array(password.length * 2)
  for (let i = 0; i < password.length; i++) { typed[2 * i] = password.charCodeAt(i) & 255; typed[2 * i + 1] = password.charCodeAt(i) >> 8 }
  let spun = digest(salt, typed)
  const turn = new Uint8Array(4 + spun.length), number = new DataView(turn.buffer)
  for (let i = 0, turns = Math.min(Number(value('spinCount')), 1_000_000); i < turns; i++) {
    number.setUint32(0, i, true); turn.set(spun, 4)
    spun = hash(turn)
    if (i % 10_000 === 9_999) await new Promise(next => setTimeout(next)) // the page stays alive meanwhile
  }
  async function unlock(name: string, block: number[]) {
    const key = new Uint8Array(Number(value('keyBits')) / 8).fill(0x36)
    key.set(digest(spun, Uint8Array.from(block)).subarray(0, key.length))
    const aes = await crypto.subtle.importKey('raw', key, 'AES-CBC', false, ['encrypt', 'decrypt'])
    const data = raw(name)
    // The browser insists on padding, which these files do not have: add one block of it
    const end = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-CBC', iv: data.slice(-16) }, aes, new Uint8Array(0)))
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-CBC', iv: salt.slice(0, 16) }, aes, join(data, end) as BufferSource))
  }
  const input = await unlock('encryptedVerifierHashInput', [0xfe, 0xa7, 0xd2, 0x76, 0x3b, 0x4b, 0x9e, 0x79])
  const wanted = await unlock('encryptedVerifierHashValue', [0xd7, 0xaa, 0x0f, 0x6d, 0x30, 0x61, 0x34, 0x4e])
  return digest(input.subarray(0, salt.length)).every((byte, i) => byte === wanted[i])
}
