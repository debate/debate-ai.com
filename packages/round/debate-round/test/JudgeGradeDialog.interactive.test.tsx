// @vitest-environment jsdom
/**
 * @fileoverview `JudgeGradeDialog` behavior: scoring persists to the round in
 * the store, notes are debounced and flushed on close, reset clears the
 * grade, and the scorecard is copied (or the failure reported). The flow store
 * and rubric rules are real; toasts and the clipboard are captured.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { createElement } from "react"

const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }))
vi.mock("sonner", () => ({ toast }))

import { JudgeGradeDialog } from "../src/dialogs/JudgeGradeDialog"
import { useFlowStore } from "../src/state/store"
import type { Round } from "../src/types/flow"
import { bodyText, buttonByText, cleanup, click, mount, run, typeInto } from "./dom-helpers"

const round = { id: 12, debaters: { aff: [], neg: [] }, judges: ["judy@x.com"], flowIds: [] } as unknown as Round

const grade = () => useFlowStore.getState().rounds.find((r) => r.id === 12)?.judgeGrades?.["judy@x.com"]
const slider = (title: string) => {
  const label = Array.from(document.querySelectorAll("label")).find((l) => l.textContent === title)!
  return document.getElementById(label.getAttribute("for")!) as HTMLInputElement
}
const notes = () => document.querySelector("textarea") as HTMLTextAreaElement

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] })
  vi.setSystemTime(5000)
  Object.values(toast).forEach((f) => (f as any).mockClear?.())
  useFlowStore.setState({ rounds: [{ ...round }] } as never)
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const open = (props: Record<string, unknown> = {}) =>
  mount(
    createElement(JudgeGradeDialog, {
      round,
      judgeKey: "judy@x.com",
      judgeLabel: "judy",
      open: true,
      onOpenChange: vi.fn(),
      ...props,
    } as any),
  )

describe("JudgeGradeDialog", () => {
  it("renders nothing while closed", async () => {
    await open({ open: false })
    expect(bodyText()).not.toContain("Grade judy")
  })

  it("titles the dialog with the judge and starts from default scores", async () => {
    await open()
    expect(bodyText()).toContain("Grade judy")
    expect(bodyText()).toContain("Could a debater tell the judge followed the round?")
    expect(bodyText()).toContain("Did the ballot follow those arguments?")
    expect(bodyText()).toContain("Was the reason for decision clear and useful?")
    expect(slider("Flowing").value).toBe("3")
    expect(bodyText()).toContain("9")
    expect(bodyText()).toContain("Competent")
    expect(document.querySelector('svg[role="img"]')!.getAttribute("aria-label")).toContain("Flowing 3")
  })

  it("saves a score change to the round with a timestamp, keeping other judges' grades", async () => {
    useFlowStore.setState({
      rounds: [{ ...round, judgeGrades: { "pat@x.com": { scores: { flowing: 1 }, updatedAt: 1 } } }],
    } as never)
    await open()
    const input = slider("Flowing")
    await typeInto(input, "5")
    expect(grade()).toMatchObject({ scores: { flowing: 5, decision: 3, feedback: 3 }, notes: "", updatedAt: 5000 })
    expect(useFlowStore.getState().rounds[0].judgeGrades!["pat@x.com"]).toBeDefined()
    expect(bodyText()).toContain("11")
  })

  it("lets Flowing and Feedback move independently", async () => {
    await open()
    await typeInto(slider("Flowing"), "5")
    await typeInto(slider("Feedback"), "2")
    expect(grade()).toMatchObject({ scores: { flowing: 5, decision: 3, feedback: 2 } })
    expect(bodyText()).toContain("10")
  })

  it("debounces notes before saving them", async () => {
    await open()
    await typeInto(notes(), "Clear RFD")
    expect(grade()).toBeUndefined()
    await run(() => vi.advanceTimersByTimeAsync(399))
    expect(grade()).toBeUndefined()
    await run(() => vi.advanceTimersByTimeAsync(2))
    expect(grade()!.notes).toBe("Clear RFD")
  })

  it("flushes pending notes immediately when the dialog is closed", async () => {
    const onOpenChange = vi.fn()
    await open({ onOpenChange })
    await typeInto(notes(), "Missed the drop")
    await click(document.querySelector('[data-slot="dialog-close"]'))
    expect(grade()!.notes).toBe("Missed the drop")
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it("closes without saving when nothing was typed", async () => {
    const onOpenChange = vi.fn()
    await open({ onOpenChange })
    await click(document.querySelector('[data-slot="dialog-close"]'))
    expect(grade()).toBeUndefined()
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it("loads existing notes and resets scores and notes", async () => {
    useFlowStore.setState({
      rounds: [{ ...round, judgeGrades: { "judy@x.com": { scores: { decision: 5 }, notes: "kept", updatedAt: 1 } } }],
    } as never)
    await open()
    expect(notes().value).toBe("kept")
    expect(slider("Decision").value).toBe("5")
    await click(buttonByText("Reset"))
    expect(notes().value).toBe("")
    expect(grade()).toMatchObject({ scores: { decision: 3 }, notes: "" })
    expect(toast).toHaveBeenCalledWith("Rubric reset")
  })

  it("copies the scorecard and reports success or failure", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } })
    await open()
    await typeInto(notes(), "good")
    await click(buttonByText("Copy scorecard"))
    expect(writeText.mock.calls[0][0]).toContain("Debate Judge Rubric — judy")
    expect(writeText.mock.calls[0][0]).toContain("Notes: good")
    expect(toast.success).toHaveBeenCalledWith("Scorecard copied")
    writeText.mockRejectedValueOnce(new Error("denied"))
    await click(buttonByText("Copy scorecard"))
    expect(toast.error).toHaveBeenCalledWith("Couldn't copy the scorecard")
  })
})
