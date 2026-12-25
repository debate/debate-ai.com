// @vitest-environment jsdom
/**
 * @fileoverview Mounts the Team Rankings panel (`LeaderboardPanel`) over
 * mocked datasets: the division table and its sorting/filtering, the LD
 * scope switcher, the Schools roll-up, past seasons, the champion banner and
 * the error states. The CSV loader, `grab` and the Next router are mocked.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { RankingEntry } from "@debate-ai/rankings";
import { click, flush, mount, type, type Mounted } from "./helpers/mount";

const m = vi.hoisted(() => ({
  loadRankingDataset: vi.fn(),
  grab: vi.fn(),
  replace: vi.fn(),
  search: "",
  pathname: "/rank",
}));

vi.mock("@debate-ai/rankings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@debate-ai/rankings")>()),
  loadRankingDataset: m.loadRankingDataset,
}));
vi.mock("grab-url", () => ({ default: m.grab }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(m.search),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => m.pathname,
}));

// The panel writes `/rank/<format>?…` with a plain history.replaceState (see
// `replaceUrl`), so that is what the tab tests watch.
vi.spyOn(window.history, "replaceState").mockImplementation((_state, _unused, url) => {
  m.replace(String(url));
});

const { LeaderboardPanel } = await import("../src/leaderboard/RankingsLeaderboardPanel");
const { clearLeaderboardDatasetMemory } = await import("../src/leaderboard/hooks/useLeaderboardData");
const { clearSchoolRankingsMemory } = await import("../src/leaderboard/hooks/useSchoolRankingsSnapshot");
const { currentSeasonYear } = await import("../src/leaderboard/leaderboardUtils");
const { clearRankBaselineCache } = await import("../src/leaderboard/rankBaseline");
const { clearTeamMetadataCache } = await import("../src/team-metadata-cache");

function entry(rank: number, name: string, school: string, adjustedRating: number): RankingEntry {
  return {
    rank,
    name,
    school,
    adjustedRating,
    deviation: 40,
    matches: 20 + rank,
    rating: adjustedRating + 80,
    hash: `${name}-${rank}`,
    affWinRate: 60,
    negWinRate: 55,
    affElimWinRate: 50,
    negElimWinRate: null,
  };
}

function dataset(id: string, entries: RankingEntry[]) {
  return {
    id,
    label: id,
    tournaments: ["toc"],
    majors: [],
    entries,
    field: { affWinRate: 51.2, negWinRate: 48.8, affElimWinRate: 47.5, negElimWinRate: 52.5 },
  };
}

const PF = dataset("hspf", [
  entry(1, "Kim & Lee", "Harker", 1900),
  entry(2, "Doe & Roe", "Strake Jesuit", 1800),
  entry(3, "Ng & Oh", "Harker", 1700),
]);

/** Fires the mousedown Radix tabs activate on. */
async function pressTab(root: HTMLElement, label: string) {
  const tab = [...root.querySelectorAll('[role="tab"]')].find((t) => t.textContent?.trim() === label);
  if (!tab) throw new Error(`no tab ${label}`);
  await flush(() => {
    tab.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
  });
}

function headerButton(root: HTMLElement, label: string): HTMLButtonElement {
  const btn = [...root.querySelectorAll("th button")].find((b) => b.textContent?.trim() === label);
  if (!btn) throw new Error(`no header ${label}`);
  return btn as HTMLButtonElement;
}

/** Team labels (school, then debaters) in the table body, in row order. */
function rowNames(root: HTMLElement): string[] {
  // The Team cell is the one titled "School · Name" (a +/− column may precede it).
  return [...root.querySelectorAll("tbody tr")].map((tr) => tr.querySelector('td[title*=" · "]')?.textContent ?? "");
}

let view: Mounted | undefined;

