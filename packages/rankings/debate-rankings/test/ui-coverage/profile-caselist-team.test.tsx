// @vitest-environment jsdom
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { click, flush, mount, type Mounted } from "../helpers/mount"

vi.mock("recharts", () => ({
  ResponsiveContainer: ({ children }: { children: ReactNode }) => <>{children}</>,
  BarChart: ({ data, children }: { data: unknown[]; children: ReactNode }) => (
    <svg data-testid="mock-bar-chart" data-bars={data.length}>
      {children}
    </svg>
  ),
  Bar: () => null,
  CartesianGrid: () => null,
  XAxis: () => null,
  YAxis: () => null,
  Legend: () => null,
  Tooltip: () => null,
}))
vi.mock("../../src/leaderboard/profile/ProfileCaselistDocuments", () => ({
  ProfileCaselistDocuments: ({ school, team }: { school: string; team: string }) => <div data-testid="docs">{`${school}|${team}`}</div>,
}))
vi.mock("../../src/leaderboard/profile/CaselistSyncButton", () => ({
  CaselistSyncButton: ({ onSynced }: { onSynced: () => void }) => (
    <button data-testid="sync" onClick={onSynced}>
      sync
    </button>
  ),
}))

import {
  ProfileCaselistTeam,
  editorHref,
  type CaselistTeamPayload,
  type CaselistTeamRound,
  type CaselistTeamSeason,
} from "../../src/leaderboard/profile/ProfileCaselistTeam"

let view: Mounted | null = null
const fetchMock = vi.fn()

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal("fetch", fetchMock)
})
afterEach(async () => {
  await view?.unmount()
  view = null
  vi.unstubAllGlobals()
})

const round = (id: number, over: Partial<CaselistTeamRound> = {}): CaselistTeamRound => ({
  id,
  side: "A",
  sideLabel: "Aff",
  tournament: `Tournament ${id}`,
  round: String(id),
  roundLabel: `Round ${id}`,
  opponent: `Opp ${id}`,
  judge: `Judge ${id}`,
  report: null,
  video: null,
  file: null,
  ...over,
})

const base = (over: Partial<CaselistTeamPayload> = {}): CaselistTeamPayload => ({
  configured: true,
  found: true,
  caselist: { name: "hspolicy25", displayName: "HS Policy 2025-26", event: "cx", level: "hs", year: 2025 },
  school: { name: "Strake Jesuit", displayName: "Strake Jesuit" },
  team: { name: "Strake Jesuit AB", displayName: "AB", debaters: ["Ann Bell"] },
  pageUrl: "https://opencaselist.com/hspolicy25/Strake/AB",
  rounds: [],
  cites: [],
  ...over,
})

async function open(data: CaselistTeamPayload | null, ok = true) {
  fetchMock.mockImplementation(async (url: string) => ({ ok, json: async () => data, url }))
  view = await mount(<ProfileCaselistTeam dataset="hscx" school="Strake Jesuit" team="AB" />)
  await flush()
}

const text = () => view!.container.textContent ?? ""
const buttonByText = (label: string) =>
  [...view!.container.querySelectorAll("button")].find((b) => b.textContent?.trim() === label) as HTMLButtonElement
const tab = (label: string) =>
  [...view!.container.querySelectorAll<HTMLElement>('[role="tab"]')].find((el) => el.textContent?.includes(label))!
const openTab = (label: string) =>
  flush(() => {
    tab(label).dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0, cancelable: true }))
  })

describe("ProfileCaselistTeam loading and fallbacks", () => {
  it("shows a loading note first", async () => {
    fetchMock.mockReturnValue(new Promise(() => {}))
    view = await mount(<ProfileCaselistTeam dataset="hscx" school="S" team="T" />)
    expect(text()).toContain("Loading caselist…")
  })

  it("falls back to the archive documents when no page is found, keeping the sync button", async () => {
    await open(base({ found: false }))
    expect(view!.container.querySelector('[data-testid="docs"]')?.textContent).toBe("Strake Jesuit|AB")
    expect(view!.container.querySelector('[data-testid="sync"]')).not.toBeNull()
  })

  it("falls back when the request fails or returns an error status", async () => {
    await open(null, false)
    expect(view!.container.querySelector('[data-testid="docs"]')).not.toBeNull()
    await view!.unmount()
    fetchMock.mockRejectedValue(new Error("offline"))
    view = await mount(<ProfileCaselistTeam dataset="hscx" school="S" team="T" />)
    await flush()
    expect(view.container.querySelector('[data-testid="docs"]')?.textContent).toBe("S|T")
  })

  it("requests the caselist for the dataset, school and team, and reloads with a synced flag after a sync", async () => {
    await open(base())
    expect(fetchMock.mock.calls[0][0]).toBe("/api/caselist-team?dataset=hscx&school=Strake+Jesuit&team=AB")
    await click(view!.container.querySelector('[data-testid="sync"]')!)
    await flush()
    expect(fetchMock.mock.calls.at(-1)![0]).toBe("/api/caselist-team?dataset=hscx&school=Strake+Jesuit&team=AB&synced=1")
  })
})

