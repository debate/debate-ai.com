/** @vitest-environment jsdom */
/**
 * Settings → Privacy → Download your data → Restore from a download: posts a
 * downloaded file to `POST /api/settings/saved-data` and reports the answer.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test"

import { PrivacySettingsSection } from "../../../src/components/settings/sections/PrivacySettingsSection"
import { RESTORE_ENDPOINT, RestoreFromDownload } from "../../../src/components/settings/sections/RestoreFromDownload"
import { DEFAULT_RECORDING_PRIVACY } from "../../../src/lib/privacy/recording-release"
import { publishToolSyncSnapshot, resetToolSyncSnapshot } from "../../../src/lib/tools/tool-sync-store"
import { bodyText, button, cleanup, flush, installDomShims, mockFetch, mount, type Route } from "../../helpers/dom"

beforeAll(installDomShims)
afterEach(() => {
  cleanup()
  resetToolSyncSnapshot()
  vi.restoreAllMocks()
})

const fileInput = () => document.querySelector<HTMLInputElement>("input[type='file'][aria-label='Downloaded file to restore']")

/** Picks `content` as the file in the restore input, as a user choosing it would. */
async function pickFile(content: string, name = "debate-ai-export.json") {
  const input = fileInput()
  if (!input) throw new Error("no restore file input")
  const file = new File([content], name, { type: "application/json" })
  Object.defineProperty(input, "files", { configurable: true, value: [file] })
  input.dispatchEvent(new Event("change", { bubbles: true }))
  await flush(10)
}

function restoreRoute(respond: unknown, status = 200): Route {
  return { match: RESTORE_ENDPOINT, method: "POST", respond, status }
}

