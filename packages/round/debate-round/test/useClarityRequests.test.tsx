// @vitest-environment jsdom
/**
 * @fileoverview `useClarityRequests`: the judge's rate-limited sender and the
 * speaker-side toast on the room's `room-clarity-request` event. `sonner`'s
 * toast is spied so the user-visible messages can be asserted.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { createElement } from "react"

const toastFn = vi.hoisted(() => Object.assign(vi.fn(), { warning: vi.fn(), success: vi.fn() }))
vi.mock("sonner", () => ({ toast: toastFn }))

import { ClarityRequestProvider, useClarityRequestAction, useClarityRequests } from "../src/hooks/useClarityRequests"
import { CLARITY_REQUEST_LABEL, CLARITY_REQUEST_MESSAGE } from "../src/round/clarity-request"
import type { Round } from "../src/types/flow"
import { cleanup, mount, renderHook, run } from "./dom-helpers"

const round = {
  id: 1,
  debaters: { aff: ["a1@x.com", "a2@x.com"], neg: ["n1@x.com", "n2@x.com"] },
  judges: ["judge@x.com"],
} as unknown as Round

const speeches = [
  { name: "1AC", time: 8, secondary: false, speaker: "1A" },
  { name: "CX", time: 3, secondary: false, speaker: "1A" },
  { name: "1NC", time: 8, secondary: true, speaker: "1N" },
] as never

type Opts = Parameters<typeof useClarityRequests>[0]
const opts = (over: Partial<Opts> = {}): Opts => ({
  inRoom: true,
  round,
  viewerEmails: ["judge@x.com"],
  speeches,
  isSpeechTimerRunning: () => false,
  send: vi.fn(),
  ...over,
})

const fire = (payload: unknown) =>
  run(() => {
    window.dispatchEvent(new CustomEvent("room-clarity-request", { detail: { payload } }))
  })

beforeEach(() => {
  toastFn.mockClear()
  toastFn.warning.mockClear()
  toastFn.success.mockClear()
})
afterEach(cleanup)

describe("useClarityRequests sender", () => {
  it("is null for a viewer who is not the round's judge, or outside a room", async () => {
    const student = await renderHook(() => useClarityRequests(opts({ viewerEmails: ["a1@x.com"] })))
    expect(student.result.current).toBeNull()
    const outside = await renderHook(() => useClarityRequests(opts({ inRoom: false })))
    expect(outside.result.current).toBeNull()
  })

  it("sends once per speech, then tells the judge to wait", async () => {
    const send = vi.fn()
    const hook = await renderHook(() => useClarityRequests(opts({ send })))
    await run(() => hook.result.current!("1AC"))
    expect(send).toHaveBeenCalledWith("1AC")
    expect(toastFn.success).toHaveBeenCalledWith("Asked the 1AC speaker to be more clear")

    await run(() => hook.result.current!("1AC"))
    expect(send).toHaveBeenCalledTimes(1)
    expect(toastFn).toHaveBeenCalledWith("Request already sent. Try again in a few seconds.")

    await run(() => hook.result.current!("1NC"))
    expect(send).toHaveBeenCalledTimes(2)
  })
})

describe("useClarityRequests listener", () => {
  it("toasts the seated speaker who gives the requested speech", async () => {
    await renderHook(() => useClarityRequests(opts({ viewerEmails: ["a1@x.com"] })))
    await fire({ speechName: "1ac", sentAt: 99 })
    expect(toastFn.warning).toHaveBeenCalledWith(
      CLARITY_REQUEST_MESSAGE,
      expect.objectContaining({ id: "clarity-request-1ac-99", description: "1ac", duration: 8000 }),
    )
  })

  it("does not toast a seated debater who is not giving that speech, nor a judge", async () => {
    await renderHook(() => useClarityRequests(opts({ viewerEmails: ["n1@x.com"] })))
    await fire({ speechName: "1AC", sentAt: 1 })
    expect(toastFn.warning).not.toHaveBeenCalled()
    cleanup()
    await renderHook(() => useClarityRequests(opts({ viewerEmails: ["judge@x.com"] })))
    await fire({ speechName: "1AC", sentAt: 2 })
    expect(toastFn.warning).not.toHaveBeenCalled()
  })

  it("never targets the CX period as a speech", async () => {
    await renderHook(() => useClarityRequests(opts({ viewerEmails: ["a1@x.com"] })))
    await fire({ speechName: "CX", sentAt: 1 })
    expect(toastFn.warning).not.toHaveBeenCalled()
  })

  it("falls back to the running timer when the viewer is not seated on the round", async () => {
    const running = vi.fn((name: string) => name === "1AC")
    await renderHook(() => useClarityRequests(opts({ viewerEmails: ["stranger@x.com"], isSpeechTimerRunning: running })))
    await fire({ speechName: "1AC", sentAt: 3 })
    expect(toastFn.warning).toHaveBeenCalledTimes(1)
    await fire({ speechName: "1NC", sentAt: 4 })
    expect(toastFn.warning).toHaveBeenCalledTimes(1)
  })

  it("ignores malformed payloads and stops listening after unmount", async () => {
    const hook = await renderHook(() => useClarityRequests(opts({ viewerEmails: ["a1@x.com"] })))
    await fire(null)
    await fire({ speechName: "" })
    await fire({ speechName: 5 })
    expect(toastFn.warning).not.toHaveBeenCalled()
    hook.unmount()
    await fire({ speechName: "1AC", sentAt: 1 })
    expect(toastFn.warning).not.toHaveBeenCalled()
  })

  it("reads the latest round and emails without rebinding the listener", async () => {
    const hook = await renderHook((p: Opts) => useClarityRequests(p), opts({ viewerEmails: ["n1@x.com"] }))
    await fire({ speechName: "1AC", sentAt: 1 })
    expect(toastFn.warning).not.toHaveBeenCalled()
    await hook.rerender(opts({ viewerEmails: ["a1@x.com"] }))
    await fire({ speechName: "1AC", sentAt: 2 })
    expect(toastFn.warning).toHaveBeenCalledTimes(1)
  })
})

describe("useClarityRequestAction", () => {
  it("is null without a provider", async () => {
    const hook = await renderHook(() => useClarityRequestAction("1AC"))
    expect(hook.result.current).toBeNull()
  })

  it("builds a menu action that requests the speech from the provider", async () => {
    const request = vi.fn()
    const seen: { current: ReturnType<typeof useClarityRequestAction> } = { current: null }
    function Probe() {
      seen.current = useClarityRequestAction("2NC")
      return null
    }
    await mount(createElement(ClarityRequestProvider, { value: request }, createElement(Probe)))
    expect(seen.current?.key).toBe("clarity-request")
    expect(seen.current?.label).toBe(CLARITY_REQUEST_LABEL)
    seen.current!.onSelect()
    expect(request).toHaveBeenCalledWith("2NC")
  })
})
