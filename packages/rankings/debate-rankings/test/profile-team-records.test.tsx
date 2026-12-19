// @vitest-environment jsdom
/**
 * @fileoverview Team-page records section: loading, one line per tournament
 * newest first, unmatched and error states, and Sync re-reading the sources.
 */
import { afterEach, describe, expect, it, vi } from "vite-plus/test"
import { ProfileTeamRecords } from "../src/leaderboard/profile/ProfileTeamRecords"
import { click, flush, mount, type Mounted } from "./helpers/mount"

let view: Mounted | undefined

afterEach(async () => {
  await view?.unmount()
  view = undefined
  vi.unstubAllGlobals()
})

describe("ProfileTeamRecords", () => {
  it("lists one line per tournament with the newest first", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          sources: [{ source: "tabroom", status: "matched", matchedAs: "Harker Kim & Lee", error: null }],
          tournaments: [
            { name: "Tournament of Champions", date: "2026-04-11", year: 2026, record: "4-2", source: "tabroom", url: null },
            { name: "Glenbrooks Speech and Debate Tournament", date: "2025-11-22", year: 2025, record: "5-1", source: "tabroom", url: null },
          ],
        }),
      })),
    )
    view = await mount(<ProfileTeamRecords dataset="hspf" school="Harker" team="Kim & Lee" />)
    await flush()
    const text = view.container.textContent ?? ""
    expect(text).toContain("Tournament records")
    const items = [...view.container.querySelectorAll("li")].map((li) => li.textContent)
    expect(items[0]).toContain("Tournament of Champions")
    expect(items[0]).toContain("4-2")
    expect(items[1]).toContain("Glenbrooks")
  })

  it("shows unmatched and source errors without throwing", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          sources: [
            { source: "college-results", status: "unmatched", matchedAs: null, error: null },
            { source: "tabroom", status: "error", matchedAs: null, error: "Tabroom round results need a signed-in session." },
          ],
          tournaments: [],
        }),
      })),
    )
    view = await mount(<ProfileTeamRecords dataset="hspf" school="Harker" team="Kim & Lee" />)
    await flush()
    expect(view.container.textContent).toContain("Tabroom: Tabroom round results need a signed-in session.")
  })

  it("re-reads with refresh=1 when Sync is pressed", async () => {
    const fetchMock = vi.fn(async (url: string) => ({
      ok: true,
      json: async () => ({ sources: [], tournaments: [] }),
    }))
    vi.stubGlobal("fetch", fetchMock)
    view = await mount(<ProfileTeamRecords dataset="cpd" school="Michigan" team="Barrett & Song" teamCode="BS" />)
    await flush()
    const button = [...view.container.querySelectorAll("button")].find((b) => b.textContent?.includes("Sync"))
    expect(button).toBeTruthy()
    await click(button!)
    await flush()
    expect(fetchMock.mock.calls.some((call) => String(call[0]).includes("refresh=1"))).toBe(true)
  })

  it("keeps a fetch failure inside the section", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline")
      }),
    )
    view = await mount(<ProfileTeamRecords dataset="hscx" school="Greenhill" team="Ng & Oh" />)
    await flush()
    expect(view.container.querySelector("[role=alert]")?.textContent).toContain("Could not load tournament records.")
  })
})