describe("RestoreFromDownload", () => {
  it("offers a JSON file picker behind a Restore button", () => {
    mount(<RestoreFromDownload />)
    expect(button("Restore from a download…")).toBeTruthy()
    expect(fileInput()?.getAttribute("accept")).toBe("application/json,.json")
    expect(bodyText()).toContain("Nothing already saved is replaced")
  })

  it("opens the file picker from the button", () => {
    mount(<RestoreFromDownload />)
    const click = vi.spyOn(fileInput()!, "click")
    button("Restore from a download…").click()
    expect(click).toHaveBeenCalledTimes(1)
  })

  it("posts the file's text as JSON and reports what came back", async () => {
    const { calls } = mockFetch([
      restoreRoute({
        restored: { docs: 1, flows: 2 },
        restoredToolRecords: 0,
        restoredMoreSavedWork: { quickCards: 3 },
        restoredSettings: ["Color theme"],
        skipped: [],
      }),
    ])
    const onRestored = vi.fn()
    mount(<RestoreFromDownload onRestored={onRestored} />)
    await pickFile('{"exportedAt":"2026-12-01T00:00:00.000Z","docs":[]}')

    expect(calls).toHaveLength(1)
    expect(calls[0].method).toBe("POST")
    expect(calls[0].body).toEqual({ exportedAt: "2026-12-01T00:00:00.000Z", docs: [] })
    expect((calls[0].init?.headers as Record<string, string>)["Content-Type"]).toBe("application/json")
    const status = document.querySelector("[role='status']")
    expect(status?.textContent).toContain("Restored 1 document, 2 flows, 3 quick cards and 1 setting.")
    expect(status?.textContent).toContain("Restored settings: Color theme.")
    expect(status?.textContent).toContain("Reason Editor")
    expect(onRestored).toHaveBeenCalledTimes(1)
  })

  it("says nothing new and doesn't call onRestored when everything was already there", async () => {
    mockFetch([
      restoreRoute({
        restored: {},
        skipped: [
          { kind: "docs", title: "Aff case", reason: "Already in your account." },
          { kind: "settings", title: "Fonts", reason: "Your account already has this setting." },
        ],
      }),
    ])
    const onRestored = vi.fn()
    mount(<RestoreFromDownload onRestored={onRestored} />)
    await pickFile("{}")

    expect(bodyText()).toContain("Nothing new to restore.")
    expect(bodyText()).toContain("Skipped 2")
    const skipped = Array.from(document.querySelectorAll("ul[aria-label='Skipped items'] li")).map((li) => li.textContent)
    expect(skipped).toEqual(["Aff case — Already in your account.", "Fonts — Your account already has this setting."])
    expect(onRestored).not.toHaveBeenCalled()
  })

  it("re-runs the tool-data sync when tool records came back", async () => {
    const resync = vi.fn()
    publishToolSyncSnapshot({ enabled: true, reconciled: true, results: [], resync })
    mockFetch([restoreRoute({ restored: {}, restoredToolRecords: 4, skipped: [] })])
    mount(<RestoreFromDownload />)
    await pickFile("{}")

    expect(bodyText()).toContain("Restored 4 tool data records.")
    expect(resync).toHaveBeenCalledTimes(1)
  })

  it("doesn't re-sync when no tool records came back", async () => {
    const resync = vi.fn()
    publishToolSyncSnapshot({ enabled: true, reconciled: true, results: [], resync })
    mockFetch([restoreRoute({ restored: { rounds: 1 }, skipped: [] })])
    mount(<RestoreFromDownload />)
    await pickFile("{}")
    expect(resync).not.toHaveBeenCalled()
  })

  it("shows the route's error, such as a file that isn't an export", async () => {
    mockFetch([restoreRoute({ error: "This isn't a Debate AI export file." }, 400)])
    mount(<RestoreFromDownload />)
    await pickFile('{"hello":1}')

    expect(document.querySelector("[role='alert']")?.textContent).toBe("This isn't a Debate AI export file.")
    expect(document.querySelector("[role='status']")).toBeNull()
  })

  it("falls back to a generic error when the answer isn't a report", async () => {
    mockFetch([restoreRoute(new Response("<html>oops</html>", { status: 502 }))])
    mount(<RestoreFromDownload />)
    await pickFile("{}")
    expect(document.querySelector("[role='alert']")?.textContent).toBe("Couldn't restore this file. Try again later.")
  })

  it("falls back to a generic error when the request fails", async () => {
    globalThis.fetch = vi.fn(async () => {
      throw new TypeError("offline")
    }) as unknown as typeof fetch
    mount(<RestoreFromDownload />)
    await pickFile("{}")
    expect(document.querySelector("[role='alert']")?.textContent).toBe("Couldn't restore this file. Try again later.")
  })

  it("does nothing when the picker is closed without a file", async () => {
    const { calls } = mockFetch([])
    mount(<RestoreFromDownload />)
    const input = fileInput()!
    Object.defineProperty(input, "files", { configurable: true, value: [] })
    input.dispatchEvent(new Event("change", { bubbles: true }))
    await flush()
    expect(calls).toEqual([])
    expect(button("Restore from a download…")).toBeTruthy()
  })
})

describe("PrivacySettingsSection restore", () => {
  function privacyRoutes(): Route[] {
    return [
      { match: "/api/settings/privacy/deletion-requests", method: "GET", respond: { requests: [] } },
      { match: "/api/settings/privacy", method: "GET", respond: { privacy: DEFAULT_RECORDING_PRIVACY } },
    ]
  }

  it("puts Restore inside Download your data when signed in", async () => {
    mockFetch(privacyRoutes())
    mount(<PrivacySettingsSection signedIn />)
    await flush()
    const section = document.querySelector("section[aria-labelledby='privacy-download-heading']")
    expect(section?.querySelector("[data-testid='privacy-restore']")).not.toBeNull()
  })

  it("has no Restore when signed out", async () => {
    mockFetch([{ match: "/api/settings/privacy", respond: {}, status: 401 }])
    mount(<PrivacySettingsSection />)
    await flush()
    expect(document.querySelector("[data-testid='privacy-restore']")).toBeNull()
    expect(fileInput()).toBeNull()
  })
})
