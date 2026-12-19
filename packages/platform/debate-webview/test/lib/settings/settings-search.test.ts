/** @vitest-environment jsdom */

import { describe, expect, it } from "vite-plus/test"
import {
  SETTINGS_SEARCH_MARK_CLASS,
  applySettingsDescriptionHighlights,
  settingsCategoryItemSearchText,
  settingsCategoryMatchesQuery,
  splitSettingsSearchMatch,
} from "../../../src/lib/settings/settings-search"

describe("settingsCategoryMatchesQuery", () => {
  it("matches tab labels and descriptions", () => {
    expect(settingsCategoryMatchesQuery("account", "Debate Account", "Passkeys and API keys.", "debate")).toBe(true)
    expect(settingsCategoryMatchesQuery("account", "Debate Account", "Passkeys and API keys.", "passkeys")).toBe(true)
    expect(settingsCategoryMatchesQuery("account", "Debate Account", "Passkeys and API keys.", "zzzz")).toBe(false)
  })

  it("matches editor setting item labels, descriptions, sections, and aliases (e.g. zoom)", () => {
    expect(settingsCategoryMatchesQuery("accessibility", "Accessibility", "Contrast, motion and readability overrides.", "zoom")).toBe(
      true,
    )
    expect(settingsCategoryMatchesQuery("accessibility", "Accessibility", "Contrast, motion and readability overrides.", "default document zoom")).toBe(
      true,
    )
    expect(settingsCategoryMatchesQuery("general", "Editor prefs", "Startup, language and general editor behavior.", "pinch")).toBe(
      true,
    )
  })

  it("matches site-tab item labels, helper text, and option names", () => {
    expect(settingsCategoryMatchesQuery("interfaces", "Interfaces", "Your plan…", "debate style")).toBe(false)
    expect(settingsCategoryMatchesQuery("account", "Debate Account", "Debate style…", "debate style")).toBe(true)
    expect(settingsCategoryMatchesQuery("interfaces", "Interfaces", "Your plan…", "flow auto-save")).toBe(false)
    expect(settingsCategoryMatchesQuery("interfaces", "Interfaces", "Your plan…", "flows already on my account")).toBe(false)
    expect(settingsCategoryMatchesQuery("interfaces", "Interfaces", "Your plan…", "minimal")).toBe(true)
    expect(settingsCategoryMatchesQuery("interfaces", "Interfaces", "Your plan…", "where each tool saves")).toBe(false)
    expect(settingsCategoryMatchesQuery("preferences", "Interfaces", "Your plan…", "filter tools")).toBe(false)
    expect(settingsCategoryMatchesQuery("preferences", "Interfaces", "Your plan…", "debate style")).toBe(false)
    expect(settingsCategoryMatchesQuery("sound-speech", "Sound & speech", "The read-aloud voice…", "kokoro")).toBe(true)
    expect(settingsCategoryMatchesQuery("sound-speech", "Sound & speech", "The read-aloud voice…", "minimal")).toBe(false)
    expect(settingsCategoryMatchesQuery("notifications", "Notifications", "Unsubscribe…", "daily best card")).toBe(true)
    expect(settingsCategoryMatchesQuery("privacy", "Privacy", "Whether your recordings…", "audio only")).toBe(true)
    expect(settingsCategoryMatchesQuery("privacy", "Privacy", "Whether your recordings…", "download your data")).toBe(true)
    expect(settingsCategoryMatchesQuery("privacy", "Privacy", "Whether your recordings…", "export")).toBe(true)
    expect(settingsCategoryMatchesQuery("privacy", "Privacy", "Whether your recordings…", "restore")).toBe(true)
    expect(settingsCategoryMatchesQuery("privacy", "Privacy", "Whether your recordings…", "import")).toBe(true)
    expect(settingsCategoryMatchesQuery("account", "Debate Account", "Passkeys…", "openrouter")).toBe(true)
    expect(settingsCategoryMatchesQuery("account", "Debate Account", "Passkeys…", "pro vip")).toBe(true)
    expect(settingsCategoryMatchesQuery("account", "Debate Account", "Passkeys…", "AI requests")).toBe(true)
    expect(settingsCategoryMatchesQuery("account", "Debate Account", "Passkeys…", "my team")).toBe(true)
    expect(settingsCategoryMatchesQuery("account", "Debate Account", "Passkeys…", "claim a school")).toBe(true)
    expect(settingsCategoryMatchesQuery("preferences", "General", "Your plan…", "my team")).toBe(false)
  })

  it("treats an empty query as a match", () => {
    expect(settingsCategoryMatchesQuery("privacy", "Privacy", "desc", "   ")).toBe(true)
  })
})

describe("settingsCategoryItemSearchText", () => {
  it("includes Default document zoom under accessibility", () => {
    const hay = settingsCategoryItemSearchText("accessibility")
    expect(hay).toContain("default document zoom")
    expect(hay).toContain("zoom")
  })

  it("returns empty for unknown categories", () => {
    expect(settingsCategoryItemSearchText("no-such-tab")).toBe("")
  })
})

describe("splitSettingsSearchMatch", () => {
  it("returns the whole string unmatched when the query is empty", () => {
    expect(splitSettingsSearchMatch("Default document zoom", "")).toEqual([
      { text: "Default document zoom", matched: false },
    ])
    expect(splitSettingsSearchMatch("Default document zoom", "   ")).toEqual([
      { text: "Default document zoom", matched: false },
    ])
  })

  it("splits on case-insensitive substring matches", () => {
    expect(splitSettingsSearchMatch("Default document zoom", "ZOOM")).toEqual([
      { text: "Default document ", matched: false },
      { text: "zoom", matched: true },
    ])
    expect(splitSettingsSearchMatch("zoom then Zoom again", "zoom")).toEqual([
      { text: "zoom", matched: true },
      { text: " then ", matched: false },
      { text: "Zoom", matched: true },
      { text: " again", matched: false },
    ])
  })

  it("escapes regex metacharacters in the query", () => {
    expect(splitSettingsSearchMatch("cost (est.) rising", "(est.)")).toEqual([
      { text: "cost ", matched: false },
      { text: "(est.)", matched: true },
      { text: " rising", matched: false },
    ])
  })
})

describe("applySettingsDescriptionHighlights", () => {
  it("wraps matching text in yellow marks inside .pmd-settings-row-desc", () => {
    const root = document.createElement("div")
    const desc = document.createElement("span")
    desc.className = "pmd-settings-row-desc"
    desc.textContent = "Default document zoom for new tabs."
    root.appendChild(desc)

    applySettingsDescriptionHighlights(root, "zoom")
    const marks = desc.querySelectorAll(`mark.${SETTINGS_SEARCH_MARK_CLASS}`)
    expect(marks).toHaveLength(1)
    expect(marks[0]!.textContent).toBe("zoom")
    expect(desc.textContent).toBe("Default document zoom for new tabs.")

    applySettingsDescriptionHighlights(root, "")
    expect(desc.querySelector("mark")).toBeNull()
    expect(desc.textContent).toBe("Default document zoom for new tabs.")
  })
})
