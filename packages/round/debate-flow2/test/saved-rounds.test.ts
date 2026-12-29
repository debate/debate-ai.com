// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { newRound, parseRound, updateCell } from "../src/lib/round-state"
import { buildSavedRoundOpenHref, parseSavedRoundLinkId } from "../src/lib/saved-round-links"
import {
  SAVED_ROUNDS_STORAGE_KEY,
  canAutoSave,
  deleteSavedRound,
  hasContent,
  hasUnsavedWork,
  listSavedRounds,
  openSavedRound,
  sameWork,
  saveRound,
  savedCopyChanged,
  savedRoundTitle,
  withWorkOf,
} from "../src/lib/saved-rounds"

const stored = () => JSON.parse(localStorage.getItem(SAVED_ROUNDS_STORAGE_KEY) ?? "[]")
const round = (proTeam = "Lincoln", conTeam = "Roosevelt") => ({ ...newRound("Resolved: test", "NSDA"), proTeam, conTeam })

beforeEach(() => localStorage.clear())
afterEach(() => vi.restoreAllMocks())

describe("withWorkOf", () => {
  it("takes every part of the judge's work, and keeps their place and the saved link", () => {
    const base = round("Before")
    const before = { ...updateCell(base, "pro", base.sheets.pro[0]!.id, "pro-constructive", { text: "Jobs" }), notes: "n", rfd: "r", vote: "pro" as const, firstSide: "con" as const }
    const now = { ...round("After"), topic: "Other", topicSource: "", speechIndex: 3, view: "both" as const, focus: false, savedId: "a", savedAt: 5 }
    const result = withWorkOf(now, before)
    expect(sameWork(result, before)).toBe(true)
    expect(sameWork(result, now)).toBe(false)
    expect(result).toMatchObject({ topicSource: "NSDA", speechIndex: 3, view: "both", focus: false, savedId: "a", savedAt: 5 })
  })
})

describe("saveRound", () => {
  it("adds a round, then updates the same entry", () => {
    const first = saveRound(round(), 100)!
    expect(first.outcome).toBe("created")
    const second = saveRound({ ...first.round, rfd: "Con dropped C1" }, 200)!
    expect(second.outcome).toBe("updated")
    expect(second.round.savedId).toBe(first.round.savedId)
    expect(listSavedRounds()).toMatchObject([{ title: "Lincoln vs Roosevelt", updatedAt: 200, round: { rfd: "Con dropped C1" } }])
    // The link back to the entry belongs to the round on screen, not the saved copy.
    expect(stored()[0].round).not.toHaveProperty("savedId")
  })

  it("keeps both when the saved copy changed elsewhere", () => {
    const mine = saveRound(round(), 100)!
    const other = stored()[0]
    localStorage.setItem(SAVED_ROUNDS_STORAGE_KEY, JSON.stringify([{ ...other, updatedAt: 150, round: { ...other.round, rfd: "theirs" } }]))
    const result = saveRound({ ...mine.round, rfd: "mine" }, 200)!
    expect(result.outcome).toBe("copy")
    expect(listSavedRounds().map((r) => r.round.rfd)).toEqual(["mine", "theirs"])
  })

  it("gives a round whose entry was deleted a new id", () => {
    const first = saveRound(round(), 100)!
    deleteSavedRound(first.round.savedId!)
    const again = saveRound(first.round, 200)!
    expect(again.outcome).toBe("created")
    expect(again.round.savedId).not.toBe(first.round.savedId)
  })

  it("moves updatedAt forward even when this clock is behind", () => {
    const first = saveRound(round(), 500)!
    expect(saveRound(first.round, 100)!.round.savedAt).toBe(501)
  })

  it("leaves records it can't read in place, and drops them from the list", () => {
    const newer = { id: "v2", round: { version: 2 } }
    localStorage.setItem(SAVED_ROUNDS_STORAGE_KEY, JSON.stringify([newer, null, "x"]))
    saveRound(round(), 100)
    expect(stored().slice(0, 3)).toEqual([newer, null, "x"])
    expect(listSavedRounds()).toHaveLength(1)
  })

  it("returns null when the browser won't store it", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError")
    })
    expect(saveRound(round())).toBeNull()
  })
})

