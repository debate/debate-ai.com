// @vitest-environment jsdom
/**
 * Chord matching for Synergy Slayer / journal reading-tool shortcuts
 * (`packages/platform/debate-help-docs/components/guides/reading-tool-hotkeys.ts`).
 */
import { describe, expect, it } from "vite-plus/test"
import {
  READING_HOTKEYS,
  matchReadingHotkey,
  readingHotkeyLabel,
  withHotkeyTip,
} from "../../../../packages/platform/debate-help-docs/components/guides/reading-tool-hotkeys"

function key(init: KeyboardEventInit): KeyboardEvent {
  return new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init })
}

describe("reading-tool-hotkeys", () => {
  it("covers every Marks / Voice / References / Info tool with a unique chord", () => {
    const ids = READING_HOTKEYS.map((chord) => chord.id)
    expect(ids).toEqual([
      "marks-menu",
      "show-annotations",
      "auto-underline",
      "auto-highlight",
      "auto-short-highlight",
      "auto-emphasize",
      "minimize-unread",
      "ai-marks",
      "reset-marks",
      "remove-all-marks",
      "read-aloud",
      "references",
      "info",
    ])
    expect(new Set(READING_HOTKEYS.map((c) => c.label)).size).toBe(READING_HOTKEYS.length)
  })

  it("matches Alt+Shift letters and Ctrl/⌘+8, and rejects mixed modifiers", () => {
    expect(matchReadingHotkey(key({ key: "u", altKey: true, shiftKey: true }))).toBe("auto-underline")
    expect(matchReadingHotkey(key({ key: "U", altKey: true, shiftKey: true }))).toBe("auto-underline")
    expect(matchReadingHotkey(key({ key: "8", ctrlKey: true }))).toBe("minimize-unread")
    expect(matchReadingHotkey(key({ key: "8", metaKey: true }))).toBe("minimize-unread")
    expect(matchReadingHotkey(key({ key: "v", altKey: true, shiftKey: true }))).toBe("read-aloud")
    expect(matchReadingHotkey(key({ key: "u", altKey: true, shiftKey: true, ctrlKey: true }))).toBeNull()
    expect(matchReadingHotkey(key({ key: "8", ctrlKey: true, altKey: true }))).toBeNull()
    expect(matchReadingHotkey(key({ key: "u" }))).toBeNull()
  })

  it("formats tip labels with the chord", () => {
    expect(readingHotkeyLabel("read-aloud")).toBe("Alt Shift V")
    expect(withHotkeyTip("Read this page aloud", "read-aloud")).toBe("Read this page aloud (Alt Shift V)")
  })
})
