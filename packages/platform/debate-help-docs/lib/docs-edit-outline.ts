/**
 * @file docs-edit-outline.ts
 * @description Pure helpers that turn an MDX page's HTML into a flat
 * document tree (one node per heading section) shaped for
 * `react-reason-editor-sidebar`'s `FileTree`, and apply drag-and-drop moves
 * back into HTML. Used by the docs suggest-edit outline modal — no React, so
 * unit tests stay node-only.
 */

/** Heading tags the outline treats as section roots. */
const HEADING_RE = /^H([1-6])$/

/** Minimal document shape accepted by `FileTree` (id / title / content / parentId). */
export interface OutlineDocument {
  id: string
  title: string
  content: string
  parentId: string | null
  isFolder?: boolean
  isExpanded?: boolean
}

export interface OutlineParseResult {
  /** Content before the first heading; kept fixed at the top on rebuild. */
  preface: string
  /** Flat document list (parentId links) for `FileTree`. */
  documents: OutlineDocument[]
}

/**
 * Split `html` into a preface plus one document per heading. Nesting follows
 * heading level: an h3 under the nearest open h2, and so on. Each document's
 * `content` is the heading element plus the following siblings until the next
 * heading of the same or higher level.
 */
export function htmlToOutlineDocuments(html: string): OutlineParseResult {
  const root = parseFragment(html)
  const prefaceParts: string[] = []
  const documents: OutlineDocument[] = []
  /** Stack of open section parents: `{ id, level }`, deepest last. */
  const stack: { id: string; level: number }[] = []
  /** Open section bodies we are still appending into. */
  const bodies = new Map<string, string[]>()

  let index = 0
  for (const node of Array.from(root.childNodes)) {
    const heading = asHeading(node)
    if (!heading) {
      const markup = serializeNode(node)
      if (!markup) continue
      if (stack.length === 0) {
        prefaceParts.push(markup)
      } else {
        bodies.get(stack[stack.length - 1]!.id)!.push(markup)
      }
      continue
    }

    const level = heading.level
    while (stack.length > 0 && stack[stack.length - 1]!.level >= level) {
      stack.pop()
    }
    const parentId = stack.length > 0 ? stack[stack.length - 1]!.id : null
    const id = `outline-${index++}`
    const title = heading.text || `Heading ${level}`
    const contentParts = [serializeNode(node)]
    documents.push({
      id,
      title,
      content: "",
      parentId,
      isFolder: false,
      isExpanded: true,
    })
    bodies.set(id, contentParts)
    stack.push({ id, level })
  }

  for (const doc of documents) {
    doc.content = (bodies.get(doc.id) ?? []).join("")
  }

  return { preface: prefaceParts.join(""), documents }
}

/**
 * Rebuild HTML from a preface plus the outline documents in tree order
 * (parents before children, siblings in array order).
 */
export function outlineDocumentsToHtml(preface: string, documents: OutlineDocument[]): string {
  const byParent = groupByParent(documents)
  const parts: string[] = []
  if (preface) parts.push(preface)

  const walk = (parentId: string | null) => {
    for (const doc of byParent.get(parentId) ?? []) {
      parts.push(doc.content || "")
      walk(doc.id)
    }
  }
  walk(null)
  return parts.join("")
}

/**
 * Apply a `FileTree` `onMove` to a flat document list. Returns a new array;
 * does not mutate `documents`.
 */
export function moveOutlineDocument(
  documents: OutlineDocument[],
  draggedId: string,
  targetId: string | null,
  position: "before" | "after" | "child",
): OutlineDocument[] {
  const dragged = documents.find((d) => d.id === draggedId)
  if (!dragged) return documents
  if (targetId === draggedId) return documents
  if (targetId && isDescendant(documents, draggedId, targetId)) {
    // Refuse dropping a node onto its own descendant.
    return documents
  }

  const without = documents.filter((d) => d.id !== draggedId)
  let nextParentId: string | null
  let insertAt: number

  if (position === "child") {
    nextParentId = targetId
    const siblings = without.filter((d) => d.parentId === nextParentId)
    insertAt = indexAfterSiblings(without, siblings)
  } else if (targetId == null) {
    nextParentId = null
    insertAt = position === "before" ? 0 : without.length
  } else {
    const target = without.find((d) => d.id === targetId)
    if (!target) return documents
    nextParentId = target.parentId
    const targetIndex = without.findIndex((d) => d.id === targetId)
    insertAt = position === "before" ? targetIndex : targetIndex + 1
  }

  const moved: OutlineDocument = { ...dragged, parentId: nextParentId }
  const next = [...without.slice(0, insertAt), moved, ...without.slice(insertAt)]
  return next
}

function parseFragment(html: string): HTMLElement {
  if (typeof DOMParser !== "undefined") {
    return new DOMParser().parseFromString(`<div id="root">${html}</div>`, "text/html")
      .getElementById("root") as HTMLElement
  }
  // Node/vitest without a full DOMParser: linkedom / jsdom usually polyfill it.
  // Fall back to a minimal throw so callers see a clear failure in tests.
  throw new Error("DOMParser is required to parse docs-edit outline HTML")
}

function asHeading(node: ChildNode): { level: number; text: string } | null {
  if (node.nodeType !== 1) return null
  const el = node as Element
  const match = HEADING_RE.exec(el.tagName)
  if (!match) return null
  return { level: Number(match[1]), text: (el.textContent ?? "").trim() }
}

function serializeNode(node: ChildNode): string {
  if (node.nodeType === 3) return node.textContent ?? ""
  if (node.nodeType !== 1) return ""
  return (node as Element).outerHTML
}

function groupByParent(documents: OutlineDocument[]): Map<string | null, OutlineDocument[]> {
  const map = new Map<string | null, OutlineDocument[]>()
  for (const doc of documents) {
    const key = doc.parentId
    const list = map.get(key)
    if (list) list.push(doc)
    else map.set(key, [doc])
  }
  return map
}

function isDescendant(documents: OutlineDocument[], ancestorId: string, maybeChildId: string): boolean {
  let current: string | null = maybeChildId
  const byId = new Map(documents.map((d) => [d.id, d]))
  while (current) {
    if (current === ancestorId) return true
    current = byId.get(current)?.parentId ?? null
  }
  return false
}

function indexAfterSiblings(list: OutlineDocument[], siblings: OutlineDocument[]): number {
  if (siblings.length === 0) return list.length
  const lastId = siblings[siblings.length - 1]!.id
  return list.findIndex((d) => d.id === lastId) + 1
}