describe("ProfileCaselistTeam rounds", () => {
  const rounds = [
    round(1, { report: "Long round report text", file: { path: "a", name: "own.docx", url: "/files/own.docx" } }),
    round(2, { side: "N", sideLabel: "Neg", opponent: null, judge: null, file: { path: "b", name: "case.pdf", url: "https://files/case.pdf" } }),
    round(3, { side: "X", sideLabel: "Other", file: { path: "c", name: "stored.docx", url: "/files/stored.docx", textUrl: "/api/text/3" } }),
  ]

  it("lists rounds with side badges, the file counts, the synced date and the search link", async () => {
    await open(base({ rounds, cites: [], stored: true, syncedAt: 1_700_000_000, pageUrl: null, error: "Partial sync" }))
    const rows = [...view!.container.querySelectorAll("tbody tr")]
    expect(rows).toHaveLength(3)
    expect(rows[1].textContent).toContain("Neg")
    expect(rows[1].textContent).toContain("—")
    expect(text()).toContain("3 open-source documents disclosed.")
    expect(text()).toContain(`Synced from openCaselist ${new Date(1_700_000_000_000).toLocaleDateString()}.`)
    expect(text()).toContain("Partial sync")
    expect(text()).not.toContain("openCaselist page")
    const search = [...view!.container.querySelectorAll("a")].find((a) => a.textContent?.includes("Search these files"))
    expect(search?.getAttribute("href")).toBe("/search?caselist=1&school=Strake%20Jesuit&team=Strake%20Jesuit%20AB")
    const badges = rows.map((r) => r.querySelector("td:nth-child(3) span")?.className ?? "")
    expect(badges[0]).toContain("text-blue-700")
    expect(badges[1]).toContain("text-red-700")
    expect(badges[2]).toContain("text-muted-foreground")
  })

  it("singularizes the document count and does not link out to openCaselist", async () => {
    await open(base({ rounds: [rounds[0]] }))
    expect(text()).toContain("1 open-source document disclosed.")
    expect(text()).not.toContain("Synced from")
    expect(view!.container.querySelector('a[href^="https://opencaselist.com/"]')).toBeNull()
    expect(text()).not.toContain("openCaselist page")
  })

  it("expands and collapses a round report", async () => {
    await open(base({ rounds }))
    const toggle = view!.container.querySelector<HTMLButtonElement>("td button[aria-expanded]")!
    expect(toggle.getAttribute("aria-expanded")).toBe("false")
    expect(toggle.querySelector("span")?.className).toContain("line-clamp-2")
    await click(toggle)
    expect(toggle.getAttribute("aria-expanded")).toBe("true")
    expect(toggle.querySelector("span")?.className).toContain("whitespace-pre-wrap")
    await click(toggle)
    expect(toggle.querySelector("span")?.className).toContain("line-clamp-2")
  })

  it("offers the editor and download links for a .docx and a plain download for other files", async () => {
    await open(base({ rounds }))
    const own = view!.container.querySelector('a[title="Open own.docx in the editor"]')!
    expect(own.getAttribute("href")).toBe(editorHref({ name: "own.docx", url: "/files/own.docx" }))
    expect(view!.container.querySelector('a[aria-label="Download own.docx"]')?.getAttribute("title")).toBe("Download own.docx")
    const pdf = view!.container.querySelector('a[aria-label="Download case.pdf"]')!
    expect(pdf.textContent).toBe(".pdf")
    expect(pdf.getAttribute("title")).toBe("case.pdf")
    expect(view!.container.querySelector('a[title="Open case.pdf in the editor"]')).toBeNull()
  })

  it("opens a stored speech doc in the editor with reading mode via the import route", async () => {
    await open(base({ rounds }))
    const read = [...view!.container.querySelectorAll("a")].find((a) => a.textContent?.trim() === "Read")!
    expect(read.getAttribute("href")).toBe(editorHref({ name: "stored.docx", url: "/files/stored.docx" }))
    expect(read.getAttribute("title")).toBe("Read stored.docx in the editor")
    expect(view!.container.querySelector('a[title="Open stored.docx in the editor"]')).toBeNull()
    expect(buttonByText("Hide")).toBeUndefined()
  })

  it("filters rounds by side, with pro/con labels for public forum", async () => {
    await open(base({ rounds, caselist: { name: "hspf25", displayName: "HS PF", event: "pf", level: "hs", year: 2025 } }))
    const chips = [...view!.container.querySelectorAll<HTMLButtonElement>('[aria-label="Filter by side"] button')]
    expect(chips.map((c) => c.textContent)).toEqual(["Both", "Pro", "Con"])
    await click(chips[2])
    expect(chips[2].getAttribute("aria-pressed")).toBe("true")
    expect([...view!.container.querySelectorAll("tbody tr")].map((r) => r.querySelector("td")?.textContent)).toEqual(["Tournament 2"])
    await click(chips[1])
    expect(view!.container.querySelectorAll("tbody tr")).toHaveLength(1)
    await click(chips[0])
    expect(view!.container.querySelectorAll("tbody tr")).toHaveLength(3)
  })

  it("says so when a side has no rounds or cites", async () => {
    await open(base({ rounds: [rounds[0]] }))
    await click(buttonByText("Neg"))
    expect(text()).toContain("No rounds disclosed for this side.")
    await openTab("Cited arguments")
    expect(text()).toContain("No cited arguments for this side.")
  })
})

