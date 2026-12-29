// @vitest-environment jsdom
/**
 * @fileoverview `WordLimitPresetsPanel`: validation messages for the add form,
 * duplicate detection, editing and removing presets. The account-synced hook
 * is a controllable fake; the name/limit validators are real.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { createElement } from "react"

const hook = vi.hoisted(() => ({
  state: {} as any,
}))
vi.mock("../src/hooks/useWordLimitPresets", () => ({ useWordLimitPresets: () => hook.state }))

import { WordLimitPresetsPanel } from "../src/panels/WordLimitPresetsPanel"
import { bodyText, buttonByText, cleanup, click, mount, typeInto } from "./dom-helpers"

beforeEach(() => {
  hook.state = {
    presets: [],
    loaded: true,
    addPreset: vi.fn(() => true),
    updatePreset: vi.fn(),
    removePreset: vi.fn(),
    refusals: [],
    dismissRefusals: vi.fn(),
  }
})
afterEach(cleanup)

const field = (id: string) => document.getElementById(id) as HTMLInputElement

describe("WordLimitPresetsPanel", () => {
  it("shows a loading note until the presets have loaded", async () => {
    hook.state.loaded = false
    await mount(createElement(WordLimitPresetsPanel))
    expect(bodyText()).toContain("Loading")
    expect(field("word-limit-preset-name")).toBeNull()
  })

  it("explains when there are no custom limits", async () => {
    await mount(createElement(WordLimitPresetsPanel))
    expect(bodyText()).toContain("No custom word limits yet.")
  })

  it("adds a trimmed preset and clears the form", async () => {
    await mount(createElement(WordLimitPresetsPanel))
    await typeInto(field("word-limit-preset-name"), "  1AR ")
    await typeInto(field("word-limit-preset-limit"), "450")
    await click(buttonByText("Add"))
    expect(hook.state.addPreset).toHaveBeenCalledWith("1AR", 450)
    expect(field("word-limit-preset-name").value).toBe("")
    expect(field("word-limit-preset-limit").value).toBe("")
    expect(bodyText()).not.toContain("already exists")
  })

  it("rejects a blank name before looking at the limit", async () => {
    await mount(createElement(WordLimitPresetsPanel))
    await typeInto(field("word-limit-preset-limit"), "300")
    await click(buttonByText("Add"))
    expect(bodyText()).toContain("Enter a speech name")
    expect(hook.state.addPreset).not.toHaveBeenCalled()
  })

  it.each(["", "0", "-5", "2.5", "abc"])("rejects the word limit %j", async (value) => {
    await mount(createElement(WordLimitPresetsPanel))
    await typeInto(field("word-limit-preset-name"), "AC")
    await typeInto(field("word-limit-preset-limit"), value)
    await click(buttonByText("Add"))
    expect(bodyText()).toContain("Enter a positive whole-number word limit.")
    expect(hook.state.addPreset).not.toHaveBeenCalled()
  })

  it("reports a duplicate name and keeps what was typed", async () => {
    hook.state.addPreset = vi.fn(() => false)
    await mount(createElement(WordLimitPresetsPanel))
    await typeInto(field("word-limit-preset-name"), "AC")
    await typeInto(field("word-limit-preset-limit"), "600")
    await click(buttonByText("Add"))
    expect(bodyText()).toContain('A preset named "AC" already exists.')
    expect(field("word-limit-preset-name").value).toBe("AC")
  })

  it("lists presets, updates a valid edit, ignores invalid edits, and removes", async () => {
    hook.state.presets = [
      { name: "AC", wordLimit: 600 },
      { name: "1AR", wordLimit: 450 },
    ]
    await mount(createElement(WordLimitPresetsPanel))
    expect(bodyText()).not.toContain("No custom word limits yet.")
    const ac = document.querySelector('[aria-label="Word limit for AC"]') as HTMLInputElement
    expect(ac.value).toBe("600")
    await typeInto(ac, "700")
    expect(hook.state.updatePreset).toHaveBeenCalledWith("AC", 700)
    hook.state.updatePreset.mockClear()
    await typeInto(ac, "0")
    expect(hook.state.updatePreset).not.toHaveBeenCalled()
    await click(document.querySelector('[aria-label="Remove the 1AR preset"]'))
    expect(hook.state.removePreset).toHaveBeenCalledWith("1AR")
  })

  it("says which changes the account turned down, and dismisses them", async () => {
    await mount(createElement(WordLimitPresetsPanel))
    expect(document.querySelector("[role=alert]")).toBeNull()
    cleanup()

    hook.state.refusals = [
      { name: "AC", kind: "add", reason: "You already have 50 saved presets." },
      { name: "NC", kind: "edit", reason: "" },
      { name: "1AR", kind: "remove", reason: "" },
    ]
    await mount(createElement(WordLimitPresetsPanel))
    const items = [...document.querySelectorAll("[role=alert] li")].map((item) => item.textContent)
    expect(items).toEqual([
      '"AC" wasn\'t saved to your account. You already have 50 saved presets.',
      'Your change to "NC" wasn\'t saved to your account.',
      '"1AR" wasn\'t removed from your account.',
    ])
    await click(buttonByText("Dismiss"))
    expect(hook.state.dismissRefusals).toHaveBeenCalledTimes(1)
  })
})
