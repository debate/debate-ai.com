/**
 * @fileoverview The Round Editor's Live stream changes: a change that limits
 * who can listen is never dropped silently, and a retry never puts older
 * settings back.
 */

import { beforeEach, describe, expect, it, vi } from "vite-plus/test"

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), dismiss: vi.fn() }))
vi.mock("sonner", () => ({ toast }))
const radio = vi.hoisted(() => ({ sendLiveRegistration: vi.fn() }))
vi.mock("@debate-ai/timer/src/recorder/live-radio", () => radio)

import { describeLiveRegistrationFailure, dispatchLiveRegistration } from "../src/round/live-registration"

let slug = ""
let count = 0
const change = (enabled: boolean, isPrivate = false) => ({
  slug, title: "Octos", tournamentName: "TOC", roundLevel: "Octos", aff: "A", neg: "B",
  debaters: [], invitees: [], isPrivate, enabled,
})
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))
const failed = { ok: false, reason: "failed" }
const saved = { ok: true, id: "toc-octos" }

beforeEach(() => {
  slug = `toc/octos-${++count}`
  toast.success.mockReset()
  toast.error.mockReset().mockReturnValue("toast-1")
  toast.dismiss.mockReset()
  radio.sendLiveRegistration.mockReset().mockResolvedValue(saved)
})

describe("describeLiveRegistrationFailure", () => {
  it("covers off, private and both, and stays quiet for a public stream switched on", () => {
    expect(describeLiveRegistrationFailure(change(true), "failed")).toBeNull()
    expect(describeLiveRegistrationFailure(change(false), "failed")).toContain("is off, so it may still be on.")
    expect(describeLiveRegistrationFailure(change(true, true), "failed")).toContain("is private")
    expect(describeLiveRegistrationFailure(change(false, true), "failed")).toContain("off and private")
  })

  it("says what to do about each reason", () => {
    expect(describeLiveRegistrationFailure(change(false), "signed-out")).toContain("Sign in")
    expect(describeLiveRegistrationFailure(change(false), "not-allowed")).toContain("Only the person who started")
    expect(describeLiveRegistrationFailure(change(false), "failed")).toContain("Check your connection")
  })
})

describe("dispatchLiveRegistration", () => {
  it("keeps the problem on screen, and Try again resends and confirms", async () => {
    radio.sendLiveRegistration.mockResolvedValueOnce(failed)
    dispatchLiveRegistration(change(false))
    await settle()
    const [, options] = toast.error.mock.calls[0]
    expect(options).toMatchObject({ duration: Infinity, action: { label: "Try again" } })

    options.action.onClick()
    await settle()
    expect(toast.dismiss).toHaveBeenCalledWith("toast-1")
    expect(radio.sendLiveRegistration).toHaveBeenCalledTimes(2)
    expect(radio.sendLiveRegistration).toHaveBeenLastCalledWith(change(false))
    expect(toast.success).toHaveBeenCalledWith("The live stream is off.")
  })

  it("offers no retry when the server refused the person", async () => {
    radio.sendLiveRegistration.mockResolvedValueOnce({ ok: false, reason: "not-allowed" })
    dispatchLiveRegistration(change(false))
    await settle()
    expect(toast.error.mock.calls[0][1]).not.toHaveProperty("action")
  })

  it("says nothing when the first try works, or when asked to be quiet", async () => {
    dispatchLiveRegistration(change(false))
    await settle()
    radio.sendLiveRegistration.mockResolvedValueOnce(failed)
    dispatchLiveRegistration(change(true, true), { quiet: true })
    await settle()
    expect(toast.success).not.toHaveBeenCalled()
    expect(toast.error).not.toHaveBeenCalled()
  })

  it("drops the message about an older change once a newer one is made", async () => {
    radio.sendLiveRegistration.mockResolvedValueOnce(failed)
    dispatchLiveRegistration(change(false))
    await settle()
    dispatchLiveRegistration(change(true))
    expect(toast.dismiss).toHaveBeenCalledWith("toast-1")

    // An older request that fails late says nothing either.
    toast.error.mockClear()
    let answer: (outcome: unknown) => void = () => {}
    radio.sendLiveRegistration.mockReturnValueOnce(new Promise((resolve) => { answer = resolve }))
    dispatchLiveRegistration(change(false))
    dispatchLiveRegistration(change(true))
    answer(failed)
    await settle()
    expect(toast.error).not.toHaveBeenCalled()
  })
})
