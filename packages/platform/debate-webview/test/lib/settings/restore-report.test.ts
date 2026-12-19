/**
 * Reading and describing `POST /api/settings/saved-data` (Restore) answers
 * for Settings → Privacy → Restore from a download.
 */
import { describe, expect, it } from "vite-plus/test"

import {
  describeRestored,
  MORE_SAVED_WORK_NOUNS,
  normalizeRestoreReport,
  restoredAnything,
  restoreFollowUpNotes,
  type RestoreReport,
} from "../../../src/lib/settings/restore-report"

const empty: RestoreReport = { restored: {}, restoredToolRecords: 0, restoredMoreSavedWork: {}, restoredSettings: [], skipped: [] }

describe("normalizeRestoreReport", () => {
  it("returns null for anything without a restored object", () => {
    expect(normalizeRestoreReport(null)).toBeNull()
    expect(normalizeRestoreReport("ok")).toBeNull()
    expect(normalizeRestoreReport({ error: "Sign in" })).toBeNull()
    expect(normalizeRestoreReport({ restored: [] })).toBeNull()
  })

  it("keeps a full answer as it is", () => {
    const report = normalizeRestoreReport({
      restored: { docs: 1, flows: 2, rounds: 0 },
      restoredToolRecords: 5,
      restoredMoreSavedWork: { quickCards: 3 },
      restoredSettings: ["Color theme"],
      skipped: [{ kind: "flows", title: "Aff 1AC", reason: "Already in your account." }],
    })
    expect(report).toEqual({
      restored: { docs: 1, flows: 2 },
      restoredToolRecords: 5,
      restoredMoreSavedWork: { quickCards: 3 },
      restoredSettings: ["Color theme"],
      skipped: [{ kind: "flows", title: "Aff 1AC", reason: "Already in your account." }],
    })
  })

  it("drops malformed counts, unknown kinds, blank labels and odd skips", () => {
    const report = normalizeRestoreReport({
      restored: { docs: 1.5, flows: -1, rounds: "2", speeches: 1, bogus: 4 },
      restoredToolRecords: "5",
      restoredMoreSavedWork: { quickCards: 0, learnCards: 2, other: null },
      restoredSettings: ["", "  ", 3, "Editor settings"],
      skipped: ["nope", { title: "  " }, { kind: "docs", title: "Case", reason: 7 }],
    })
    expect(report).toEqual({
      restored: { speeches: 1 },
      restoredToolRecords: 0,
      restoredMoreSavedWork: { learnCards: 2 },
      restoredSettings: ["Editor settings"],
      skipped: [
        { kind: "", title: "Untitled", reason: "" },
        { kind: "docs", title: "Case", reason: "" },
      ],
    })
  })

  it("defaults the optional fields of a minimal answer", () => {
    expect(normalizeRestoreReport({ restored: {} })).toEqual(empty)
  })
})

describe("describeRestored", () => {
  it("says nothing new when nothing was written", () => {
    expect(describeRestored(empty)).toBe("Nothing new to restore.")
  })

  it("names one kind on its own, singular", () => {
    expect(describeRestored({ ...empty, restored: { docs: 1 } })).toBe("Restored 1 document.")
  })

  it("lists items, saved work, tool data and settings in that order", () => {
    expect(
      describeRestored({
        restored: { flows: 2, docs: 1, practiceRounds: 3 },
        restoredToolRecords: 5,
        restoredMoreSavedWork: { quickCards: 3, roundPairings: 1 },
        restoredSettings: ["Color theme", "Fonts", "Editor settings", "Presets"],
        skipped: [],
      }),
    ).toBe("Restored 1 document, 2 flows, 3 practice debates, 3 quick cards, 1 briefing, 5 tool data records and 4 settings.")
  })

  it("has a noun for every restorable table and a fallback for a new one", () => {
    for (const [key, [one, many]] of Object.entries(MORE_SAVED_WORK_NOUNS)) {
      expect(describeRestored({ ...empty, restoredMoreSavedWork: { [key]: 1 } })).toBe(`Restored 1 ${one}.`)
      expect(describeRestored({ ...empty, restoredMoreSavedWork: { [key]: 2 } })).toBe(`Restored 2 ${many}.`)
    }
    expect(describeRestored({ ...empty, restoredMoreSavedWork: { somethingNew: 2 } })).toBe("Restored 2 saved work items.")
  })
})

describe("restoredAnything", () => {
  it("is false for an empty report and true for any write", () => {
    expect(restoredAnything(empty)).toBe(false)
    expect(restoredAnything({ ...empty, restored: { rounds: 1 } })).toBe(true)
    expect(restoredAnything({ ...empty, restoredToolRecords: 1 })).toBe(true)
    expect(restoredAnything({ ...empty, restoredMoreSavedWork: { learnDecks: 1 } })).toBe(true)
    expect(restoredAnything({ ...empty, restoredSettings: ["Fonts"] })).toBe(true)
  })

  it("ignores skips", () => {
    expect(restoredAnything({ ...empty, skipped: [{ kind: "docs", title: "A", reason: "Already in your account." }] })).toBe(false)
  })
})

describe("restoreFollowUpNotes", () => {
  it("has no notes for plain items", () => {
    expect(restoreFollowUpNotes({ ...empty, restored: { flows: 4 } })).toEqual([])
  })

  it("names the settings that were filled in", () => {
    const [note] = restoreFollowUpNotes({ ...empty, restoredSettings: ["Color theme", "Fonts"] })
    expect(note).toContain("Restored settings: Color theme, Fonts.")
    expect(note).toContain("Settings already in your account were kept.")
  })

  it("adds one note per place that picks restored work up later", () => {
    const notes = restoreFollowUpNotes({
      ...empty,
      restoredToolRecords: 2,
      restoredMoreSavedWork: { learnCards: 1, coachMaterialVersions: 1, tournamentResults: 1, customOpponentPersonas: 1 },
    })
    expect(notes).toHaveLength(5)
    expect(notes[0]).toContain("tool data is syncing to this device now")
    expect(notes[1]).toContain("Reason Editor")
    expect(notes[2]).toContain("Coach Materials")
    expect(notes[3]).toContain("Tournament Results")
    expect(notes[4]).toContain("come back private")
  })
})
