// @vitest-environment jsdom
/**
 * @fileoverview Render test for `UserSettingsPanel` — the debate
 * style/font size/font family/colour theme/light-dark form that
 * `packages/platform/debate-help-docs/content/docs/features/app-ui#user-settings.mdx`'s
 * "What it no longer shows" flagged as having lost its only surface when
 * `/settings` became the Debate Editor's settings page. The panel
 * itself was never touched by that migration — it just stopped being
 * mounted anywhere — so this pins that it still renders every field and
 * still applies a signed-in account's saved `debateStyle`/`fontSize` back
 * into the local store on mount, now that `app/settings/preferences/page.tsx`
 * and the dock's "Debate Preferences" row (`components/layout/CategoryDock.tsx`)
 * give it somewhere to run.
 *
 * Loads `fetchUserSettings()` inside a `useEffect` on mount, so — like
 * `FlowEditLogPanel.test.tsx` — this needs a real `jsdom` + `react-dom/client`
 * render flushed with `act`, not `renderToStaticMarkup`. Radix `Select`'s
 * displayed value only reflects an item that has actually mounted inside an
 * opened dropdown, so assertions here stick to always-rendered text (labels,
 * hint copy, the signed-in/out status line) rather than a Select's current
 * selection.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { createElement } from "react"
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"

import { UserSettingsPanel } from "../src/panels/UserSettingsPanel"
import { resetAccountPreferencesForTests } from "../src/state/accountPreferences"
import { readLocalUserSettings } from "../src/state/userSettings"
import { settings } from "../src/state/settings"
import { createDefaultCustomTheme, readCustomThemes, upsertCustomTheme } from "../src/state/customThemes"
import { LEGACY_FLOW_AUTO_SAVE_ENABLED_KEY, readFlowAutoSaveMode } from "../src/state/flowAutoSaveSettings"

let container: HTMLDivElement
let root: Root

async function renderPanel(props?: { fields?: readonly string[] }): Promise<string> {
  await act(async () => {
    root.render(createElement(UserSettingsPanel, props as never))
  })
  return container.innerHTML
}

function stubFetchSignedOut() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: false, status: 401, json: async () => ({}) })) as unknown as typeof fetch,
  )
}

function stubFetchSignedIn(remote: Record<string, unknown>) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, status: 200, json: async () => remote })) as unknown as typeof fetch,
  )
}

beforeEach(() => {
  localStorage.clear()
  resetAccountPreferencesForTests()
  // Reset the module-level `settings` singleton (shared across every test
  // file that imports `debate-round`) back to its defaults so a prior
  // test's applied values can't leak into this one.
  settings.setValue("debateStyle", 0)
  settings.setValue("fontSize", 14)
  container = document.createElement("div")
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  localStorage.clear()
  settings.setValue("debateStyle", 0)
  settings.setValue("fontSize", 14)
  vi.unstubAllGlobals()
})

describe("UserSettingsPanel", () => {
  it("renders the debate style, font size, font family, colour theme and light/dark mode rows", async () => {
    stubFetchSignedOut()
    const html = await renderPanel()

    expect(html).toContain("Debate style")
    expect(html).toContain("Font size")
    expect(html).toContain("Font family")
    expect(html).toContain("Color theme")
    expect(html).toContain("Light / dark mode")
    // The one field that never reaches the account, per `fontSettings.ts`.
    expect(html).toContain("this one isn't saved to your account")
  })

  it("does not expose a Flow auto-save control in the preferences form", async () => {
    stubFetchSignedOut()
    const html = await renderPanel()

    expect(html).not.toContain("Flow auto-save")
    expect(html).not.toContain("Flows already on my account")
    expect(container.querySelector("#settings-flow-auto-save-mode")).toBeNull()
    expect(container.querySelector("#settings-flow-auto-save")).toBeNull()
    expect(html).not.toContain("Auto-save flows to my account")
  })

  it("seeds an account with no auto-save mode from a legacy checkbox opt-out", async () => {
    localStorage.setItem(LEGACY_FLOW_AUTO_SAVE_ENABLED_KEY, "off")
    stubFetchSignedIn({ debateStyle: 0, fontSize: 14, colorTheme: "default", themeMode: "light", flowAutoSave: null })

    await renderPanel()

    const puts = vi
      .mocked(fetch)
      .mock.calls.filter(([, init]) => (init as RequestInit | undefined)?.method === "PUT")
      .map(([, init]) => JSON.parse(String((init as RequestInit).body)))
    expect(puts).toContainEqual({ flowAutoSave: "off" })
  })

  it("lets the account's auto-save mode replace a legacy checkbox opt-out on this device", async () => {
    localStorage.setItem(LEGACY_FLOW_AUTO_SAVE_ENABLED_KEY, "off")
    stubFetchSignedIn({ debateStyle: 0, fontSize: 14, colorTheme: "default", themeMode: "light", flowAutoSave: "all" })

    await renderPanel()

    expect(readFlowAutoSaveMode()).toBe("all")
    expect(localStorage.getItem(LEGACY_FLOW_AUTO_SAVE_ENABLED_KEY)).toBeNull()
  })

  it("shows the local-only status line when signed out", async () => {
    stubFetchSignedOut()
    const html = await renderPanel()

    expect(html).toContain("Signed out — changes apply to this browser only.")
    expect(html).not.toContain("Signed in — changes sync to your account.")
  })

  it("applies a signed-in account's saved debateStyle/fontSize back into the local store on mount", async () => {
    stubFetchSignedIn({ debateStyle: 3, fontSize: 18, colorTheme: "cyberpunk", themeMode: "dark" })

    const html = await renderPanel()

    expect(html).toContain("Signed in — changes sync to your account.")
    // This is exactly the data flow the missing UI surface had orphaned:
    // an account's already-stored preference reaching the local editor
    // state that `DebateRoundPanel`/`SpeechHeaderBar`/`useFlowEffects` read.
    expect(readLocalUserSettings()).toEqual({ debateStyle: 3, fontSize: 18 })
  })

  it("keeps an account load failure from blocking the form", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("network error")
      }) as unknown as typeof fetch,
    )

    const html = await renderPanel()

    expect(html).toContain("Debate style")
    expect(html).toContain("Signed out — changes apply to this browser only.")
  })

  it("can render only the debate style row for Settings → Debate Account", async () => {
    stubFetchSignedOut()
    const html = await renderPanel({ fields: ["debateStyle"] })

    expect(html).toContain("Debate style")
    expect(html).toContain("Already-created flows won't be affected by this setting.")
    expect(html).not.toContain("Font size")
    expect(html).not.toContain("Font family")
    expect(html).not.toContain("Color theme")
    expect(html).not.toContain("Light / dark mode")
    expect(html).not.toContain("Flow auto-save")
  })

  it("can omit debate style for Settings → Interfaces display preferences", async () => {
    stubFetchSignedOut()
    const html = await renderPanel({
      fields: ["fontSize", "fontFamily", "colorTheme", "themeMode"],
    })

    expect(html).not.toContain("Debate style")
    expect(html).toContain("Font size")
    expect(html).toContain("Font family")
    expect(html).toContain("Color theme")
    expect(html).toContain("Light / dark mode")
  })

  it("saves a renamed legacy custom theme under its new id", async () => {
    stubFetchSignedOut()
    const { syncId: _none, ...theme } = createDefaultCustomTheme("My theme")
    localStorage.setItem("custom-themes", JSON.stringify([{ ...theme, id: "custom-my-theme" }]))
    localStorage.setItem("color-theme", "custom-my-theme")
    await renderPanel()

    const [upgraded] = readCustomThemes()
    expect(upgraded!.id).not.toBe("custom-my-theme")
    const save = [...container.querySelectorAll("button")].find((button) => button.textContent?.trim() === "Save")!
    await act(async () => save.click())
    expect(localStorage.getItem("color-theme")).toBe(upgraded!.id)
  })

  describe("custom colour theme and the account", () => {
    const remote = { debateStyle: 0, fontSize: 14, themeMode: "light", flowAutoSave: "saved" }
    /** An account that stores what is PUT and answers with the whole row, as `/api/settings` does. */
    function stubAccount(colorTheme: string) {
      const row: Record<string, unknown> = { ...remote, colorTheme }
      vi.stubGlobal(
        "fetch",
        vi.fn(async (_url: string, init?: RequestInit) => {
          if (init?.method === "PUT") Object.assign(row, JSON.parse(String(init.body)))
          return { ok: true, status: 200, json: async () => ({ ...row }) }
        }) as unknown as typeof fetch,
      )
      return row
    }
    const click = async (label: string) => {
      const button = [...container.querySelectorAll("button")].find((el) => el.textContent?.trim() === label)!
      await act(async () => button.click())
    }

    it("shows the account's custom theme when its colours are here", async () => {
      const theme = upsertCustomTheme(createDefaultCustomTheme("Ocean"))
      stubAccount(theme.id)
      await renderPanel()
      expect(localStorage.getItem("color-theme")).toBe(theme.id)
    })

    it("saves the selected custom theme to the account", async () => {
      const theme = upsertCustomTheme(createDefaultCustomTheme("Ocean"))
      localStorage.setItem("color-theme", theme.id)
      const row = stubAccount("cyberpunk")
      await renderPanel()
      await click("Save")
      expect(row.colorTheme).toBe(theme.id)
      expect(localStorage.getItem("color-theme-account")).toBe(theme.id)
      expect(container.innerHTML).toContain("Saved to your account.")
    })

    it("doesn't replace the account's custom theme while its colours haven't arrived", async () => {
      const row = stubAccount("custom-elsewhere-0123456789")
      await renderPanel()
      expect(localStorage.getItem("color-theme")).toBe("nature")
      await click("Save")
      expect(row.colorTheme).toBe("custom-elsewhere-0123456789")
      expect(localStorage.getItem("color-theme")).toBe("nature")
    })

    it("does replace it after an explicit reset", async () => {
      const row = stubAccount("custom-elsewhere-0123456789")
      await renderPanel()
      await click("Reset to defaults")
      await click("Save")
      expect(row.colorTheme).toBe("nature")
    })

    it("keeps settings whose save failed, says so, and sends them on the next visit", async () => {
      const row = stubAccount("cyberpunk")
      const account = fetch
      await renderPanel()
      await click("Reset to defaults")
      vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 503, json: async () => ({ error: "Busy." }) })))
      await click("Save")
      expect(container.innerHTML).toContain("Busy. Your choice is kept in this browser and will be sent again.")
      expect(row.colorTheme).toBe("cyberpunk")

      act(() => root.unmount())
      resetAccountPreferencesForTests()
      vi.stubGlobal("fetch", account)
      root = createRoot(container)
      await renderPanel()
      expect(localStorage.getItem("color-theme")).toBe("nature")
      expect(row.colorTheme).toBe("nature")
    })

    it("sends only what was changed when the account couldn't be loaded", async () => {
      const row = stubAccount("cyberpunk")
      const account = fetch
      row.fontSize = 20
      localStorage.setItem("color-theme", "twitter")
      vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 503, json: async () => ({ error: "Busy." }) })))
      await renderPanel()
      vi.stubGlobal("fetch", account)
      await click("Reset to defaults")
      await click("Save")
      expect(row).toMatchObject({ colorTheme: "nature", fontSize: 20 })
      const puts = vi.mocked(account).mock.calls.flatMap(([, init]) => (init?.method === "PUT" ? [JSON.parse(String(init.body))] : []))
      expect(puts).toEqual([{ fontFamily: "system-default" }, { colorTheme: "nature" }])
    })

    it("doesn't promise to resend a value the account refused", async () => {
      stubAccount("cyberpunk")
      await renderPanel()
      vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 400, json: async () => ({ error: "Not a theme." }) })))
      await click("Save")
      expect(container.innerHTML).toContain("Not a theme.")
      expect(container.innerHTML).not.toContain("will be sent again")
    })
  })
})
