import { errors } from '../../../../contracts/v2/samples'
import { LIMITS } from '../../../../contracts/v2/types'

export function sizeText(bytes: number) { return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB` }

/** Good files are kept even when others are refused. Each refused file is named. */
export function addFiles(files: File[], chosen: File[]) {
  const next = [...files]
  const refused: string[] = []
  for (const file of chosen) {
    const extension = `.${file.name.split('.').pop()?.toLowerCase()}`
    if (!(LIMITS.fileTypes as readonly string[]).includes(extension)) refused.push(`${file.name}: ${errors.FILE_TYPE_NOT_SUPPORTED.message}`)
    else if (file.size > LIMITS.maxFileBytes) refused.push(`${file.name}: ${errors.FILE_TOO_LARGE.message}`)
    else if (file.size === 0) refused.push(`${file.name}: This file is empty.`)
    else if (next.some(item => item.name === file.name && item.size === file.size && item.lastModified === file.lastModified)) refused.push(`${file.name}: Already added.`)
    else if (next.length >= LIMITS.filesPerReport) refused.push(`${file.name}: Not added. One report takes up to ${LIMITS.filesPerReport} statements.`)
    else next.push(file)
  }
  return { next, refused }
}