describe("ProfileCaselistTeam opponents and seasons", () => {
  it("shows an empty label when the opponent disclosed no file", async () => {
    await open(
      base({
        rounds: [
          round(1, {
            opponentRound: {
              roundId: 9,
              school: "Carrollton",
              team: "CD",
              debaters: [],
              side: "N",
              sideLabel: "Neg",
              report: null,
              pageUrl: "/@cd",
              file: null,
            },
          }),
        ],
      }),
    )
    expect(text()).toContain("No speech doc disclosed")
  })

  it("links Full debates Read controls to the editor import route for both sides", async () => {
    await open(
      base({
        rounds: [
          round(1, {
            file: { path: "a", name: "own.docx", url: "/f/own.docx", textUrl: "/api/text/own" },
            opponentRound: {
              roundId: 9,
              school: "Carrollton",
              team: "CD",
              debaters: [],
              side: "N",
              sideLabel: "Neg",
              report: null,
              pageUrl: "/@cd",
              file: { path: "o", name: "opp.docx", url: "/f/opp.docx", textUrl: "/api/text/opp" },
            },
          }),
        ],
      }),
    )
    const section = view!.container.querySelector('[data-testid="full-debates-section"]')!
    expect(section).not.toBeNull()
    const reads = [...section.querySelectorAll("a")].filter((a) => a.textContent?.trim() === "Read")
    expect(reads.map((a) => a.getAttribute("href"))).toEqual([
      editorHref({ name: "own.docx", url: "/f/own.docx" }),
      editorHref({ name: "opp.docx", url: "/f/opp.docx" }),
    ])
  })

  it("switches between synced seasons from the picker", async () => {
    const season = (name: string, roundId: number): CaselistTeamSeason => ({
      caselist: { name, displayName: `Caselist ${name}`, event: "cx", level: "hs", year: 2025 },
      school: { name: "Strake Jesuit", displayName: "Strake Jesuit" },
      team: { name: `${name}/AB`, displayName: "AB", debaters: [] },
      pageUrl: `https://opencaselist.com/${name}`,
      syncedAt: 1,
      rounds: [round(roundId)],
      cites: [],
    })
    await open(base({ seasons: [season("one", 11), season("two", 22)] }))
    const select = view!.container.querySelector<HTMLSelectElement>('select[aria-label="Season"]')!
    expect([...select.options].map((o) => o.textContent)).toEqual(["Caselist one · AB", "Caselist two · AB"])
    expect(view!.container.querySelector("tbody td")?.textContent).toBe("Tournament 11")
    await flush(() => {
      select.value = "1"
      select.dispatchEvent(new Event("change", { bubbles: true }))
    })
    expect(view!.container.querySelector("tbody td")?.textContent).toBe("Tournament 22")
    expect(view!.container.querySelector('a[href="https://opencaselist.com/two"]')).toBeNull()
  })

  it("shows a single season as plain text rather than a picker", async () => {
    await open(base({ seasons: [] }))
    expect(view!.container.querySelector("select")).toBeNull()
    expect(text()).toContain("HS Policy 2025-26 · AB")
  })
})

