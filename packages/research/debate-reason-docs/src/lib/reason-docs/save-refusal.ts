/**
 * What the REASON docs provider does with a save the server refused for good
 * (`DocumentSaveQueue`'s `onRejected`): whether it was a move to undo, whether
 * the file is gone and has to leave the tree, and the line the file tree shows
 * under the tree.
 */

import type { SaveRejection } from "./save-queue"

/** True when the refusal dropped a move (`parentId`) — the optimistic
 *  re-parent on screen has to be put back. */
export function isRefusedMove(rejection: SaveRejection): boolean {
  return "parentId" in rejection.patch
}

/** True when the server answered 404: the row no longer exists (deleted on
 *  another device or in another tab), so the file has to leave the tree
 *  instead of waiting there for the next reload. Checked before
 *  `isRefusedMove` — a gone file has nowhere to be put back. */
export function isGoneDocument(rejection: SaveRejection): boolean {
  return rejection.status === 404
}

/** `id` and every file below it in `documents`, `id` first. A folder deleted
 *  elsewhere took its contents with it, so they leave the tree together.
 *  Safe on a cycle already in the data: each id is visited once. */
export function goneDocumentIds(
  documents: readonly { id: number; parentId?: number | null }[],
  id: number,
): number[] {
  const children = new Map<number, number[]>()
  for (const doc of documents) {
    if (doc.parentId == null) continue
    const list = children.get(doc.parentId)
    if (list) list.push(doc.id)
    else children.set(doc.parentId, [doc.id])
  }
  const seen = new Set<number>([id])
  const order = [id]
  for (let i = 0; i < order.length; i++) {
    for (const child of children.get(order[i]) ?? []) {
      if (seen.has(child)) continue
      seen.add(child)
      order.push(child)
    }
  }
  return order
}

/** One sentence for the user. The server's own reason (e.g. "A folder can't
 *  be moved into itself.") is used when it sent one. `title` names the file
 *  when the caller still knows it. */
export function saveRefusalMessage(rejection: SaveRejection, title?: string): string {
  const reason = rejection.error?.trim()
  if (isGoneDocument(rejection)) {
    const name = title?.trim() ? `\u201c${title.trim()}\u201d` : "A file"
    return `${name} was deleted elsewhere, so it was removed from your files. Its last change wasn't saved.`
  }
  if (isRefusedMove(rejection)) {
    return reason ? `That move wasn't saved: ${withStop(reason)} The file is back where it was.` : "That move wasn't saved, so the file is back where it was."
  }
  if (rejection.status === 403) return "A change wasn't saved because the file isn't yours."
  return reason ? `A change wasn't saved: ${withStop(reason)}` : "A change wasn't saved because the server refused it."
}

/** The line for a file that answered 404 when this tab went to read it (it
 *  was only in the My Files index): deleted elsewhere, so it left the tree.
 *  Nothing was edited, so unlike {@link saveRefusalMessage} no change is lost. */
export function goneOnOpenMessage(title?: string): string {
  return `${quoted(title, "That file")} was deleted elsewhere, so it was removed from your files.`
}

/** The line for a file whose content couldn't be had at all (offline and
 *  never copied to this device, or the server failed) — it stays in the tree. */
export function openFailedMessage(title?: string): string {
  return `${quoted(title, "That file")} couldn't be opened. Check your connection and try again.`
}

function quoted(title: string | undefined, fallback: string): string {
  return title?.trim() ? `\u201c${title.trim()}\u201d` : fallback
}

function withStop(text: string): string {
  return /[.!?]$/.test(text) ? text : `${text}.`
}

/** A copy of a gone file's in-session edit, kept so the user can download it
 *  after the file has left the tree (`ReasonDocsProvider`'s `unsavedCopies`). */
export interface UnsavedCopy {
  id: number
  title: string
  html: string
}

/** The gone files (from {@link goneDocumentIds}) this tab edited this session,
 *  in that order, with the HTML the editor last reported. A folder, or a file
 *  with no live HTML (never edited here) or only blank HTML, has nothing to
 *  keep. The HTML is the newest the editor had, so it holds the change the
 *  404 refused even when that change was still waiting to be encoded. */
export function unsavedCopies(
  documents: readonly { id: number; title?: string | null; isFolder?: boolean | null }[],
  goneIds: readonly number[],
  liveHtml: ReadonlyMap<number, string>,
): UnsavedCopy[] {
  const byId = new Map(documents.map((doc) => [doc.id, doc]))
  const copies: UnsavedCopy[] = []
  for (const id of goneIds) {
    const doc = byId.get(id)
    if (!doc || doc.isFolder) continue
    const html = liveHtml.get(id)
    if (!html?.trim()) continue
    copies.push({ id, title: doc.title?.trim() || "Untitled", html })
  }
  return copies
}

/** The label of the button that downloads {@link unsavedCopies}. */
export function unsavedCopyLabel(count: number): string {
  return count === 1 ? "Download your unsaved copy" : `Download your ${count} unsaved copies`
}