beforeEach(() => {
  clearLeaderboardDatasetMemory();
  clearSchoolRankingsMemory();
  clearRankBaselineCache();
  clearTeamMetadataCache();
  m.search = "";
  m.pathname = "/rank";
  m.replace.mockReset();
  m.loadRankingDataset.mockReset();
  m.loadRankingDataset.mockImplementation(async (id: string) =>
    id === "hspf" ? PF : dataset(id, [entry(1, `Top ${id}`, `School ${id}`, 1500)]),
  );
  m.grab.mockReset();
  m.grab.mockResolvedValue({
    data: {
      [String(currentSeasonYear())]: { pf_champion: "Harker KL", policy_topic: "Oceans", policy_topic_name: "Ocean policy" },
      "2010": { pf_champion: "Old Champs" },
    },
  });
});

afterEach(async () => {
  await view?.unmount();
  view = undefined;
});

describe("LeaderboardPanel", () => {
  it("keeps the filter bar sticky above the scrolling rankings", async () => {
    view = await mount(<LeaderboardPanel />);
    await flush();
    const bar = view.container.querySelector('[data-testid="rankings-filter-bar"]');
    expect(bar).not.toBeNull();
    expect(bar!.className).toContain("sticky");
    expect(bar!.className).toContain("top-0");
    expect(bar!.className).toContain("z-40");
    // Event tabs, Teams/Schools, and the season select live inside the sticky bar.
    expect(bar!.querySelector('[aria-label="Debate event"]')).not.toBeNull();
    expect(bar!.querySelector('[aria-label="Rankings view"]')).not.toBeNull();
    expect(bar!.querySelector('[aria-label="Season"]')).not.toBeNull();
  });

  it("loads the PF dataset with the champion banner and field summary", async () => {
    view = await mount(<LeaderboardPanel />);
    await flush();
    const root = view.container;

    expect(m.loadRankingDataset).toHaveBeenCalledWith("hspf");
    // The app serves this at /api/history; a bare "history" resolves to the
    // page route /history, which 404s.
    expect(m.grab).toHaveBeenCalledWith("history", expect.objectContaining({ baseURL: "/api/" }));
    expect(root.textContent).toContain("Harker KL");
    expect(root.querySelectorAll("tbody tr")).toHaveLength(3);
    expect(root.textContent).toContain("Kim & Lee");
    expect(root.textContent).toContain("Side bias");
    // Compact text, no bars: 51.2% aff leans aff by 1, 47.5% aff in elims leans neg by 2.
    expect(root.textContent).toContain("Aff Bias +1");
    expect(root.textContent).toContain("Neg Elims Bias +2");
    expect(root.querySelector('[role="img"][aria-label^="Overall"]')).toBeNull();
  });

  it("sorts by a header and toggles direction, and filters rows", async () => {
    view = await mount(<LeaderboardPanel />);
    await flush();
    const root = view.container;

    // The Team column sorts by school: Harker first, then Strake Jesuit.
    await click(headerButton(root, "Team"));
    expect(rowNames(root)[0]).toContain("Harker");
    expect(root.querySelector('th[aria-sort="ascending"]')?.textContent).toContain("Team");
    await click(headerButton(root, "Team"));
    expect(rowNames(root)[0]).toContain("Doe & Roe");
    expect(root.querySelector('th[aria-sort="descending"]')?.textContent).toContain("Team");

    await click(headerButton(root, "Rating"));
    expect(root.querySelector('th[aria-sort="descending"]')?.textContent).toContain("Rating");

    const filter = root.querySelector<HTMLInputElement>('[aria-label="Filter rankings by name or school"]')!;
    await type(filter, "strake");
    expect(root.querySelectorAll("tbody tr")).toHaveLength(1);
    await type(filter, "nobody");
    expect(root.textContent).toContain('No entries match "nobody".');
  });

  /** Answers the rank-baseline route with `body` (or a 404-style miss for `null`), and everything else with `other`. */
  function stubBaseline(body: unknown, other?: (url: string) => Response) {
    return vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      const href = String(url);
      if (href.startsWith("/api/rankings/rank-baseline")) {
        return body === null ? new Response("{}", { status: 404 }) : new Response(JSON.stringify(body));
      }
      return other ? other(href) : new Response("{}", { status: 404 });
    });
  }

  const rowChanges = (root: HTMLElement) =>
    [...root.querySelectorAll("tbody tr")].map((tr) => tr.querySelectorAll("td")[1]?.textContent);

  it("shows places moved since last month's saved rankings, blank for teams not ranked then", async () => {
    const savedAt = Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() - 1, 1, 12) / 1000;
    const fetchSpy = stubBaseline({
      scope: "team:hspf",
      capturedAt: savedAt,
      rows: [
        { rank: 1, school: "Strake Jesuit", name: "Doe & Roe" },
        { rank: 2, school: "Harker", name: "Lee & Kim" },
      ],
    });
    try {
      view = await mount(<LeaderboardPanel />);
      await flush();
      await flush();
      const root = view.container;

      expect(fetchSpy).toHaveBeenCalledWith("/api/rankings/rank-baseline?scope=team%3Ahspf");
      // Last season's list is no longer loaded for the column.
      expect(m.loadRankingDataset).not.toHaveBeenCalledWith("hspf", currentSeasonYear() - 1);
      expect(root.querySelector("thead")?.textContent).toContain("+/−");
      // Kim & Lee 2 → 1, Doe & Roe 1 → 2, Ng & Oh not in the save: blank, never "new".
      expect(rowChanges(root)).toEqual(["+1", "-1", ""]);
      const tooltip = root.querySelector('th [aria-label="About rank change"]')?.closest("[title]")?.getAttribute("title");
      if (tooltip) expect(tooltip).toContain("last month's rankings");

      await click(headerButton(root, "+/−"));
      expect(rowNames(root)[0]).toContain("Kim & Lee");
      expect(rowNames(root)[2]).toContain("Ng & Oh");
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it("hides the +/− column when no earlier saved ranking exists", async () => {
    const fetchSpy = stubBaseline({ scope: "team:hspf", capturedAt: null, rows: null });
    try {
      view = await mount(<LeaderboardPanel />);
      await flush();
      await flush();
      const root = view.container;

      expect(root.querySelectorAll("tbody tr")).toHaveLength(3);
      expect(root.querySelector("thead")?.textContent).not.toContain("+/−");
      expect(root.textContent).not.toContain("new");
      expect(m.loadRankingDataset).not.toHaveBeenCalledWith("hspf", currentSeasonYear() - 1);
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it("switches division through the tabs and writes /rank/<format>", async () => {
    view = await mount(<LeaderboardPanel />);
    await flush();
    await pressTab(view.container, "Individual");
    await flush();

    expect(m.replace).toHaveBeenCalledWith("/rank/VLD");
    expect(m.loadRankingDataset).toHaveBeenCalledWith("hsld");
    // LD has two datasets, so a scope switcher appears.
    const scopes = [...view.container.querySelectorAll('[role="tab"]')].map((t) => t.textContent);
    expect(scopes).toContain("Full season");
    const sepOct = scopes.find((s) => s && s !== "Full season" && /Sep/.test(s));
    expect(sepOct).toBeTruthy();
    await pressTab(view.container, sepOct!);
    await flush();
    expect(m.loadRankingDataset).toHaveBeenCalledWith("hsld_sepoct");
  });

  it("opens College Policy from /rank/college-policy and writes that slug from the tab", async () => {
    m.pathname = "/rank/college-policy";
    view = await mount(<LeaderboardPanel />);
    await flush();
    expect(m.loadRankingDataset).toHaveBeenCalledWith("cpd");
    const selected = [...view.container.querySelectorAll('[aria-label="Debate event"] [role="tab"]')].find(
      (t) => t.getAttribute("aria-selected") === "true" || t.getAttribute("data-state") === "active",
    );
    expect(selected?.textContent).toContain("College Policy");

    await view.unmount();
    view = undefined;
    m.pathname = "/rank";
    m.replace.mockReset();
    view = await mount(<LeaderboardPanel />);
    await flush();
    await pressTab(view.container, "College Policy");
    await flush();
    expect(m.replace).toHaveBeenCalledWith("/rank/college-policy");
  });

  it("still opens College Policy from /rank/NDT and folds the address onto college-policy", async () => {
    m.pathname = "/rank/NDT";
    view = await mount(<LeaderboardPanel />);
    await flush();
    expect(m.loadRankingDataset).toHaveBeenCalledWith("cpd");
    expect(m.replace).toHaveBeenCalledWith("/rank/college-policy");
  });

  it("puts a Parli tab after College Policy that swaps in the NPDL rankings", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      new Response(
        JSON.stringify({
          source: "database",
          seasons: ["2024-25"],
          rankings: {
            season: "2024-25",
            teams: [{ rank: 1, school: "Parli Prep", debater1: "Ada", debater2: "Bo", region: "West", points: 99 }],
            schools: [],
          },
        }),
      ),
    );
    try {
      view = await mount(<LeaderboardPanel />);
      await flush();
      const root = view.container;
      await pressTab(root, "HS Parli");
      expect(m.replace).toHaveBeenCalledWith("/rank/PARLI");
      for (let i = 0; i < 50 && !root.textContent?.includes("Parli Prep"); i++) {
        await flush(() => new Promise((resolve) => setTimeout(resolve, 10)));
      }
      expect(root.textContent).toContain("HS Parli");
      expect(root.textContent).toContain("National Parliamentary Debate League rankings, 2024-25");
      expect(root.textContent).toContain("Ada & Bo");
      // No Tabroom rounds are synced for this season, so the card says so instead of drawing the graph.
      for (let i = 0; i < 50 && root.querySelector('[data-testid="h2h-network-empty"]')?.textContent?.includes("Loading"); i++) {
        await flush(() => new Promise((resolve) => setTimeout(resolve, 10)));
      }
      expect(root.querySelector('[data-testid="rankings-split-right"] [data-testid="h2h-network"]')).not.toBeNull();
      expect(root.textContent).not.toContain("Who debated whom");
      expect(root.querySelector('[data-testid="h2h-network-empty"]')?.textContent).toContain("No Tabroom rounds for the top HS Parli teams in 2024-25");
      // Parli reuses the shared Teams/Schools toggle and season select; the section has none of its own.
      expect(root.querySelector('[aria-label="Rankings view"]')).not.toBeNull();
      expect(root.querySelector('[aria-label="Parliamentary season"]')).toBeNull();
      expect(root.querySelector('[aria-label="Season"]')?.textContent).toContain("2024-25");
      expect(fetchSpy.mock.calls.map((c) => String(c[0]))).toContain("/api/rankings/npdl");

      await pressTab(root, "Schools");
      expect(m.replace).toHaveBeenCalledWith("/rank/PARLI?by=schools");
      expect(root.textContent).toContain("No schools ranked this season yet.");
      expect(root.querySelector('[data-testid="h2h-network"]')).toBeNull();
      await pressTab(root, "Teams");
      expect(m.replace).toHaveBeenCalledWith("/rank/PARLI");

      await pressTab(root, "HS Policy");
      expect(m.replace).toHaveBeenCalledWith("/rank/VCX");
      expect(root.querySelector('[aria-label="Rankings view"]')).not.toBeNull();
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it("opens College Parli from /rank/COLLEGE-PARLI and lists counted-debate teams", async () => {
    m.pathname = "/rank/COLLEGE-PARLI";
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      if (String(url).startsWith("/api/rankings/college-parli")) {
        return new Response(
          JSON.stringify({
            source: "database",
            seasons: ["2026-2027"],
            rankings: {
              season: "2026-2027",
              teams: [
                {
                  rank: 1,
                  school: "UC Berkeley",
                  debaters: "Elisandra Moulitsas-Batista & Hannah Schroers",
                  wins: 38,
                  losses: 8,
                  rounds: 46,
                  winPct: 82.6,
                  elimWins: 13,
                  elimLosses: 4,
                },
              ],
              schools: [{ rank: 1, school: "Rice University", teams: 6, wins: 95, losses: 42, rounds: 137, winPct: 69.3, elimWins: 22, elimLosses: 14 }],
              coverage: { meetings: 1, counted: 1, skippedStatus: 0, missingWinner: 0, incomplete: 0, tournaments: 1 },
            },
          }),
        );
      }
      return new Response("{}", { status: 404 });
    });
    try {
      view = await mount(<LeaderboardPanel />);
      await flush();
      const root = view.container;
      for (let i = 0; i < 50 && !root.textContent?.includes("Elisandra Moulitsas-Batista"); i++) {
        await flush(() => new Promise((resolve) => setTimeout(resolve, 10)));
      }
      expect(root.textContent).toContain("College Parli");
      expect(root.textContent).toContain("College parliamentary rankings from counted NPTE debates, 2026-2027");
      expect(root.textContent).toContain("38–8");
      await pressTab(root, "Schools");
      expect(m.replace).toHaveBeenCalledWith("/rank/COLLEGE-PARLI?by=schools");
      expect(root.textContent).toContain("Rice University");
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it("shows the four events and Parli plus a Teams/Schools toggle and rolls schools up per event", async () => {
    const { buildHsEliteSchools } = await import("../src/school-elite");
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      if (String(url).startsWith("/api/rankings/rank-baseline")) {
        return new Response(
          JSON.stringify({ scope: "school:VPF", capturedAt: Date.UTC(2026, 0, 1) / 1000, rows: [{ rank: 1, school: "Harker" }] }),
        );
      }
      const event = new URL(String(url), "http://localhost").searchParams.get("event") as "Public Forum" | "Lincoln-Douglas" | "Policy";
      return new Response(JSON.stringify({ event, pending: 0, ...buildHsEliteSchools([], event, 2026) }));
    });
    try {
      view = await mount(<LeaderboardPanel />);
      await flush();
      const root = view.container;

      const eventTabs = [...root.querySelectorAll('[aria-label="Debate event"] [role="tab"]')].map((t) => t.textContent?.trim());
      expect(eventTabs).toEqual(["College Policy", "HS Policy", "Forum", "Individual", "HS Parli", "College Parli"]);
      const viewTabs = [...root.querySelectorAll('[aria-label="Rankings view"] [role="tab"]')].map((t) => t.textContent?.trim());
      expect(viewTabs).toEqual(["Teams", "Schools"]);
      expect(root.textContent).not.toContain("All events");

      await pressTab(root, "Schools");
      expect(m.replace).toHaveBeenCalledWith("/rank/VPF?by=schools");
      // No /api/school-rankings in tests, so the snapshot is computed in the browser.
      for (let i = 0; i < 50 && !root.textContent?.includes("2 schools"); i++) {
        await flush(() => new Promise((resolve) => setTimeout(resolve, 10)));
      }
      expect(root.textContent).toContain("2 schools, ranked by a balanced score");
      expect(root.textContent).not.toContain("All events");
      expect(root.textContent).toContain("Top 20: the top high school PF programs of the last 20 years");

      // Each division loads this season only; the +/− column reads the saved baseline, not last season.
      expect([...new Set(m.loadRankingDataset.mock.calls.map((c) => c[0]))].sort()).toEqual(["cpd", "hscx", "hsld", "hspf"]);
      expect(m.loadRankingDataset).not.toHaveBeenCalledWith("hspf", currentSeasonYear() - 1);
      for (let i = 0; i < 50 && !root.querySelector("thead")?.textContent?.includes("+/−"); i++) {
        await flush(() => new Promise((resolve) => setTimeout(resolve, 10)));
      }
      expect(root.querySelector("thead")?.textContent).toContain("+/−");
      // Harker has a logo, so its name rides on the cell's title, not its text.
      expect(root.querySelector('[title="Harker"]')).not.toBeNull();
      expect(root.querySelector('[title="Strake Jesuit"]')).not.toBeNull();
      expect(root.textContent).not.toContain("School hscx");

      await click([...root.querySelectorAll("th button")].find((b) => b.textContent?.includes("School"))!);
      expect(root.querySelector("th[aria-sort]")).not.toBeNull();
      await click([...root.querySelectorAll("th button")].find((b) => b.textContent?.includes("Teams"))!);
      await click([...root.querySelectorAll("th button")].find((b) => b.textContent?.includes("Teams"))!);
      expect(root.querySelector('th[aria-sort="ascending"]')?.textContent).toContain("Teams");

      // Switching event while in Schools mode stays in Schools mode and switches event.
      await pressTab(root, "Individual");
      expect(m.replace).toHaveBeenCalledWith("/rank/VLD?by=schools");
      for (let i = 0; i < 50 && !root.textContent?.includes("top high school LD programs"); i++) {
        await flush(() => new Promise((resolve) => setTimeout(resolve, 10)));
      }
      expect(root.textContent).toContain("Top 20: the top high school LD programs of the last 20 years");
      expect(root.textContent).toContain("School hsld");
      expect(root.querySelector('[title="Strake Jesuit"]')).toBeNull();

      const filter = root.querySelector<HTMLInputElement>('[aria-label="Filter school rankings by school or team"]')!;
      await type(filter, "zzz");
      expect(root.textContent).toContain('No schools match "zzz".');

      // Toggling back to Teams drops ?by= and shows the LD team leaderboard.
      await pressTab(root, "Teams");
      expect(m.replace).toHaveBeenCalledWith("/rank/VLD");
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it("reads initial schools view from ?by=schools or legacy ?format=SCHOOLS", async () => {
    m.search = "format=SCHOOLS";
    view = await mount(<LeaderboardPanel />);
    const root = view.container;
    for (let i = 0; i < 50 && !root.textContent?.includes("2 schools"); i++) {
      await flush(() => new Promise((resolve) => setTimeout(resolve, 10)));
    }
    expect(root.textContent).toContain("2 schools, ranked by a balanced score");
  });

  it("shows the Schools error when every dataset fails", async () => {
    m.search = "format=VPF&by=schools";
    m.loadRankingDataset.mockRejectedValue(new Error("rankings offline"));
    view = await mount(<LeaderboardPanel />);
    await flush();
    expect(view.container.textContent).toContain("Error Loading Rankings");
    expect(view.container.textContent).toContain("rankings offline");
  });

  it("shows a division load error", async () => {
    m.loadRankingDataset.mockRejectedValue(new Error("CSV gone"));
    view = await mount(<LeaderboardPanel history={{}} />);
    await flush();
    expect(view.container.textContent).toContain("CSV gone");
    expect(m.grab).not.toHaveBeenCalled();
  });

  it("shows only the banner for a past season, under parent control", async () => {
    const onDivision = vi.fn();
    view = await mount(
      <LeaderboardPanel controlledDivision="VPF" controlledYear="2010" onControlledDivisionChange={onDivision} />,
    );
    await flush();
    const root = view.container;
    expect(root.textContent).toContain("Rankings start with the 2015-16 season.");
    expect(root.textContent).toContain("Old Champs");
    expect(m.loadRankingDataset).not.toHaveBeenCalled();
    // The internal filter bar is hidden when the parent controls the division.
    expect(root.querySelectorAll('[role="tab"]')).toHaveLength(0);
  });

  it("loads a past season's Elo ratings, with its TOC bids", async () => {
    const past = {
      ...dataset("hspf", [
        { ...entry(1, "Kim & Lee", "Harker", 90), matches: 0, affWinRate: null, negWinRate: null, tocBids: ["Greenhill", "TOCq"] },
        { ...entry(2, "Doe & Roe", "Strake Jesuit", 80), matches: 0, tocBids: [] },
      ]),
      tournaments: [],
      field: null,
      source: "extinction",
      seasonYear: 2020,
      bidTournaments: [{ code: "Greenhill", name: "Greenhill Fall Classic", date: "2019-09-20", bid: "Octos" }],
    };
    m.loadRankingDataset.mockImplementation(async () => past);
    view = await mount(<LeaderboardPanel controlledDivision="VPF" controlledYear="2020" />);
    await flush();
    const root = view.container;
    expect(m.loadRankingDataset).toHaveBeenCalledWith("hspf", 2020);
    expect(root.textContent).toContain("compiled from Tabroom round results");
    expect(root.textContent).not.toMatch(/extinction/i);
    expect(headerButton(root, "Bids")).toBeTruthy();
    const bid = root.querySelector('[aria-label^="2 TOC bids"]');
    expect(bid?.getAttribute("aria-label")).toBe("2 TOC bids: Greenhill Fall Classic, TOCq");
  });

  it("shows the policy topic name on the policy tab", async () => {
    view = await mount(<LeaderboardPanel controlledDivision="VCX" />);
    await flush();
    expect(view.container.textContent).toContain("Ocean policy");
    expect(m.loadRankingDataset).toHaveBeenCalledWith("hscx");
  });
});
