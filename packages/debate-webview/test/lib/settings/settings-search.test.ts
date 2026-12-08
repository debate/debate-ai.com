import { describe, expect, it } from "vitest"
import {
  settingsCategoryItemSearchText,
  settingsCategoryMatchesQuery,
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
    expect(settingsCategoryMatchesQuery("preferences", "General", "Your plan…", "debate style")).toBe(true)
    expect(settingsCategoryMatchesQuery("sound-speech", "Sound & speech", "UI sound effects…", "minimal")).toBe(true)
    expect(settingsCategoryMatchesQuery("sound-speech", "Sound & speech", "UI sound effects…", "kokoro")).toBe(true)
    expect(settingsCategoryMatchesQuery("notifications", "Notifications", "Unsubscribe…", "daily best card")).toBe(true)
    expect(settingsCategoryMatchesQuery("privacy", "Privacy", "Whether your recordings…", "audio only")).toBe(true)
    expect(settingsCategoryMatchesQuery("privacy", "Privacy", "Whether your recordings…", "download your data")).toBe(true)
    expect(settingsCategoryMatchesQuery("privacy", "Privacy", "Whether your recordings…", "export")).toBe(true)
    expect(settingsCategoryMatchesQuery("privacy", "Privacy", "Whether your recordings…", "restore")).toBe(true)
    expect(settingsCategoryMatchesQuery("privacy", "Privacy", "Whether your recordings…", "import")).toBe(true)
    expect(settingsCategoryMatchesQuery("account", "Debate Account", "Passkeys…", "openrouter")).toBe(true)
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
