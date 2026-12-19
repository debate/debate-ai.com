// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { flush, mount, type Mounted } from "../helpers/mount"

const m = vi.hoisted(() => ({ fetchElite: vi.fn(), history: null as unknown, loadHs: vi.fn() }))
vi.mock("../../src/school-elite", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/school-elite")>()),
  fetchSchoolElite: m.fetchElite,
}))
vi.mock("../../src/leaderboard/profile/ndtHistory", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/leaderboard/profile/ndtHistory")>()),
  useNdtHistory: () => m.history,
}))
vi.mock("../../src/leaderboard/profile/hsAllTimeTeams", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/leaderboard/profile/hsAllTimeTeams")>()),
  loadHsAllTimeTeams: m.loadHs,
}))

import { AllTimeRankingsView } from "../../src/leaderboard/AllTimeRankingsView"
import ndtHistory from "../../data/ndt-school-history.json"

let view: Mounted | null = null
beforeEach(() => {
  m.fetchElite.mockReset()
  m.loadHs.mockReset()
  m.loadHs.mockReturnValue(new Promise(() => {}))
  m.history = null
})
afterEach(async () => {
  await view?.unmount()
  view = null
})

describe("AllTimeRankingsView", () => {
  it("loads a high school event's schools from the server and lists them", async () => {
    let resolve!: (body: unknown) => void
    m.fetchElite.mockReturnValue(new Promise((r) => (resolve = r)))
    view = await mount(<AllTimeRankingsView division="VCX" view="schools" />)
    expect(view.container.textContent).toContain("Loading all-time schools...")
    await flush(() =>
      resolve({
        allTime: [
          { rank: 1, school: "Glenbrook North", handle: "glenbrook-north", score: 300.5, titles: 6 },
          { rank: 2, school: "Caddo Magnet", score: 120, titles: 0 },
        ],
      }),
    )
    expect(m.fetchElite).toHaveBeenCalledWith("Policy")
    const rows = [...view.container.querySelectorAll("ol li")]
    expect(rows).toHaveLength(2)
    expect(rows[0].querySelector("a")?.getAttribute("href")).toBe("/@glenbrook-north")
    expect(rows[1].textContent).not.toContain("title")
  })

  it("says the list is unavailable when the server has none or fails", async () => {
    m.fetchElite.mockResolvedValue({})
    view = await mount(<AllTimeRankingsView division="VLD" view="schools" />)
    await flush()
    expect(view.container.textContent).toContain("All-time school rankings are unavailable right now.")
    await view.unmount()
    m.fetchElite.mockRejectedValue(new Error("down"))
    view = await mount(<AllTimeRankingsView division="VPF" view="schools" />)
    await flush()
    expect(m.fetchElite).toHaveBeenLastCalledWith("Public Forum")
    expect(view.container.textContent).toContain("All-time school rankings are unavailable right now.")
  })

  it("shows a loading note for college until the NDT history arrives, then the all-seasons ranking", async () => {
    view = await mount(<AllTimeRankingsView division="NDT" />)
    expect(view.container.textContent).toContain("Loading all-seasons NDT points...")
    m.history = ndtHistory
    await view.rerender(<AllTimeRankingsView division="NDT" />)
    await flush()
    expect(view.container.textContent).not.toContain("Loading all-seasons NDT points...")
    expect(view.container.querySelector("ol li")).not.toBeNull()
  })
})
