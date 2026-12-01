/**
 * @file clipboard.ts
 * @description Copy text to the clipboard: the async Clipboard API, then a
 * selection-based copy for an insecure page or a denied permission. Used by
 * the reference Copy button and the journal's Copy citation button.
 */

/** Resolves to whether the text was copied. */
export async function writeClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // Fall through to the selection-based copy (an insecure page or a denied permission).
  }
  try {
    const area = document.createElement("textarea")
    area.value = text
    area.setAttribute("readonly", "")
    area.style.cssText = "position:fixed;top:0;left:0;opacity:0"
    document.body.append(area)
    area.select()
    const ok = document.execCommand("copy")
    area.remove()
    return ok
  } catch {
    return false
  }
}
