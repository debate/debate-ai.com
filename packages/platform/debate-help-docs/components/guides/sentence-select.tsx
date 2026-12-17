"use client"
/**
 * @file sentence-select.tsx
 * @description Double-click a word in a docs page and the whole sentence is
 * selected. The sentences are the `<span data-sentence="n">` wrappers the
 * build puts around each sentence of the prose (`lib/mdx/rehype-sentences.ts`),
 * so this just selects the contents of the wrapper the word is in.
 *
 * Anything else keeps the browser's own selection: a double-click with a
 * modifier key held, in a field, on a link or button, in a hover card, outside
 * the page text, or on text with no sentence wrapper. So does a double-click
 * while an auto mark mode or the Summary tag mode is on
 * (`autoMarkingActive` in `highlight-toggle.tsx`): those act on the finished
 * selection, and the first click of a double-click would already have marked
 * the word, so selecting the sentence as well would fight them.
 */
import { useEffect } from "react"
import { autoMarkingActive } from "./highlight-toggle"

/** The wrapper the build puts around each sentence. */
export const SENTENCE_SELECTOR = "[data-sentence]"

/** Where a double-click keeps the browser's own behavior. */
const NATIVE_SELECTOR =
  "input, textarea, select, button, a, summary, [contenteditable]:not([contenteditable=false]), .citation-card"

/** The element a node is, or sits in. */
function elementOf(node: Node | null): Element | null {
  if (!node) return null
  return node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement
}

/**
 * The sentence wrapper to select for a double-click, or null to leave the
 * selection to the browser. The word the browser just selected says where the
 * click landed (a click in a line's margin hits the paragraph, not the word).
 */
export function sentenceForDoubleClick(event: MouseEvent, root: Element, selection: Selection | null): Element | null {
  if (event.button !== 0 || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return null
  const target = elementOf(event.target as Node | null)
  if (!target || !root.contains(target) || target.closest(NATIVE_SELECTOR)) return null
  const word = selection && selection.rangeCount > 0 && !selection.isCollapsed ? selection.getRangeAt(0) : null
  const origin = word ? elementOf(word.startContainer) : target
  if (word && !root.contains(word.commonAncestorContainer)) return null
  const sentence = origin?.closest(SENTENCE_SELECTOR) ?? null
  if (!sentence || !root.contains(sentence)) return null
  if (word && !sentence.contains(word.endContainer)) return null
  return sentence
}

/** Selects everything in `sentence`. */
export function selectSentence(sentence: Element, selection: Selection | null) {
  if (!selection) return
  const range = sentence.ownerDocument.createRange()
  range.selectNodeContents(sentence)
  selection.removeAllRanges()
  selection.addRange(range)
}

/** Mount once on a docs page: double-clicking a word in `[data-docs-zoom]` selects its sentence. */
export function SentenceSelect({ rootSelector = "[data-docs-zoom]" }: { rootSelector?: string }) {
  useEffect(() => {
    const onDoubleClick = (event: MouseEvent) => {
      if (event.defaultPrevented || autoMarkingActive()) return
      const target = elementOf(event.target as Node | null)
      const root = target?.closest(rootSelector)
      if (!root) return
      const selection = window.getSelection()
      const sentence = sentenceForDoubleClick(event, root, selection)
      if (sentence) selectSentence(sentence, selection)
    }
    document.addEventListener("dblclick", onDoubleClick)
    return () => document.removeEventListener("dblclick", onDoubleClick)
  }, [rootSelector])
  return null
}
