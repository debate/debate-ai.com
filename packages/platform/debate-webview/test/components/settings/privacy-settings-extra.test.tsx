/** @vitest-environment jsdom */
import { act } from "react"
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test"

import { PrivacySettingsSection } from "../../../src/components/settings/sections/PrivacySettingsSection"
import { DEFAULT_RECORDING_PRIVACY, RECORDING_RELEASE_VERSION, type RecordingPrivacy } from "../../../src/lib/privacy/recording-release"
import { bodyText, change, click, cleanup, flush, installDomShims, mockFetch, mount } from "../../helpers/dom"

beforeAll(installDomShims)
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const released: RecordingPrivacy = {
  ...DEFAULT_RECORDING_PRIVACY,
  release: "released",
  releaseVersion: RECORDING_RELEASE_VERSION,
  releasedAt: "2026-02-03T12:00:00Z",
}

const radio = (name: string, value: string) =>
  document.querySelector<HTMLInputElement>(`input[type=radio][name='${name}'][value='${value}']`)!
const usernameInput = () => document.querySelector<HTMLInputElement>("input[aria-label='Public username']")!

function blur(el: Element) {
  act(() => {
    el.dispatchEvent(new FocusEvent("focusout", { bubbles: true }))
  })
}

function routes(privacy: RecordingPrivacy, requests: unknown = { requests: [] }, requestsStatus = 200) {
  const current = { value: privacy }
  return mockFetch([
    { match: "/api/settings/privacy/deletion-requests", method: "GET", respond: requests, status: requestsStatus },
    {
      match: "/api/settings/privacy",
      method: "PUT",
      respond: ({ body }: { body: unknown }) => {
        current.value = { ...current.value, ...(body as Partial<RecordingPrivacy>) }
        return { privacy: current.value }
      },
    },
    { match: "/api/settings/privacy", method: "GET", respond: () => ({ privacy: current.value }) },
  ])
}

describe("PrivacySettingsSection choices", () => {
  it("withdraws the release, and saves audio and video, anonymous credit and first-initial names", async () => {
    const { calls } = routes({ ...released, credit: "real-name", media: "audio-only", realNameFormat: "full" })
    mount(<PrivacySettingsSection accountName="Ada Lovelace" />)
    await flush()
    const lastPut = () => calls.filter((call) => call.method === "PUT").at(-1)?.body

    click(radio("media", "audio-video"))
    await flush()
    expect(lastPut()).toEqual({ media: "audio-video" })

    click(radio("realNameFormat", "first-initial"))
    await flush()
    expect(lastPut()).toEqual({ realNameFormat: "first-initial" })

    click(radio("credit", "anonymous"))
    await flush()
    expect(lastPut()).toEqual({ credit: "anonymous" })

    click(radio("release", "not-released"))
    await flush()
    expect(lastPut()).toEqual({ release: "not-released" })
  })

  it("does not save a blank username on blur while it is the active credit, but does when it is not", async () => {
    const { calls } = routes({ ...released, credit: "username", username: "debater42" })
    mount(<PrivacySettingsSection />)
    await flush()
    change(usernameInput(), "   ")
    blur(usernameInput())
    await flush()
    expect(calls.some((call) => call.method === "PUT")).toBe(false)
  })

  it("clears a username that is not the active credit", async () => {
    const { calls } = routes({ ...released, credit: "anonymous", username: "old" })
    mount(<PrivacySettingsSection />)
    await flush()
    change(usernameInput(), "")
    blur(usernameInput())
    await flush()
    expect(calls.filter((call) => call.method === "PUT").at(-1)?.body).toEqual({ username: "" })
  })

  it("shows a non-Error load failure as text and falls back to the defaults", async () => {
    globalThis.fetch = vi.fn().mockRejectedValue("network down") as unknown as typeof fetch
    mount(<PrivacySettingsSection />)
    await flush()
    expect(bodyText()).toContain("network down")
    expect(radio("release", "not-released").checked).toBe(true)
  })

  it("shows an Error load failure message", async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new Error("boom")) as unknown as typeof fetch
    mount(<PrivacySettingsSection />)
    await flush()
    expect(bodyText()).toContain("boom")
  })

  it("ignores responses that arrive after unmount", async () => {
    let release!: () => void
    const gate = new Promise<void>((resolve) => (release = resolve))
    globalThis.fetch = vi.fn(async () => {
      await gate
      return new Response(JSON.stringify({ privacy: released, requests: [] }), { status: 200 })
    }) as unknown as typeof fetch
    const view = mount(<PrivacySettingsSection />)
    view.unmount()
    release()
    await flush()
    expect(document.body.textContent).toBe("")
  })

  it("ignores rejections that arrive after unmount", async () => {
    let fail!: () => void
    const gate = new Promise<void>((_, reject) => (fail = () => reject(new Error("late"))))
    globalThis.fetch = vi.fn(async () => {
      await gate
      return new Response("{}")
    }) as unknown as typeof fetch
    const view = mount(<PrivacySettingsSection />)
    view.unmount()
    fail()
    await flush()
    expect(document.body.textContent).toBe("")
  })

  it("lists existing deletion requests and ignores a failing request list", async () => {
    routes(released, {
      requests: [{ id: 1, scope: "all", categories: [], details: "", status: "pending", createdAt: "2026-03-01T00:00:00Z" }],
    })
    mount(<PrivacySettingsSection />)
    await flush()
    expect(bodyText()).toContain("pending")
    cleanup()
    routes(released, { error: "nope" }, 500)
    mount(<PrivacySettingsSection />)
    await flush()
    expect(bodyText()).toContain("Recording release")
  })
})
