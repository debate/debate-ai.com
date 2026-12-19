// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import type { RankingDataset, RankingEntry } from "../../src/types"
import { click, flush, mount, type, type Mounted } from "../helpers/mount"

const m = vi.hoisted(() => ({
  all: { datasets: [] as unknown[], loading: false, error: null as string | null },
  mine: { role: "debater", partner: "", teams: {} as Record<string, string> },
}))

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: unknown }) => <a href={href} {...rest}>{children as never}</a>,
}))
vi.mock("../../src/leaderboard/hooks/useAllRankingDatasets", () => ({ useAllRankingDatasets: () => m.all }))
vi.mock("../../src/leaderboard/my-ranked-teams/useMyRankedTeams", () => ({ useMyRankedTeams: () => ({ value: m.mine }) }))

import { MatchupSimulator, TeamPicker } from "../../src/leaderboard/profile/MatchupSimulator"
import { teamSlug } from "../../src/leaderboard/profile/rankingProfileHelpers"

const entry = (rank: number, school: string, name: string, rating: number, over: Partial<RankingEntry> = {}): RankingEntry => ({
  rank,
  school,
  name,
  adjustedRating: rating,
  deviation: 60,
  matches: 24,
  rating,
  hash: `h${rank}`,
  affWinRate: 55,
  negWinRate: 45,
  affElimWinRate: null,
  negElimWinRate: null,
  ...over,
})

const PF: RankingEntry[] = [
  entry(1, "Harker", "Ann Lee & Bo Kim", 1900),
  entry(2, "Harker", "Cy Dee & Di Eng", 1850),
  entry(3, "Lexington", "Ed Fox & Flo Gil", 1800),
  entry(4, "Harker", "Ann Lee & Hal Ito", 1750, { matches: 3, affWinRate: null, negWinRate: null }),
  entry(5, "Strake", "Ivy Jay & Kim Lo", 1700),
]
const CX: RankingEntry[] = [entry(1, "Emory", "Moe Ng & Ned Oh", 1600), entry(2, "Kansas", "Pat Qi & Rae Su", 1500), entry(3, "Harker", "Ann Lee & Zed Yu", 1400)]

const dataset = (id: string, label: string, entries: RankingEntry[]): RankingDataset =>
  ({ id, label, tournaments: [], majors: [], entries, field: null }) as unknown as RankingDataset

const slug = (e: RankingEntry) => teamSlug(e)

let view: Mounted | null = null
beforeEach(() => {
  m.all = { datasets: [dataset("hspf", "HS Public Forum", PF), dataset("hscx", "HS Policy", CX)], loading: false, error: null }
  m.mine = { role: "debater", partner: "", teams: {} }
})
afterEach(async () => {
  await view?.unmount()
  view = null
  vi.restoreAllMocks()
})

