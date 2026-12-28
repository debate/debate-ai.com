/**
 * Tells a save made on top of the file's current text from one made on top of
 * an older text (the file was edited on another device or tab meanwhile).
 *
 * The sidebar's save queue sends a short fingerprint of the text its edits
 * started from, and `PUT /api/doc/documents/:id` compares it with the text it
 * is about to replace. The text is compared rather than `updatedAt`, so a
 * rename or a move made elsewhere isn't mistaken for a conflicting edit.
 */

/** At most this many base fingerprints are sent, or read, per save. */
export const MAX_BASE_VERSIONS = 8

/**
 * A fingerprint of a file's stored `content`. Synchronous, because a save sent
 * as the page goes away can't wait for `crypto.subtle`. Not for security: it
 * only has to tell two versions of one person's file apart.
 */
export function contentVersion(content: string): string {
  // The database stores half of a split emoji as U+FFFD, so count it as that.
  const text = content.replace(/\p{Surrogate}/gu, "\uFFFD")
  // cyrb53: two 32-bit multiply-xor lanes, 53 bits out.
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i)
    h1 = Math.imul(h1 ^ code, 2654435761)
    h2 = Math.imul(h2 ^ code, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  const hash = 4294967296 * (2097151 & h2) + (h1 >>> 0)
  return `${text.length}:${hash.toString(36)}`
}

/** The `baseVersions` of a save's JSON body, or null when it sent none (an
 *  older client, or another caller): such a save is never a conflict. */
export function readBaseVersions(body: unknown): string[] | null {
  const raw = (body as { baseVersions?: unknown } | null)?.baseVersions
  if (!Array.isArray(raw)) return null
  const versions = raw.filter((v): v is string => typeof v === "string").slice(0, MAX_BASE_VERSIONS)
  return versions.length > 0 ? versions : null
}

/** Whether writing `next` over `current` would lose text the saving device
 *  never had. Blank text has nothing to lose. */
export function replacesUnseenContent(current: string, next: string, baseVersions: readonly string[] | null): boolean {
  if (!baseVersions || !current.trim() || current === next) return false
  return !baseVersions.includes(contentVersion(current))
}

/** What the file holding the other device's text is called. */
export function otherVersionTitle(title: string): string {
  return `${title.trim() || "Untitled"} (other version)`
}

/** The line under the file tree once the other text was kept as its own file. */
export function otherVersionMessage(title: string | undefined, copyTitle: string): string {
  const name = title?.trim() ? `\u201c${title.trim()}\u201d` : "A file"
  return `${name} was also changed on another device or tab. This tab's version was saved, and the other one was kept as \u201c${copyTitle}\u201d.`
}
