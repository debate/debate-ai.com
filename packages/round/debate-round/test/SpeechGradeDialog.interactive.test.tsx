// @vitest-environment jsdom
/**
 * @fileoverview `SpeechGradeDialog` behavior: scoring persists to the round in
 * the store, notes are debounced and flushed on close, reset clears the
 * grade, and the scorecard is copied (or the failure reported). The flow store
 * and rubric rules are real; toasts and the clipboard are captured.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { createElement } from "react"

const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }))
vi.mock("sonner", () => ({ toast }))

import { SpeechGradeDialog } from "../src/dialogs/SpeechGradeDialog"
import { useFlowStore } from "../src/state/store"
import type { Round } from "../src/types/flow"
import { bodyText, buttonByText, cleanup, click, mount, run, typeInto } from "./dom-helpers"

const round = { id: 12, debaters: { aff: [], neg: [] }, flowIds: [] } as unknown as Round

const grade = () => useFlowStore.getState().rounds.find((r) => r.id === 12)?.speechGrades?.["1AC"]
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
  mount(createElement(SpeechGradeDialog, { round, speechName: "1AC", open: true, onOpenChange: vi.fn(), ...props } as any))

describe("SpeechGradeDialog", () => {
  it("renders nothing while closed", async () => {
    await open({ open: false })
    expect(bodyText()).not.toContain("Grade 1AC")
  })

  it("titles the dialog with the speaker and starts from default scores", async () => {
    await open({ speakerLabel: "ann@x.com" })
    expect(bodyText()).toContain("Grade 1AC · ann@x.com")
    expect(slider("Evidence & Research").value).toBe("3")
    expect(slider("Evidence & Research").step).toBe("0.1")
    expect(bodyText()).toContain("12.0")
    expect(bodyText()).toContain("Competent")
    expect(bodyText()).toContain("Structure & Flowability")
    expect(bodyText()).toContain("Reasoning & Impact")
    expect(bodyText()).toContain("Clash & Strategy")
    expect(bodyText()).toContain("5 in Evidence but a 2 in Reasoning")
    expect(bodyText()).toContain("Presentation is not scored")
    expect(notes().placeholder).toContain("Name one strength, one weakness")
    expect(bodyText()).toContain("Criteria and examples")
    expect(bodyText()).not.toContain("Organization")
    expect(bodyText()).not.toContain("Presentation Clarity")
    expect(document.querySelector('svg[role="img"]')!.getAttribute("aria-label")).toContain("Evidence 3.0")
  })

  it("saves a score change to the round with a timestamp, keeping other speeches' grades", async () => {
    useFlowStore.setState({
      rounds: [{ ...round, speechGrades: { "1NC": { scores: { organization: 1 }, updatedAt: 1 } } }],
    } as never)
    await open()
    const input = slider("Evidence & Research")
    await typeInto(input, "4.3")
    expect(grade()).toMatchObject({
      scores: { evidence: 4.3, structure: 3, reasoning: 3, clash: 3 },
      notes: "",
      updatedAt: 5000,
    })
    expect(useFlowStore.getState().rounds[0].speechGrades!["1NC"]).toBeDefined()
    expect(bodyText()).toContain("13.3")
  })

  it("loads a legacy five-category grade onto the four scorecard categories", async () => {
    useFlowStore.setState({
      rounds: [
        {
          ...round,
          speechGrades: {
            "1AC": { scores: { organization: 5, evidence: 4, analysis: 2, clash: 3, presentation: 1 }, updatedAt: 1 },
          },
        },
      ],
    } as never)
    await open()
    expect(slider("Structure & Flowability").value).toBe("5")
    expect(slider("Evidence & Research").value).toBe("4")
    expect(slider("Reasoning & Impact").value).toBe("2")
    expect(slider("Clash & Strategy").value).toBe("3")
    expect(bodyText()).toContain("14.0")
  })

  it("debounces notes before saving them", async () => {
    await open()
    await typeInto(notes(), "Strong")
    expect(grade()).toBeUndefined()
    await run(() => vi.advanceTimersByTimeAsync(399))
    expect(grade()).toBeUndefined()
    await run(() => vi.advanceTimersByTimeAsync(2))
    expect(grade()!.notes).toBe("Strong")
  })

  it("flushes pending notes immediately when the dialog is closed", async () => {
    const onOpenChange = vi.fn()
    await open({ onOpenChange })
    await typeInto(notes(), "Wrap up")
    await click(document.querySelector('[data-slot="dialog-close"]'))
    expect(grade()!.notes).toBe("Wrap up")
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
      rounds: [{ ...round, speechGrades: { "1AC": { scores: { clash: 5 }, notes: "kept", updatedAt: 1 } } }],
    } as never)
    await open()
    expect(notes().value).toBe("kept")
    expect(slider("Clash & Strategy").value).toBe("5")
    await click(buttonByText("Reset"))
    expect(notes().value).toBe("")
    expect(grade()).toMatchObject({ scores: { clash: 3 }, notes: "" })
    expect(toast).toHaveBeenCalledWith("Scorecard reset")
  })

  it("copies the scorecard and reports success or failure", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } })
    await open({ speakerLabel: "ann" })
    await typeInto(notes(), "good")
    await click(buttonByText("Copy scorecard"))
    expect(writeText.mock.calls[0][0]).toContain("Debate Speech Scorecard — 1AC · ann")
    expect(writeText.mock.calls[0][0]).toContain("Judge notes: good")
    expect(toast.success).toHaveBeenCalledWith("Scorecard copied")
    writeText.mockRejectedValueOnce(new Error("denied"))
    await click(buttonByText("Copy scorecard"))
    expect(toast.error).toHaveBeenCalledWith("Couldn't copy the scorecard")
  })
})