describe("ProfileCaselistTeam argument profile", () => {
  it("shows an empty note when reports have no parseable argument lines", async () => {
    await open(base({ rounds: [round(1, { report: "Long round report text" })] }))
    await openTab("Argument profile")
    expect(view!.container.querySelector('[data-testid="arg-profile-empty"]')).not.toBeNull()
    expect(text()).toContain("No parseable argument lines")
  })

  it("charts goes-for / wins-on / loses-to totals from labelled reports", async () => {
    await open(
      base({
        rounds: [
          round(1, {
            side: "N",
            sideLabel: "Neg",
            report: "1AC: Warming\n2NR: States CP, Politics DA\nDecision: Neg",
          }),
          round(2, {
            side: "N",
            sideLabel: "Neg",
            report: "2NR: States CP\nDecision: Neg",
          }),
          round(3, {
            side: "A",
            sideLabel: "Aff",
            report: "1AC: Space Colonization\n2NR: Cap K\nDecision: Neg",
            opponentRound: {
              roundId: 30,
              school: "Emory",
              team: "EY",
              debaters: [],
              side: "N",
              sideLabel: "Neg",
              report: "2NR: Cap K\nDecision: Neg",
              pageUrl: "/@emory-ey",
              file: null,
            },
          }),
        ],
      }),
    )
    expect(tab("Argument profile").textContent).toMatch(/Argument profile \(\d+\)/)
    await openTab("Argument profile")
    const profile = view!.container.querySelector('[data-testid="arg-profile"]')!
    expect(profile).not.toBeNull()
    expect(profile.querySelector('[data-testid="arg-profile-chart"]')).not.toBeNull()
    expect(profile.textContent).toContain("Goes for")
    expect(profile.textContent).toContain("Wins on")
    expect(profile.textContent).toContain("Loses to")
    expect(profile.textContent).toMatch(/States CP|Politics DA|Cap K|Space Colonization/)
    expect(profile.textContent).toContain("Recurring specifics")
    expect(profile.textContent).toContain("States")
  })
})

describe("ProfileCaselistTeam cites", () => {
  const cites = [
    { id: 1, roundId: 1, title: "Politics DA", cites: "**Smith 24** says", side: "N", sideLabel: "Neg", tournament: "TOC", roundLabel: "R3", opponent: "Opp", judge: "Judge", createdAt: null },
    { id: 2, roundId: 1, title: "Case", cites: "   ", side: "A", sideLabel: "Aff", tournament: null, roundLabel: "", opponent: null, judge: null, createdAt: null },
  ]

  it("lists cites with their round details, expanding one at a time or all at once", async () => {
    await open(base({ cites }))
    await openTab("Cited arguments")
    expect(text()).toContain("Politics DA")
    expect(text()).toContain("TOC · R3 · vs Opp · Judge")
    const titleButtons = [...view!.container.querySelectorAll<HTMLButtonElement>('li button[aria-expanded]')]
    await click(titleButtons[0])
    expect(titleButtons[0].getAttribute("aria-expanded")).toBe("true")
    expect(text()).toContain("Smith 24")
    await click(titleButtons[1])
    expect(text()).toContain("No cite text.")

    expect(buttonByText("Collapse all")).toBeDefined()
    await click(buttonByText("Collapse all"))
    expect(titleButtons.every((b) => b.getAttribute("aria-expanded") === "false")).toBe(true)
    await click(buttonByText("Expand all"))
    expect(titleButtons.every((b) => b.getAttribute("aria-expanded") === "true")).toBe(true)
    await click(titleButtons[0])
    expect(titleButtons[0].getAttribute("aria-expanded")).toBe("false")
  })

  it("copies a cite to the clipboard and confirms", async () => {
    const writeText = vi.fn()
    vi.stubGlobal("navigator", { clipboard: { writeText } })
    await open(base({ cites }))
    await openTab("Cited arguments")
    await click(view!.container.querySelector('button[aria-label="Copy cites for Politics DA"]')!)
    expect(writeText).toHaveBeenCalledWith("Politics DA\n**Smith 24** says")
    expect(text()).toContain("Copied")
  })

  it("filters cites by side", async () => {
    await open(base({ cites }))
    await openTab("Cited arguments")
    await click(buttonByText("Aff"))
    const titles = [...view!.container.querySelectorAll("li span.block.font-medium")].map((n) => n.textContent)
    expect(titles).toEqual(["Case"])
  })
})

describe("editorHref", () => {
  it("resolves a relative file route against this origin and keeps absolute links", () => {
    expect(editorHref({ name: "a b.docx", url: "/api/f?x=1" })).toBe(
      `/import/docx?url=${encodeURIComponent(`${window.location.origin}/api/f?x=1`)}&name=a+b.docx`,
    )
    expect(editorHref({ name: "c.docx", url: "https://x.test/c.docx" })).toBe(
      `/import/docx?url=${encodeURIComponent("https://x.test/c.docx")}&name=c.docx`,
    )
  })
})
