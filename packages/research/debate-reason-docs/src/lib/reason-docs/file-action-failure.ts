/**
 * Creating and deleting files in the REASON docs tree when the server doesn't
 * go along with it: what was really deleted, and the line the file tree shows.
 */

import { goneDocumentIds } from "./save-refusal"

/** What a create or delete request came back with. No `status` means there was
 *  no answer at all (offline, or the connection dropped). */
export interface FileActionResult {
  ok: boolean
  status?: number
  /** The server's own `{ error }` sentence, when it sent one. */
  error?: string
}

export interface DeleteTreeOutcome {
  /** Files the server no longer has. */
  deleted: number[]
  /** Files still there, including folders left alone because of one inside. */
  kept: number[]
  /** The first request that failed; `null` when everything was deleted. */
  failure: FileActionResult | null
}

/** Reads a response into a {@link FileActionResult}. */
export async function fileActionResult(res: Response): Promise<FileActionResult> {
  if (res.ok) return { ok: true, status: res.status }
  const data = (await res.json().catch(() => null)) as { error?: unknown } | null
  const error = typeof data?.error === "string" ? data.error.trim() : ""
  return { ok: false, status: res.status, ...(error ? { error } : {}) }
}

/** `DELETE`s one file. Never throws. A 404 counts as deleted: the file is
 *  gone, which is what was asked for. */
export async function requestDocumentDelete(id: number): Promise<FileActionResult> {
  try {
    const result = await fileActionResult(await fetch(`/api/doc/documents/${id}`, { method: "DELETE" }))
    return result.status === 404 ? { ok: true, status: 404 } : result
  } catch {
    return { ok: false }
  }
}

/**
 * Deletes `id` and everything filed under it, contents before their folder.
 * A folder is only deleted once everything in it is: the server doesn't
 * cascade, so deleting it first would leave a file that failed to delete
 * pointing at a missing folder, where the tree never shows it.
 */
export async function deleteDocumentTree(
  documents: readonly { id: number; parentId?: number | null }[],
  id: number,
  remove: (id: number) => Promise<FileActionResult> = requestDocumentDelete,
): Promise<DeleteTreeOutcome> {
  // Parents before children and each id once, so a cycle in the data can't loop.
  const ids = goneDocumentIds(documents, id)
  const order = new Map(ids.map((docId, index) => [docId, index]))
  const children = new Map<number, number[]>()
  for (const doc of documents) {
    if (doc.id === id || doc.parentId == null) continue
    const own = order.get(doc.id)
    const parent = order.get(doc.parentId)
    if (own === undefined || parent === undefined || parent >= own) continue
    children.set(doc.parentId, [...(children.get(doc.parentId) ?? []), doc.id])
  }

  const deleted = new Set<number>()
  let failure: FileActionResult | null = null
  const removeTree = async (docId: number): Promise<boolean> => {
    const emptied = await Promise.all((children.get(docId) ?? []).map(removeTree))
    if (emptied.includes(false)) return false
    const result = await remove(docId)
    if (result.ok) deleted.add(docId)
    else failure ??= result
    return result.ok
  }
  await removeTree(id)

  return {
    deleted: ids.filter((docId) => deleted.has(docId)),
    kept: ids.filter((docId) => !deleted.has(docId)),
    failure,
  }
}

/** The line for a delete that didn't fully go through. */
export function deleteFailedMessage(title: string | undefined, outcome: Pick<DeleteTreeOutcome, "deleted" | "failure">): string {
  const { deleted, failure } = outcome
  const name = title?.trim() ? `\u201c${title.trim()}\u201d` : "the file"
  const what =
    deleted.length > 0
      ? `Only part of ${name} was deleted.`
      : failure?.status === undefined
        ? `We couldn't confirm that ${name} was deleted.`
        : `${name === "the file" ? "The file" : name} wasn't deleted.`
  return `${what} ${reasonAndNextStep(failure)}`
}

/** The line for a new file or folder the server didn't create. */
export function createFailedMessage(isFolder: boolean, failure: FileActionResult): string {
  return `The new ${isFolder ? "folder" : "file"} wasn't created. ${reasonAndNextStep(failure)}`
}

function reasonAndNextStep(failure: FileActionResult | null): string {
  if (failure?.status === undefined) return "Check your connection and try again."
  if (failure.status === 403) return "It isn't yours to change."
  // A 5xx's text is about the server, not about anything the reader did.
  if (failure.status >= 500 || !failure.error) return "The server couldn't do it just now. Try again in a moment."
  return /[.!?]$/.test(failure.error) ? failure.error : `${failure.error}.`
}
