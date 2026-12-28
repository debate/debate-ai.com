/** @vitest-environment jsdom */
/**
 * @fileoverview `pending-editor-preferences`: what is recorded, settled and
 * kept for Debate Editor settings the account hasn't confirmed.
 */

import { beforeEach, describe, expect, it, vi } from "vite-plus/test"

vi.mock("../../src/lib/editor-preferences", () => ({
  EDITOR_PREFERENCE_KEYS: new Set(["fontSize", "autocorrect"]),
}))

import {
  claimUnknownPendingPreferences,
  notePendingPreferences,
  readPendingPreferences,
  resolvePendingPreferences,
  settlePendingPreferences,
  UNKNOWN_ACCOUNT,
} from "../../src/lib/pending-editor-preferences"

const KEY = "debate-editor-preferences-pending"

beforeEach(() => localStorage.clear())

describe("pending editor preferences", () => {
  it("records what the account held, and keeps it when the same value is sent again", () => {
    notePendingPreferences("a", { fontSize: 16, autocorrect: false }, new Map([["fontSize", "14"]]))
    notePendingPreferences("a", { fontSize: 16 }, new Map([["fontSize", "99"]]))
    expect(readPendingPreferences()).toEqual({
      a: { fontSize: { value: 16, base: "14" }, autocorrect: { value: false, base: "" } },
    })
  })

  it("has no base while an earlier value is unanswered, and gains one when that lands", () => {
    notePendingPreferences("a", { fontSize: 16 }, new Map([["fontSize", "14"]]))
    notePendingPreferences("a", { fontSize: 18 }, new Map([["fontSize", "14"]]))
    expect(readPendingPreferences().a).toEqual({ fontSize: { value: 18 } })
    settlePendingPreferences("a", { fontSize: 16 }, true)
    expect(readPendingPreferences().a).toEqual({ fontSize: { value: 18, base: "16" } })
    settlePendingPreferences("a", { fontSize: 18 }, true)
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it("moves changes made before the account was known under it, over older ones", () => {
    notePendingPreferences("a", { fontSize: 16, autocorrect: true }, new Map())
    notePendingPreferences(UNKNOWN_ACCOUNT, { fontSize: 18 }, null)
    claimUnknownPendingPreferences("a")
    expect(readPendingPreferences()).toEqual({
      a: { fontSize: { value: 18 }, autocorrect: { value: true, base: "" } },
    })
  })

  it("ignores corrupt JSON, malformed entries and unknown keys", () => {
    localStorage.setItem(KEY, "{nope")
    expect(readPendingPreferences()).toEqual({})
    localStorage.setItem(
      KEY,
      JSON.stringify({ a: { fontSize: { value: 16, base: 3 }, autocorrect: true, apiKey: { value: "x" } }, b: 1 }),
    )
    expect(readPendingPreferences()).toEqual({ a: { fontSize: { value: 16 } } })
  })

  it("doesn't throw when storage refuses the write", () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("full")
    })
    expect(() => notePendingPreferences("a", { fontSize: 16 }, null)).not.toThrow()
    setItem.mockRestore()
  })

  it.each([
    ["the account still holds the base", { value: 16, base: "14" }, { fontSize: 14 }, true],
    ["the account has nothing saved", { value: 16, base: "14" }, {}, true],
    ["the base isn't known", { value: 16 }, { fontSize: 20 }, true],
    ["the save landed after all", { value: 16, base: "14" }, { fontSize: 16 }, false],
    ["another device chose since", { value: 16, base: "14" }, { fontSize: 20 }, false],
  ])("when %s", (_name, entry, saved, kept) => {
    const { keep, drop } = resolvePendingPreferences({ fontSize: entry }, saved)
    expect(keep).toEqual(kept ? { fontSize: 16 } : {})
    expect(drop).toEqual(kept ? {} : { fontSize: 16 })
  })
})
