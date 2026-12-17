/**
 * @file reading-tool-hotkeys.ts
 * @description Keyboard shortcuts for the Synergy Slayer / journal reading
 * tools in the docs header toolbar (Marks, Voice, References, Info).
 *
 * Chord family:
 * - **Alt+Shift+letter** for chrome toggles (same family as the editor's
 *   Read aloud / `toggleVoice` binding `Alt-Shift-V`).
 * - **Ctrl/⌘+8** for Minimize unread (same chord as the editor's shrink).
 * - Marks undo/redo stay on Ctrl/⌘+Z and Ctrl/⌘+Shift+Z (see `mark-history.ts`).
 *
 * Ignored while typing in a field. Browser-reserved chords (F11/F12,
 * Ctrl/⌘+Shift+R, …) are avoided on purpose.
 */
export type ReadingHotkeyId =
  | "marks-menu"
  | "show-annotations"
  | "auto-underline"
  | "auto-highlight"
  | "auto-short-highlight"
  | "auto-emphasize"
  | "minimize-unread"
  | "ai-marks"
  | "reset-marks"
  | "remove-all-marks"
  | "read-aloud"
  | "references"
  | "info"

export type ReadingHotkeyChord = {
  id: ReadingHotkeyId
  /** Letter or named key (`Backspace`, `8`, …), matched case-insensitively. */
  key: string
  alt?: boolean
  shift?: boolean
  /** Ctrl on Windows/Linux, ⌘ on macOS. */
  mod?: boolean
  /** Shown next to menu rows and in tooltips (`Alt Shift U`, `Ctrl/⌘ 8`). */
  label: string
}

/** Every reading-tool shortcut, in toolbar / menu order. */
export const READING_HOTKEYS: readonly ReadingHotkeyChord[] = [
  { id: "marks-menu", key: "m", alt: true, shift: true, label: "Alt Shift M" },
  { id: "show-annotations", key: "a", alt: true, shift: true, label: "Alt Shift A" },
  { id: "auto-underline", key: "u", alt: true, shift: true, label: "Alt Shift U" },
  { id: "auto-highlight", key: "h", alt: true, shift: true, label: "Alt Shift H" },
  { id: "auto-short-highlight", key: "s", alt: true, shift: true, label: "Alt Shift S" },
  { id: "auto-emphasize", key: "e", alt: true, shift: true, label: "Alt Shift E" },
  { id: "minimize-unread", key: "8", mod: true, label: "Ctrl/⌘ 8" },
  { id: "ai-marks", key: "g", alt: true, shift: true, label: "Alt Shift G" },
  { id: "reset-marks", key: "d", alt: true, shift: true, label: "Alt Shift D" },
  { id: "remove-all-marks", key: "Backspace", alt: true, shift: true, label: "Alt Shift Backspace" },
  { id: "read-aloud", key: "v", alt: true, shift: true, label: "Alt Shift V" },
  { id: "references", key: "r", alt: true, shift: true, label: "Alt Shift R" },
  { id: "info", key: "i", alt: true, shift: true, label: "Alt Shift I" },
] as const

const byId = Object.fromEntries(READING_HOTKEYS.map((chord) => [chord.id, chord])) as Record<
  ReadingHotkeyId,
  ReadingHotkeyChord
>

/** The display label for one shortcut (menu `kbd`, tooltips). */
export function readingHotkeyLabel(id: ReadingHotkeyId): string {
  return byId[id].label
}

const FIELDS = "input, textarea, select, [contenteditable]:not([contenteditable=false])"

/** Whether the keystroke is meant for a text field. */
export function isTypingTarget(target: EventTarget | null): boolean {
  return target instanceof Element && !!target.closest(FIELDS)
}

function chordMatches(event: KeyboardEvent, chord: ReadingHotkeyChord): boolean {
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key
  const want = chord.key.length === 1 ? chord.key.toLowerCase() : chord.key
  if (key !== want) return false
  if (!!chord.alt !== event.altKey) return false
  if (!!chord.shift !== event.shiftKey) return false
  const mod = event.ctrlKey || event.metaKey
  if (!!chord.mod !== mod) return false
  // Alt+Shift chords must not also hold Ctrl/⌘; Mod chords must not also hold Alt.
  if (chord.alt && mod) return false
  if (chord.mod && event.altKey) return false
  return true
}

/**
 * Which reading-tool shortcut a keystroke is, or null. Leaves field typing and
 * already-handled events alone.
 */
export function matchReadingHotkey(event: KeyboardEvent): ReadingHotkeyId | null {
  if (event.defaultPrevented || isTypingTarget(event.target)) return null
  for (const chord of READING_HOTKEYS) {
    if (chordMatches(event, chord)) return chord.id
  }
  return null
}

/** Appends `(shortcut)` to a tip when the binding exists. */
export function withHotkeyTip(tip: string, id: ReadingHotkeyId): string {
  return `${tip} (${readingHotkeyLabel(id)})`
}