describe("reading", () => {
  it("lists newest first and survives corrupt storage", () => {
    saveRound(round("Old"), 100)
    saveRound(round("New"), 200)
    expect(listSavedRounds().map((r) => r.title)).toEqual(["New vs Roosevelt", "Old vs Roosevelt"])
    localStorage.setItem(SAVED_ROUNDS_STORAGE_KEY, "{nope")
    expect(listSavedRounds()).toEqual([])
  })

  it("keeps the link to the saved copy across a reload", () => {
    const { round: linked } = saveRound(round(), 100)!
    expect(parseRound(JSON.stringify(linked))).toMatchObject({ savedId: linked.savedId, savedAt: 100 })
    expect(parseRound(JSON.stringify({ ...linked, savedAt: "x" }))).not.toHaveProperty("savedId")
  })

  it("titles a round by its teams, then its resolution", () => {
    expect(savedRoundTitle(round("Lincoln", " "))).toBe("Lincoln vs Con")
    expect(savedRoundTitle(round("", ""))).toBe("Resolved: test")
    expect(savedRoundTitle(newRound())).toBe("Public Forum round")
  })
})

describe("unsaved work", () => {
  it("ignores a round holding only the prefilled resolution", () => {
    expect(hasContent(newRound("Resolved: test", "NSDA"))).toBe(false)
    expect(hasContent(newRound("Resolved: typed by hand"))).toBe(true)
    const r = newRound("Resolved: test", "NSDA")
    expect(hasContent(updateCell(r, "con", r.sheets.con[0]!.id, "con-constructive", { starred: true }))).toBe(true)
  })

  it("is settled by saving, and returns on an edit but not on moving through the round", () => {
    expect(hasUnsavedWork(round(), [])).toBe(true)
    const { round: linked } = saveRound(round(), 100)!
    expect(hasUnsavedWork(linked, listSavedRounds())).toBe(false)
    expect(hasUnsavedWork({ ...linked, speechIndex: 3, view: "both", focus: false }, listSavedRounds())).toBe(false)
    expect(hasUnsavedWork({ ...linked, notes: "more" }, listSavedRounds())).toBe(true)
    expect(hasUnsavedWork(openSavedRound(listSavedRounds()[0]!), listSavedRounds())).toBe(false)
  })
})

describe("canAutoSave", () => {
  it("covers edits to a saved round only", () => {
    expect(canAutoSave(round(), [])).toBe(false)
    const { round: linked } = saveRound(round(), 100)!
    expect(canAutoSave(linked, listSavedRounds())).toBe(false)
    expect(canAutoSave({ ...linked, notes: "more" }, listSavedRounds())).toBe(true)
  })

  it("leaves a copy that changed elsewhere, was deleted, or would be blanked", () => {
    const { round: linked } = saveRound(round(), 100)!
    const edited = { ...linked, notes: "mine" }
    expect(savedCopyChanged(edited, listSavedRounds())).toBe(false)
    expect(canAutoSave({ ...newRound("Resolved: test", "NSDA"), savedId: linked.savedId, savedAt: 100 }, listSavedRounds())).toBe(false)
    saveRound({ ...linked, notes: "theirs" }, 200)
    expect(savedCopyChanged(edited, listSavedRounds())).toBe(true)
    expect(canAutoSave(edited, listSavedRounds())).toBe(false)
    deleteSavedRound(linked.savedId!)
    expect(savedCopyChanged(edited, listSavedRounds())).toBe(false)
    expect(canAutoSave(edited, listSavedRounds())).toBe(false)
  })
})

describe("links", () => {
  it("round-trips an id and refuses unusable ones", () => {
    const href = buildSavedRoundOpenHref("a b&c")
    expect(href).toBe("/flow2?saved=a%20b%26c")
    expect(parseSavedRoundLinkId(new URL(href, "https://x.test").searchParams.get("saved"))).toBe("a b&c")
    for (const bad of [null, 7, "  ", "a\u0000b", "x".repeat(201)]) expect(parseSavedRoundLinkId(bad)).toBeNull()
  })
})
