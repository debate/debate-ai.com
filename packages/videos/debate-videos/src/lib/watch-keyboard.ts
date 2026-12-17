/**
 * @fileoverview Keyboard helpers for the full-page watch player.
 *
 * Play/pause on the watch page is Space rather than a toolbar button; these
 * helpers decide when that shortcut should yield to typing.
 */

/**
 * True when the event target is (or sits inside) a field where Space should
 * type or open a control instead of toggling play/pause — inputs, textareas,
 * selects, contenteditable, and ARIA text-entry roles.
 */
export function isWatchTextEntryTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false
  if (target.closest("input, textarea, select")) return true
  const editable = target.closest("[contenteditable]")
  if (editable instanceof HTMLElement) {
    const mode = editable.getAttribute("contenteditable")
    if (mode !== "false") return true
  }
  return Boolean(target.closest('[role="textbox"], [role="searchbox"], [role="combobox"]'))
}
