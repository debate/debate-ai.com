/**
 * @fileoverview What Shared Cites Read aloud speaks for a card: cite tag, then
 * underlined / highlighted runs (fallback: body text). Mirrors help-docs
 * `card-voice-text` without importing that package.
 */

/** Never read: stats lines and elided recovery text. */
const SKIP_SELECTOR = ".stats, .debate-elided"

function tidy(text: string): string {
  return text.replace(/\s+/g, " ").trim()
}

/** Underlined (`<u>`) and highlighted (`<mark>`) runs, in document order. */
export function underlinedCardText(root: Element): string {
  const runs = Array.from(root.querySelectorAll("u, mark")).filter(
    (el) => !el.closest(SKIP_SELECTOR) && !el.closest("u mark, mark u"),
  )
  // Prefer top-level runs: skip a mark nested inside a u (or the reverse) so
  // nested markup is not spoken twice.
  const top = runs.filter((el) => {
    const nest = el.parentElement?.closest("u, mark")
    return !nest || !root.contains(nest) || nest === el
  })
  return tidy(top.map((el) => el.textContent ?? "").join(" "))
}

/** `Node.DOCUMENT_POSITION_FOLLOWING` — numeric so linkedom / workers need no Node globals. */
const DOCUMENT_POSITION_FOLLOWING = 4

function cardBodyText(root: Element): string {
  const card = root.querySelector(".debate-card") ?? root
  const paragraphs = Array.from(card.querySelectorAll("p")).filter((p) => !p.closest(SKIP_SELECTOR))
  const hr = card.querySelector("hr")
  const body = hr
    ? paragraphs.filter((p) => hr.compareDocumentPosition(p) & DOCUMENT_POSITION_FOLLOWING)
    : paragraphs.filter(
        (p) =>
          !(
            p.children.length === 1 &&
            p.firstElementChild?.tagName === "EM" &&
            tidy(p.textContent ?? "") === tidy(p.firstElementChild.textContent ?? "")
          ),
      )
  return tidy(body.map((p) => p.textContent ?? "").join(" "))
}

/**
 * Texts Read aloud speaks, in order: spoken cite tag, then underlined /
 * highlighted card text (or body fallback).
 */
export function cardVoiceTexts(
  spoken: string | undefined,
  cardHtml: string | undefined,
  doc: Document = document,
): string[] {
  const texts: string[] = []
  if (spoken?.trim()) texts.push(`${spoken.trim()}.`)
  if (cardHtml) {
    const root = doc.createElement("div")
    root.innerHTML = cardHtml
    const text = underlinedCardText(root) || cardBodyText(root)
    if (text) texts.push(text)
  }
  return texts
}
