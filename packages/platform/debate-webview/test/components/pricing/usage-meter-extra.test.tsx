/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

import { bodyText, button, clickAsync, cleanup, flush, mount } from "../../helpers/dom"
import { UsageMeter } from "../../../src/components/pricing/UsageMeter"

const fetchMock = vi.fn()

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal("fetch", fetchMock)
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function respond(body: unknown, ok = true) {
  fetchMock.mockResolvedValue({ ok, json: async () => body })
}

describe("UsageMeter", () => {
  it("renders nothing until the subscription loads", () => {
    fetchMock.mockReturnValue(new Promise(() => {}))
    const { container } = mount(<UsageMeter />)
    expect(container.innerHTML).toBe("")
  })

  it("shows free-tier limits and the recorded usage", async () => {
    respond({ tier: "free", usage: { llmRequests: 4, cardAiAnalyses: 30, cardSearches: 1200 } })
    const { container } = mount(<UsageMeter />)
    await flush()
    expect(bodyText()).toContain("AI requests4 / 10")
    expect(bodyText()).toContain("card AI analyses30 / 25")
    const widths = [...container.querySelectorAll<HTMLElement>(".bg-primary")].map((el) => el.style.width)
    expect(widths).toEqual(["40%", "100%", "100%"])
  })

  it("falls back to the free tier with zero usage when the payload is empty", async () => {
    respond({ usage: null })
    mount(<UsageMeter />)
    await flush()
    expect(bodyText()).toContain("AI requests0 / 10")
  })

  it("shows an unlimited metric without a ceiling", async () => {
    respond({ tier: "research-team", usage: { llmRequests: 5, cardAiAnalyses: 5, cardSearches: 7 } })
    const { container } = mount(<UsageMeter />)
    await flush()
    const rows = [...container.querySelectorAll(".justify-between")].map((row) => row.textContent)
    expect(rows.some((text) => text?.startsWith("card searches") && !text.includes("/"))).toBe(true)
  })

  it.each([
    ["the subscription request is not ok", () => respond({}, false)],
    ["the request fails", () => fetchMock.mockRejectedValue(new Error("offline"))],
  ])("says usage couldn't load, without showing a count, when %s", async (_name, arrange) => {
    arrange()
    const { container } = mount(<UsageMeter />)
    await flush()
    expect(container.querySelector("[role=alert]")?.textContent).toContain("Couldn't load today's usage")
    expect(bodyText()).not.toContain("/ 10")
  })

  it("loads the usage from Try again", async () => {
    respond({}, false)
    const { container } = mount(<UsageMeter />)
    await flush()
    respond({ tier: "pro-vip", usage: { llmRequests: 4, cardAiAnalyses: 0, cardSearches: 0 } })
    await clickAsync(button("Try again"))
    expect(container.querySelector("[role=alert]")).toBeNull()
    expect(bodyText()).toContain("AI requests4 / 200")
  })

  it("ignores a response that lands after unmount", async () => {
    let resolve!: (value: unknown) => void
    fetchMock.mockReturnValue(new Promise((r) => (resolve = r)))
    const view = mount(<UsageMeter />)
    view.unmount()
    resolve({ ok: true, json: async () => ({ tier: "free", usage: null }) })
    await flush()
    expect(document.body.innerHTML).toBe("")
  })

  it("ignores a failure that lands after unmount", async () => {
    let reject!: (error: Error) => void
    fetchMock.mockReturnValue(new Promise((_, r) => (reject = r)))
    const view = mount(<UsageMeter />)
    view.unmount()
    reject(new Error("late"))
    await flush()
    expect(document.body.innerHTML).toBe("")
  })
})
