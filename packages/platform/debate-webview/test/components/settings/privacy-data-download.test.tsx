/** @vitest-environment jsdom */
/**
 * Settings → Privacy → Download your data: links to the account exports
 * (`GET /api/settings/saved-data?export=all|settings`) when signed in, a
 * sign-in prompt otherwise.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test"

import {
  DATA_EXPORT_LINKS,
  PrivacySettingsSection,
} from "../../../src/components/settings/sections/PrivacySettingsSection"
import { DEFAULT_RECORDING_PRIVACY } from "../../../src/lib/privacy/recording-release"
import { bodyText, cleanup, flush, installDomShims, mockFetch, mount } from "../../helpers/dom"

beforeAll(installDomShims)
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function signedInRoutes() {
  return mockFetch([
    { match: "/api/settings/privacy/deletion-requests", method: "GET", respond: { requests: [] } },
    { match: "/api/settings/privacy", method: "GET", respond: { privacy: DEFAULT_RECORDING_PRIVACY } },
  ])
}

const downloadSection = () =>
  document.querySelector<HTMLElement>("section[aria-labelledby='privacy-download-heading']")
const exportLinks = () => Array.from(document.querySelectorAll<HTMLAnchorElement>("a[data-export]"))

describe("DATA_EXPORT_LINKS", () => {
  it("points at the everything and settings-only exports", () => {
    expect(DATA_EXPORT_LINKS.map((link) => [link.id, link.href])).toEqual([
      ["all", "/api/settings/saved-data?export=all"],
      ["settings", "/api/settings/saved-data?export=settings"],
    ])
  })

  it("gives every link a label and a hint", () => {
    for (const link of DATA_EXPORT_LINKS) {
      expect(link.label.trim()).not.toBe("")
      expect(link.hint.trim()).not.toBe("")
    }
  })
})

describe("PrivacySettingsSection download your data", () => {
  it("lists both downloads as download links when signed in", async () => {
    signedInRoutes()
    mount(<PrivacySettingsSection accountName="Ada" signedIn />)
    await flush()

    expect(downloadSection()).not.toBeNull()
    expect(bodyText()).toContain("Download your data")
    const links = exportLinks()
    expect(links.map((a) => a.getAttribute("data-export"))).toEqual(["all", "settings"])
    expect(links.map((a) => a.getAttribute("href"))).toEqual([
      "/api/settings/saved-data?export=all",
      "/api/settings/saved-data?export=settings",
    ])
    expect(links.map((a) => a.textContent)).toEqual(["Download everything", "Download settings only"])
    for (const link of links) expect(link.hasAttribute("download")).toBe(true)
    expect(bodyText()).toContain("Nothing on this device only is included.")
  })

  it("shows a sign-in prompt and no download links when signed out", async () => {
    mockFetch([{ match: "/api/settings/privacy", respond: {}, status: 401 }])
    mount(<PrivacySettingsSection />)
    await flush()

    expect(downloadSection()).not.toBeNull()
    expect(exportLinks()).toEqual([])
    expect(bodyText()).toContain("to download a copy of the data saved to your account, or restore one.")
    const signIn = Array.from(downloadSection()!.querySelectorAll("a")).find((a) => a.textContent === "Sign in")
    expect(signIn?.getAttribute("href")).toBe("/login")
  })

  it("sits between the privacy policy and the deletion request box", async () => {
    signedInRoutes()
    mount(<PrivacySettingsSection signedIn />)
    await flush()

    const headings = Array.from(document.querySelectorAll("h4")).map((h) => h.textContent?.trim())
    const policy = headings.indexOf("Privacy policy")
    const download = headings.indexOf("Download your data")
    expect(policy).toBeGreaterThanOrEqual(0)
    expect(download).toBe(policy + 1)
    expect(headings.slice(download + 1).some((h) => h === "Request deletion of your data")).toBe(true)
  })

  it("fetches nothing for the downloads themselves", async () => {
    const { calls } = signedInRoutes()
    mount(<PrivacySettingsSection signedIn />)
    await flush()
    expect(calls.some((call) => call.url.includes("/api/settings/saved-data"))).toBe(false)
  })
})
