// @vitest-environment jsdom
/**
 * @fileoverview Parliamentary `@handle` pages: a team and a school known only
 * from HS Parli or College Parli rankings.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { ProfileHandlePage, SchoolProfilePage } from "../src/leaderboard/profile/RankingProfiles"
import { resetParliProfileCacheForTests } from "../src/leaderboard/profile/ParliProfile"
import { flush, mount, type Mounted } from "./helpers/mount"

const m = vi.hoisted(() => ({
  loadRankingDataset: vi.fn(),
}))

vi.mock("@debate-ai/rankings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@debate-ai/rankings")>()),
  loadRankingDataset: m.loadRankingDataset,
}))

const hsTeam = {
  level: "hs",
  school: "Nueva",
  debaters: "Bernhard & Savla",
  handle: "nueva-bernhard-savla",
  schoolHandle: "nueva",
  seasons: [{ season: "2026-27", rank: 1, fieldSize: 360, region: "CA1", points: 58.5, wins: null, losses: null, winPct: null, elimWins: null, elimLosses: null }],
}

const hsSchool = {
  level: "hs",
  name: "Nueva",
  handle: "nueva",
  seasons: [
    {
      season: "2026-27",
      rank: 1,
      fieldSize: 25,
      region: "CA1",
      points: 465,
      wins: null,
      losses: null,
      teams: [{ debaters: "Bernhard & Savla", handle: "nueva-bernhard-savla", rank: 1, points: 58.5, wins: null, losses: null }],
    },
  ],
}

const collegeTeam = {
  level: "college",
  school: "Diablo Valley College",
  debaters: "Adrian Lossada & Jasper Pacheco",
  handle: "diablo-valley-college-lossada-pacheco",
  schoolHandle: "diablo-valley-college",
  seasons: [{ season: "2025-2026", rank: 1, fieldSize: 80, region: null, points: null, wins: 53, losses: 19, winPct: 73.6, elimWins: 14, elimLosses: 6 }],
}

let view: Mounted | null = null

beforeEach(() => {
  m.loadRankingDataset.mockReset()
  m.loadRankingDataset.mockImplementation(async (id: string) => ({ id, label: id, tournaments: [], majors: [], entries: [], field: null }))
})

afterEach(() => {
  view?.unmount()
  view = null
  resetParliProfileCacheForTests()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function settle(root: HTMLElement, text: string) {
  for (let i = 0; i < 50 && !root.textContent?.includes(text); i++) {
    await flush(() => new Promise((resolve) => setTimeout(resolve, 10)))
  }
}

function stubParli(body: { team?: unknown; school?: unknown }) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const path = String(url)
      if (path.startsWith("/api/rankings/parli-profile")) {
        return { ok: true, json: async () => ({ team: body.team ?? null, school: body.school ?? null }) }
      }
      if (path.startsWith("/api/rankings/hs-archive")) return { ok: true, json: async () => ({ lines: [] }) }
      if (path.startsWith("/api/rankings/school-directory")) return { ok: true, json: async () => ({ school: null }) }
      if (path.startsWith("/api/rankings/school-seasons")) return { ok: true, json: async () => ({ seasons: [], ranks: null, pending: 0 }) }
      if (path.startsWith("/api/follows")) return { ok: true, json: async () => ({ following: false, followers: 0, signedIn: false }) }
      return { ok: true, json: async () => ({}) }
    }),
  )
}

describe("parliamentary profile pages", () => {
  it("opens an HS Parli team page from its handle", async () => {
    stubParli({ team: hsTeam })
    view = await mount(<ProfileHandlePage slug="nueva-bernhard-savla" school={<p>school fallback</p>} />)
    await settle(view.container, "Bernhard & Savla")
    expect(view.container.textContent).toContain("HS Parli")
    expect(view.container.textContent).toContain("58.5")
    expect(view.container.querySelector('a[href="/@nueva"]')).not.toBeNull()
    expect(view.container.textContent).not.toContain("school fallback")
  })

  it("opens a College Parli team page from its handle", async () => {
    stubParli({ team: collegeTeam })
    view = await mount(<ProfileHandlePage slug="diablo-valley-college-lossada-pacheco" school={<p>school fallback</p>} />)
    await settle(view.container, "Adrian Lossada")
    expect(view.container.textContent).toContain("College Parli")
    expect(view.container.textContent).toContain("53–19")
    expect(view.container.querySelector('a[href="/@diablo-valley-college"]')).not.toBeNull()
  })

  it("opens an HS Parli school page and links its teams", async () => {
    stubParli({ school: hsSchool })
    view = await mount(<SchoolProfilePage slug="nueva" />)
    await settle(view.container, "Nueva")
    expect(view.container.textContent).toContain("HS Parli")
    expect(view.container.textContent).toContain("465")
    expect(view.container.querySelector('a[href="/@nueva-bernhard-savla"]')?.textContent).toBe("Bernhard & Savla")
  })
})