const select = (label: string) => view!.container.querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`)!
const choose = (label: string, value: string) =>
  flush(() => {
    const el = select(label)
    el.value = value
    el.dispatchEvent(new Event("change", { bubbles: true }))
  })
const radio = (group: string, label: string) =>
  [...view!.container.querySelectorAll<HTMLButtonElement>(`[role=radiogroup][aria-label="${group}"] button`)].find((b) => b.textContent === label)!
const button = (label: string | RegExp) =>
  [...view!.container.querySelectorAll("button")].find((b) => (typeof label === "string" ? b.textContent === label : label.test(b.textContent ?? "")))!
const text = () => view!.container.textContent ?? ""
const slider = (label: string) => view!.container.querySelector<HTMLInputElement>(`input[type=range][aria-label="${label}"]`)!

describe("MatchupSimulator states", () => {
  it("shows loading and error messages and renders nothing without a division to pair", async () => {
    m.all = { datasets: [], loading: true, error: null }
    view = await mount(<MatchupSimulator />)
    expect(text()).toBe("Loading rankings…")
    m.all = { datasets: [], loading: false, error: "Rankings are down" }
    await view.rerender(<MatchupSimulator />)
    expect(text()).toBe("Rankings are down")
    m.all = { datasets: [dataset("hspf", "HS PF", [PF[0]])], loading: false, error: null }
    await view.rerender(<MatchupSimulator />)
    expect(view.container.innerHTML).toBe("")
  })

  it("offers every division with more than one entry, opening on the requested one", async () => {
    view = await mount(<MatchupSimulator initialDatasetId="hscx" title="Sim" />)
    expect(view.container.querySelector("h2")?.textContent).toBe("Sim")
    expect([...select("Division").options].map((o) => o.textContent)).toEqual(["HS Public Forum (5)", "HS Policy (3)"])
    expect(select("Division").value).toBe("hscx")
    await choose("Division", "hspf")
    expect(select("Team A").options.length).toBe(PF.length + 1)
  })

  it("prompts to set a team and asks for two different teams", async () => {
    view = await mount(<MatchupSimulator />)
    expect(view.container.querySelector('a[href="/settings?category=my-team"]')?.textContent).toBe("Set your team")
    expect(view.container.querySelector("table")).toBeNull()
    await choose("Team A", slug(PF[0]))
    await choose("Team B", slug(PF[0]))
    expect(text()).not.toContain("Pick two different teams.")
    expect([...select("Team B").options].some((o) => o.value === slug(PF[0]))).toBe(false)
  })
})

describe("MatchupSimulator free pairing", () => {
  const pair = async () => {
    view = await mount(<MatchupSimulator />)
    await choose("Team A", slug(PF[0]))
    await choose("Team B", slug(PF[2]))
  }

  it("models both sides in prelims and elims with a side recommendation", async () => {
    await pair()
    const rows = [...view!.container.querySelectorAll("tbody tr")]
    expect(rows).toHaveLength(2)
    expect(rows[0].textContent).toMatch(/Aff vs Lexington|Aff.*vs Ed Fox & Flo Gil neg/)
    expect(rows[0].querySelectorAll("td")).toHaveLength(4)
    for (const td of [...rows[0].querySelectorAll("td")].slice(1)) expect(td.textContent).toMatch(/^\d+%$/)
    expect(text()).toContain("Prelims:")
    expect(text()).toContain("Elims:")
    expect(text()).toContain("Team")
    expect(text()).toContain("School")
    expect(text()).toContain("Blended")
  })

  it("narrows the table by Team A's side and by round stage", async () => {
    await pair()
    await click(radio("Team A's side", "Aff"))
    expect(view!.container.querySelectorAll("tbody tr")).toHaveLength(1)
    expect(text()).not.toContain("Prelims:")
    await click(radio("Team A's side", "Neg"))
    expect(view!.container.querySelector("tbody td")?.textContent).toContain("Neg")
    await click(radio("Team A's side", "Both"))
    await click(radio("Round", "Prelim"))
    expect(view!.container.querySelectorAll("thead th")).toHaveLength(2)
    expect(text()).toContain("Prelims:")
    expect(text()).not.toContain("Elims:")
    await click(radio("Round", "Elim"))
    expect(view!.container.querySelectorAll("thead th")).toHaveLength(3)
    expect(text()).not.toContain("Prelims:")
    expect(radio("Round", "Elim").getAttribute("aria-checked")).toBe("true")
  })

  it("re-blends when the sliders move and applies a team's recommended mix", async () => {
    await pair()
    const before = view!.container.querySelector("tbody td:nth-child(2)")!.textContent
    await flush(() => {
      const s = slider("School performance")
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(s, "60")
      s.dispatchEvent(new Event("input", { bubbles: true }))
    })
    expect(text()).toContain("60%")
    await flush(() => {
      const s = slider("Individual performance")
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(s, "0")
      s.dispatchEvent(new Event("input", { bubbles: true }))
    })
    expect(slider("Individual performance").value).toBe("0")
    const recommended = [...view!.container.querySelectorAll("button")].filter((b) => b.textContent?.startsWith("Recommended"))
    expect(recommended).toHaveLength(2)
    await click(recommended[0])
    expect(slider("School performance").value).not.toBe("60")
    expect(view!.container.querySelector("tbody td:nth-child(2)")!.textContent).not.toBe(before)
  })

  it("describes a team's other entries and its only entry", async () => {
    view = await mount(<MatchupSimulator />)
    await choose("Team A", slug(PF[0]))
    await choose("Team B", slug(PF[4]))
    expect(text()).toContain("(3 entries)")
    expect(text()).toContain("(only entry)")
    expect(text()).toContain("— no other entries")
    expect(text()).toContain("(2 other entries)")
  })

  it("simulates 1000 rounds per side and discards the result when the pairing changes", async () => {
    await pair()
    expect(button(/Simulate 1.0k rounds per side/).hasAttribute("disabled")).toBe(false)
    await click(button(/Simulate/))
    const items = [...view!.container.querySelectorAll("ul li")]
    expect(items).toHaveLength(2)
    expect(items[0].textContent).toMatch(/Ann Lee & Bo Kim on Aff, 1.0k prelims: \d+ – \d+ Ed Fox & Flo Gil/)
    const [a, b] = items[0].textContent!.match(/(\d+) – (\d+)/)!.slice(1).map(Number)
    expect(a + b).toBe(1000)
    await click(radio("Team A's side", "Aff"))
    expect(view!.container.querySelectorAll("ul li")).toHaveLength(1)
    await choose("Team B", slug(PF[4]))
    expect(view!.container.querySelectorAll("ul li")).toHaveLength(0)
  })

  it("picks a random opponent other than team A", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0)
    view = await mount(<MatchupSimulator />)
    await choose("Team A", slug(PF[0]))
    expect(button(/Simulate/).hasAttribute("disabled")).toBe(true)
    await click(button("Random opponent"))
    expect(select("Team B").value).toBe(slug(PF[1]))
    expect(view!.container.querySelector("table")).not.toBeNull()
  })

  it("keeps each division's picks separate", async () => {
    await pair()
    await choose("Division", "hscx")
    expect(select("Team A").value).toBe("")
    await choose("Division", "hspf")
    expect(select("Team A").value).toBe(slug(PF[0]))
  })
})

describe("MatchupSimulator with a profile team", () => {
  it("locks team A to the profile's team and lists the others as opponents", async () => {
    view = await mount(<MatchupSimulator lockedTeamSlug={slug(PF[0])} />)
    expect(text()).toContain("#1 Ann Lee & Bo Kim — Harker")
    expect(view.container.querySelector('select[aria-label="Team A"]')).toBeNull()
    expect(view.container.querySelector("select[aria-label=Division]")).toBeNull()
    expect([...select("Opponent").options].map((o) => o.value)).not.toContain(slug(PF[0]))
    await choose("Opponent", slug(PF[1]))
    expect(view.container.querySelectorAll("tbody tr")).toHaveLength(2)
  })

  it("pre-fills the viewer's own team as side A and the profile team as the opponent", async () => {
    m.mine = { role: "debater", partner: "", teams: { hspf: slug(PF[2]) } }
    view = await mount(<MatchupSimulator lockedTeamSlug={slug(PF[0])} />)
    expect(text()).toContain("Your team is pre-filled from Settings.")
    expect(select("Team A (your team)").value).toBe(slug(PF[2]))
    expect(select("Opponent").value).toBe(slug(PF[0]))
    expect(view.container.querySelectorAll("tbody tr")).toHaveLength(2)
    await choose("Team A (your team)", slug(PF[1]))
    expect(select("Team A").value).toBe(slug(PF[1]))
  })

  it("keeps the profile team locked on the viewer's own profile", async () => {
    m.mine = { role: "debater", partner: "", teams: { hspf: slug(PF[0]) } }
    view = await mount(<MatchupSimulator lockedTeamSlug={slug(PF[0])} />)
    expect(view.container.querySelector('select[aria-label="Team A (your team)"]')).toBeNull()
    expect(text()).toContain("Team A")
  })

  it("ignores a saved team that is not ranked in the division", async () => {
    m.mine = { role: "debater", partner: "", teams: { hspf: "nobody-here" } }
    view = await mount(<MatchupSimulator />)
    expect(text()).toContain("Set your team")
    expect(select("Team A").value).toBe("")
  })
})

describe("TeamPicker", () => {
  it("filters by name or school but keeps the current pick listed", async () => {
    const onChange = vi.fn()
    view = await mount(<TeamPicker label="Team A" entries={PF} value={slug(PF[0])} onChange={onChange} />)
    const filter = view.container.querySelector("input") as HTMLInputElement
    expect(filter.placeholder).toBe("Filter 5 teams by name or school")
    await type(filter, "lexington")
    expect([...select("Team A").options].map((o) => o.textContent)).toEqual([
      "Choose a team…",
      "#1 Ann Lee & Bo Kim — Harker",
      "#3 Ed Fox & Flo Gil — Lexington",
    ])
    await type(filter, "kim lo")
    expect([...select("Team A").options].map((o) => o.value)).toEqual(["", slug(PF[0]), slug(PF[4])])
    await choose("Team A", slug(PF[4]))
    expect(onChange).toHaveBeenCalledWith(slug(PF[4]))
  })
})
