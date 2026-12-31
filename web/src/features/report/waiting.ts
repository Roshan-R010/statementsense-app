import type { Report } from '../../../../contracts/v2/types'

const LONG = 60_000
const since = new Map<string, number | null>() // when a report began to wait. null: it was seen in another step

/** Just sent: it begins to wait now. Sending the files can have taken minutes. */
export const waitsFromNow = (id: string) => { since.set(id, Date.now()) }

/** Waiting for more than a minute. Normally a report starts within seconds. */
export function notStarted({ id, status, uploadedAt }: Report) {
  if (status !== 'queued') { since.set(id, null); return false }
  const known = since.get(id)
  // After a password or "Try again" it waits anew. Never seen before: it waits since it was sent
  const from = known ?? (known === null ? Date.now() : new Date(uploadedAt).getTime())
  since.set(id, from)
  return Date.now() - from > LONG
}

/** Begun a short while ago, in another tab or on another device. */
export const stillSending = ({ status, uploadedAt }: Report) => status === 'uploading' && Date.now() - new Date(uploadedAt).getTime() < 10 * LONG
