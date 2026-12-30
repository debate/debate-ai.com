// @vitest-environment jsdom
/**
 * @fileoverview Mounts the team and school profile pages over mocked
 * rankings, plus their caselist-documents section: loading, error and
 * not-found states, the per-division stats, the school roll-up table, and
 * expanding / downloading / copying a caselist file.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { RankingEntry } from "@debate-ai/rankings";
import { click, flush, mount, type Mounted } from "./helpers/mount";

const m = vi.hoisted(() => ({
  loadRankingDataset: vi.fn(),
  grab: vi.fn(),
}));

vi.mock("@debate-ai/rankings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@debate-ai/rankings")>()),
  loadRankingDataset: m.loadRankingDataset,
}));
vi.mock("grab-url", () => ({ default: m.grab }));

function entry(rank: number, name: string, school: string, extra: Partial<RankingEntry> = {}): RankingEntry {
  return {
    rank,
    name,
    school,
    adjustedRating: 1800 - rank * 10,
    deviation: 40,
    matches: 20,
    rating: 1900,
    hash: `${school}-${name}`,
    affWinRate: 62.5,
    negWinRate: 50,
    affElimWinRate: null,
    negElimWinRate: 40,
    ...extra,
  };
}

function ds(id: string, entries: RankingEntry[]) {
  return { id, label: `Label ${id}`, tournaments: [], majors: [], entries, field: null };
}

const DOCS = {
  total: 3,
  documents: [
    {
      id: 1,
      pathHash: "a",
      caselistSlug: "hspolicy",
      caselistLabel: "HS Policy",
      school: "Harker",
      team: "Kim & Lee",
      side: "Aff",
      fileName: "Aff - Oceans.docx",
      archivePath: "x",
      html: "<p>Card text</p>",
      cardCount: 12,
      ingestedAt: 1_700_000_000,
      archiveDate: "2026-01-01",
    },
    {
      id: 2,
      pathHash: "b",
      caselistSlug: "hspolicy",
      caselistLabel: "HS Policy",
      school: "Harker",
      team: null,
      side: null,
      fileName: "Neg.docx",
      archivePath: "y",
      html: "<p>Neg</p>",
      cardCount: 3,
      ingestedAt: 1_700_000_000,
      archiveDate: null,
    },
  ],
};

let view: Mounted | undefined;
type FetchMock = ReturnType<typeof vi.fn<(url: string, init?: RequestInit) => Promise<unknown>>>;
let fetchMock: FetchMock;
let eloMock: FetchMock;
let followMock: FetchMock;
let caselistTeamMock: FetchMock;
let adminMock: FetchMock;
let classYearsMock: FetchMock;

async function load() {
  vi.resetModules();
  return import("../src/leaderboard/profile/RankingProfiles");
}

beforeEach(async () => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  m.grab.mockReset();
  m.grab.mockResolvedValue({ videos: [], total: 0, hasMore: false });
  m.loadRankingDataset.mockReset();
  m.loadRankingDataset.mockImplementation(async (id: string) => {
    if (id === "hspf") return ds(id, [entry(1, "Kim & Lee", "Harker"), entry(2, "Ng & Oh", "Harker"), entry(3, "Doe", "Other")]);
    if (id === "hsld") return ds(id, [entry(4, "Jane Kim", "Harker", { affWinRate: null })]);
    return ds(id, []);
  });
  const { clearSchoolSeasonsCache } = await import("../src/school-seasons");
  clearSchoolSeasonsCache();
  fetchMock = vi.fn(async (url: string, _init?: RequestInit): Promise<unknown> => {
    // Finished HS seasons for currently ranked team pages (empty unless a test stubs them).
    if (String(url).startsWith("/api/rankings/school-seasons")) {
      return { ok: true, json: async () => ({ seasons: [], ranks: null, pending: 0 }) };
    }
    if (String(url).startsWith("/api/rankings/team-records")) {
      return { ok: true, json: async () => ({ sources: [], tournaments: [] }) };
    }
    // Parliamentary profiles: none unless a test stubs one. A caselist body
    // would otherwise look like a match (`team` is an object on no ranking).
    if (String(url).startsWith("/api/rankings/parli-profile")) {
      return { ok: true, json: async () => ({ team: null, school: null }) };
    }
    return { ok: true, json: async () => DOCS };
  });
  eloMock = vi.fn(async (_url: string, _init?: RequestInit): Promise<unknown> => ({ ok: true, json: async () => ({ teams: {} }) }));
  followMock = vi.fn(async (_url: string, _init?: RequestInit): Promise<unknown> => ({
    ok: true,
    json: async () => ({ following: false, followers: 4, signedIn: false }),
  }));
  // The profile header's follow button reads `/api/follows` and the matchup
  // simulator reads the account's `/api/settings` (answered as signed out);
  // everything else these pages fetch is the caselist-documents list.
  // The team page asks `/api/caselist-team` first; by default the server has
  // no openCaselist session, so it falls back to the archive documents.
  adminMock = vi.fn(async (_url: string, _init?: RequestInit): Promise<unknown> => ({ ok: false, status: 401, json: async () => ({}) }));
  caselistTeamMock = vi.fn(async (_url: string, _init?: RequestInit): Promise<unknown> => ({
    ok: true,
    json: async () => ({ configured: false, found: false, rounds: [], cites: [] }),
  }));
  // Class years: empty guesses by default so DebaterClassYears hides the row.
  classYearsMock = vi.fn(async (_url: string, _init?: RequestInit): Promise<unknown> => ({
    ok: true,
    json: async () => ({ school: "Harker", guesses: [] }),
  }));
  vi.stubGlobal("fetch", (url: string, init?: RequestInit) => {
    const path = String(url);
    if (path.startsWith("/api/caselist-team")) return caselistTeamMock(url, init);
    // Weekly Elo snapshots: none saved yet unless a test says otherwise.
    if (path.startsWith("/api/rankings/elo-history")) return eloMock(url, init);
    if (path.startsWith("/api/rankings/class-years")) return classYearsMock(url, init);
    if (path.startsWith("/api/rankings/team-records")) {
      return Promise.resolve({ ok: true, json: async () => ({ sources: [], tournaments: [] }) });
    }
    // Parliamentary profiles are separate from the caselist documents fetch.
    if (path.startsWith("/api/rankings/parli-profile")) {
      return Promise.resolve({ ok: true, json: async () => ({ team: null, school: null }) });
    }
    if (path.startsWith("/api/follows")) return followMock(url, init);
    if (path.startsWith("/api/settings")) return Promise.resolve({ ok: false, status: 401, json: async () => ({}) });
    // The admin-only "Sync" button asks who is viewing: a guest here.
    if (path.startsWith("/api/admin/")) return adminMock(url, init);
    return fetchMock(url, init);
  });
});

afterEach(async () => {
  await view?.unmount();
  view = undefined;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("TeamProfilePage", () => {
  it("shows the team's stats, school link and caselist files", async () => {
    const { TeamProfilePage } = await load();
    const { teamHref } = await import("../src/leaderboard/profile/rankingProfileHelpers");
    const slug = teamHref({ school: "Harker", name: "Kim & Lee" }).split("/").pop()!;
    view = await mount(<TeamProfilePage slug={slug} />);
    await flush();
    const root = view.container;

    // The heading is the team label: Harker's logo (its name kept for screen readers), then the last names.
    expect(root.querySelector("h1")?.textContent).toBe("Harker Kim & Lee");
    expect(root.querySelector('a[href="/@harker"]')?.textContent).toBe("Harker");
    // The logo is the school link; no separate school-name line under it.
    expect(root.querySelectorAll('a[href="/@harker"]')).toHaveLength(1);
    expect(root.querySelector("h1 a[href=\"/@harker\"] img")).not.toBeNull();
    // No trademark info icon on the logo.
    expect(root.querySelector("[data-trademark-info]")).toBeNull();
    expect(root.textContent).toContain("Label hspf · rank 1 of 3");
    expect(root.textContent).toContain("63%");
    expect(root.textContent).toContain("Elim neg win %");
    expect(root.textContent).toContain("40%");
    // Stats without data are left out, and a band with none is hidden.
    expect(root.textContent).not.toContain("Elim aff win %");
    expect(root.querySelector('section[aria-label="Win rates"]')).not.toBeNull();
    expect(root.querySelector('section[aria-label="Rating model"]')).toBeNull();
    expect(root.textContent).toContain("Rank Nationally");
    expect(root.textContent).not.toContain("Field percentile");
    expect(root.textContent).toContain("Top 33%");
    expect(root.querySelector('section[aria-label="Standing"]')?.textContent).not.toContain("Matches");
    expect(caselistTeamMock.mock.calls[0][0]).toBe(
      "/api/caselist-team?dataset=hspf&school=Harker&team=Kim+%26+Lee",
    );
    expect(fetchMock.mock.calls.map((call) => String(call[0]))).toContain(
      "/api/caselist-documents?school=Harker&team=Kim+%26+Lee&limit=50",
    );
    expect(root.textContent).toContain("Files from Harker / Kim & Lee");
    expect(root.textContent).toContain("3 documents found");
    expect(root.textContent).toContain("Showing 2 of 3 documents.");
    expect(root.querySelector('a[href^="/search?caselist=1"]')?.getAttribute("href")).toBe(
      "/search?caselist=1&school=Harker&team=Kim%20%26%20Lee",
    );
    expect(followMock.mock.calls[0][0]).toMatch(/^\/api\/follows\?/);
    expect(followMock.mock.calls[0][0]).toContain("kind=team");
    expect(root.textContent).not.toMatch(/followers?\b/);
    expect(root.querySelector('a[href="/login"]')?.textContent).toContain("Sign in to follow");
  });

  it("lists finished seasons with rank and rating on a currently ranked HS team", async () => {
    fetchMock.mockImplementation(async (url: string, _init?: RequestInit): Promise<unknown> => {
      if (String(url).startsWith("/api/rankings/school-seasons")) {
        return {
          ok: true,
          json: async () => ({
            seasons: [
              {
                year: 2025,
                event: "Public Forum",
                teams: [{ rank: 7, fieldSize: 1200, name: "Kim & Lee", bids: 4, rating: 91 }],
              },
            ],
            ranks: null,
            pending: 0,
          }),
        };
      }
      if (String(url).startsWith("/api/rankings/team-records")) {
        return { ok: true, json: async () => ({ sources: [], tournaments: [] }) };
      }
      return { ok: true, json: async () => DOCS };
    });
    const { TeamProfilePage } = await load();
    const { teamHref } = await import("../src/leaderboard/profile/rankingProfileHelpers");
    const slug = teamHref({ school: "Harker", name: "Kim & Lee" }).split("/").pop()!;
    view = await mount(<TeamProfilePage slug={slug} />);
    await flush();
    await flush();
    const past = view.container.querySelector('[data-testid="past-high-school-seasons"]');
    expect(past).not.toBeNull();
    expect(past!.textContent).toContain("Past seasons");
    expect(past!.textContent).toContain("#7 / 1200");
    expect(past!.textContent).toContain("9.1");
    expect(past!.textContent).toContain("2024–25");
  });

  it("shows each debater's class year in muted gray under their name", async () => {
    classYearsMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        school: "Harker",
        guesses: [
          {
            debater: "Alice Kim",
            school: "Harker",
            classYear: "Sophomore",
            abbrev: "P",
            gradYear: null,
            seasons: [2026],
            firstYear: 2026,
            lastYear: 2026,
            source: "extinction-seasons",
            confidence: "medium",
          },
          {
            debater: "Blake Lee",
            school: "Harker",
            classYear: "Senior",
            abbrev: "S",
            gradYear: null,
            seasons: [2024, 2025, 2026, 2027],
            firstYear: 2024,
            lastYear: 2027,
            source: "extinction-seasons",
            confidence: "medium",
          },
        ],
      }),
    });
    const { TeamProfilePage } = await load();
    const { teamHref } = await import("../src/leaderboard/profile/rankingProfileHelpers");
    const slug = teamHref({ school: "Harker", name: "Kim & Lee" }).split("/").pop()!;
    view = await mount(<TeamProfilePage slug={slug} />);
    await flush();
    await flush();
    const years = view.container.querySelector('[aria-label="Debater class years"]');
    expect(years).not.toBeNull();
    expect(years!.textContent).toContain("Kim");
    expect(years!.textContent).toContain("Lee");
    expect(years!.textContent).toContain("Sophomore");
    expect(years!.textContent).toContain("Senior");
    expect(years!.textContent).not.toMatch(/\(P\)|\(S\)|P=|S=/);
    expect(years!.querySelectorAll(".text-muted-foreground").length).toBeGreaterThanOrEqual(2);
  });

  it("shows Fr/So/Jr/Sr class years under college team names the same way", async () => {
    m.loadRankingDataset.mockImplementation(async (id: string) =>
      id === "cpd"
        ? ds(id, [
            entry(1, "Gallagher & Song", "Emory", {
              debaters: ["Pat Gallagher", "Riley Song"],
            }),
          ])
        : ds(id, []),
    );
    classYearsMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        school: "Emory",
        guesses: [
          {
            debater: "Pat Gallagher",
            school: "Emory",
            classYear: "Junior",
            abbrev: "J",
            gradYear: null,
            seasons: [2025, 2026, 2027],
            firstYear: 2025,
            lastYear: 2027,
            source: "extinction-seasons",
            confidence: "medium",
          },
          {
            debater: "Riley Song",
            school: "Emory",
            classYear: "Freshman",
            abbrev: "F",
            gradYear: null,
            seasons: [2027],
            firstYear: 2027,
            lastYear: 2027,
            source: "extinction-seasons",
            confidence: "medium",
          },
        ],
      }),
    });
    const { TeamProfilePage } = await load();
    const { teamHref } = await import("../src/leaderboard/profile/rankingProfileHelpers");
    const slug = teamHref({ school: "Emory", name: "Gallagher & Song" }).split("/").pop()!;
    view = await mount(<TeamProfilePage slug={slug} />);
    await flush();
    await flush();
    const years = view.container.querySelector('[aria-label="Debater class years"]');
    expect(years).not.toBeNull();
    expect(years!.textContent).toContain("Gallagher");
    expect(years!.textContent).toContain("Song");
    expect(years!.textContent).toContain("Junior");
    expect(years!.textContent).toContain("Freshman");
    expect(years!.textContent).not.toMatch(/\(J\)|\(F\)|J=|F=/);
    const classYearsUrl = classYearsMock.mock.calls.map((call) => String(call[0])).find((url) => url.includes("/api/rankings/class-years"));
    expect(classYearsUrl).toContain("school=Emory");
  });

  it("shows rating badges: diamond for a 10.0 division, silver for an 8.4 one", async () => {
    m.loadRankingDataset.mockImplementation(async (id: string) => {
      if (id === "hspf") return ds(id, [entry(1, "Kim & Lee", "Harker", { adjustedRating: 100 })]);
      if (id === "hsld") return ds(id, [entry(4, "Kim & Lee", "Harker", { adjustedRating: 84 })]);
      return ds(id, []);
    });
    const { TeamProfilePage } = await load();
    const { teamHref } = await import("../src/leaderboard/profile/rankingProfileHelpers");
    const slug = teamHref({ school: "Harker", name: "Kim & Lee" }).split("/").pop()!;
    view = await mount(<TeamProfilePage slug={slug} />);
    await flush();
    const root = view.container;
    const diamonds = root.querySelectorAll('[data-rating-tier="diamond"]');
    const silvers = root.querySelectorAll('[data-rating-tier="silver"]');
    expect(diamonds.length).toBeGreaterThanOrEqual(2);
    expect(silvers.length).toBe(1);
    expect(root.querySelector("header [data-rating-tier]")?.textContent).toBe("Perfect 10");
    expect(root.textContent).toContain("Top");
  });

  it("charts the team's ranking progress from saved weeks and the live ranking", async () => {
    const { TeamProfilePage } = await load();
    const { teamHref } = await import("../src/leaderboard/profile/rankingProfileHelpers");
    const slug = teamHref({ school: "Harker", name: "Kim & Lee" }).split("/").pop()!;
    view = await mount(<TeamProfilePage slug={slug} />);
    await flush();
    const emptyHistory = view.container.querySelector('[data-testid="team-rankings-chart"]');
    expect(emptyHistory).not.toBeNull();
    expect(emptyHistory?.textContent).toContain("Current ranking");
    expect(emptyHistory?.getAttribute("data-chart-size")).toBe("single");
    expect(emptyHistory?.querySelector("[data-slot=chart]")).toBeNull();
    expect(view.container.querySelector('[data-testid="elo-sparkline"]')).toBeNull();
    await view.unmount();

    eloMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        teams: {
          "harker-kim-lee": [
            { month: "2026-W50", rating: 90, rank: 4 },
            { month: "2026-W51", rating: 95, rank: 1 },
          ],
        },
      }),
    });
    const fresh = await load();
    view = await mount(<fresh.TeamProfilePage slug={slug} />);
    await flush();
    expect(eloMock.mock.calls.at(-1)?.[0]).toBe("/api/rankings/elo-history?dataset=hspf&teams=harker-kim-lee");
    const chart = view.container.querySelector('[data-testid="team-rankings-chart"]');
    expect(chart?.textContent).toContain("2 saved weeks");
    expect(chart?.getAttribute("data-chart-size")).toBe("history");
  });

  it("keeps the team page up when the rankings history request fails", async () => {
    eloMock.mockRejectedValue(new Error("history down"));
    const { TeamProfilePage } = await load();
    const { teamHref } = await import("../src/leaderboard/profile/rankingProfileHelpers");
    const slug = teamHref({ school: "Harker", name: "Kim & Lee" }).split("/").pop()!;
    view = await mount(<TeamProfilePage slug={slug} />);
    await flush();
    expect(view.container.textContent).toContain("Kim");
    expect(view.container.querySelector('[data-testid="team-rankings-chart"]')?.textContent).toContain("Current ranking");
  });

  it("reports a link that matches no team", async () => {
    const { TeamProfilePage } = await load();
    view = await mount(<TeamProfilePage slug="nobody-at-all" />);
    await flush();
    expect(view.container.textContent).toContain("No ranked team matches this link.");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("shows the loading copy, then a load error", async () => {
    let reject!: (e: unknown) => void;
    m.loadRankingDataset.mockImplementation(() => new Promise((_res, rej) => (reject = rej)));
    const { TeamProfilePage } = await load();
    view = await mount(<TeamProfilePage slug="x" />);
    expect(view.container.textContent).toContain("Loading rankings…");
    await flush(() => reject(new Error("rankings down")));
    expect(view.container.textContent).toContain("rankings down");
  });
});

describe("TeamProfilePage header modals", () => {
  const slugOf = async () => {
    const { teamHref } = await import("../src/leaderboard/profile/rankingProfileHelpers");
    return teamHref({ school: "Harker", name: "Kim & Lee" }).split("/").pop()!;
  };
  const buttonLabelled = (root: HTMLElement, label: string) =>
    [...root.querySelectorAll("button")].find((b) => b.textContent === label) as HTMLElement | undefined;

  it("moves the simulator out of the page body behind a header button that opens a modal", async () => {
    const { TeamProfilePage } = await load();
    view = await mount(<TeamProfilePage slug={await slugOf()} />);
    await flush();
    const root = view.container;

    // Nothing of the simulator is on the page until its modal is opened.
    expect(root.textContent).not.toContain("vs. any ranked team");
    expect(root.querySelector('select[aria-label="Opponent"]')).toBeNull();
    // The buttons sit in the header; no markets button without a provider.
    const simulate = buttonLabelled(root, "Simulate matchup")!;
    expect(simulate.closest("header")).not.toBeNull();
    expect(buttonLabelled(root, "Prediction markets")).toBeUndefined();

    await click(simulate);
    const dialog = root.querySelector("dialog") as HTMLDialogElement;
    expect(dialog.hasAttribute("open")).toBe(true);
    expect(dialog.textContent).toContain("Simulate Kim & Lee vs. any ranked team");
    expect(dialog.querySelector('a[href="/settings?category=my-team"]')?.textContent).toBe("Set your team");
    expect(dialog.textContent).toContain("Simulate 1.0k rounds per side");

    await click(dialog.querySelector('button[aria-label="Close"]') as HTMLElement);
    expect(dialog.hasAttribute("open")).toBe(false);
    expect(root.textContent).not.toContain("Simulate 1.0k rounds per side");
  });

  it("opens the host's prediction markets in a second modal, mounted only when opened", async () => {
    const { TeamProfilePage } = await load();
    const { ProfileTeamMarketsProvider } = await import("../src/leaderboard/profile/ProfileTeamMarketsSlot");
    const markets = vi.fn(({ hashes, teamName, showEmpty }: { hashes: readonly string[]; teamName?: string; showEmpty?: boolean }) => (
      <section data-testid="markets">{`${teamName}|${hashes.join(",")}|${showEmpty}`}</section>
    ));
    view = await mount(
      <ProfileTeamMarketsProvider component={markets}>
        <TeamProfilePage slug={await slugOf()} />
      </ProfileTeamMarketsProvider>,
    );
    await flush();
    const root = view.container;
    expect(markets).not.toHaveBeenCalled();
    expect(root.querySelector('[data-testid="markets"]')).toBeNull();

    const button = buttonLabelled(root, "Prediction markets")!;
    expect(button.closest("header")).not.toBeNull();
    await click(button);
    const dialogs = root.querySelectorAll("dialog");
    const open = [...dialogs].filter((d) => d.hasAttribute("open"));
    expect(open).toHaveLength(1);
    expect(open[0].querySelector('[data-testid="markets"]')?.textContent).toBe("Kim & Lee|Harker-Kim & Lee|true");
    // The simulator is not mounted while the markets modal is open.
    expect(root.querySelector('select[aria-label="Opponent"]')).toBeNull();

    await click(open[0].querySelector('button[aria-label="Close"]') as HTMLElement);
    expect(root.querySelector('[data-testid="markets"]')).toBeNull();
  });
});

describe("SchoolProfilePage", () => {
  it("summarises the school across divisions and lists every entry", async () => {
    const { SchoolProfilePage } = await load();
    view = await mount(<SchoolProfilePage slug="harker" />);
    await flush();
    const root = view.container;

    expect(root.querySelector("h1")?.textContent).toBe("Harker");
    // With a logo, the logo stands in for the name: the heading is screen-reader only.
    expect(root.querySelector("h1")?.className).toBe("sr-only");
    expect(root.querySelector('header a[href="/@harker"] img')).not.toBeNull();
    expect(root.querySelector("[data-trademark-info]")).toBeNull();
    // Harker's info block: city, state, type and website from the bundled top-50 list.
    expect(root.querySelector("header [data-school-location]")?.textContent).toBe("San Jose, California");
    const mapLink = root.querySelector<HTMLAnchorElement>("header a[data-school-location]");
    const mapUrl = new URL(mapLink!.href);
    expect(mapUrl.origin + mapUrl.pathname).toBe("https://www.google.com/maps");
    expect(mapUrl.searchParams.get("q")).toBe("Harker, San Jose, California");
    expect(mapUrl.searchParams.get("t")).toBe("k");
    expect(mapLink!.target).toBe("_blank");
    expect(mapLink!.rel).toContain("noopener");
    expect(root.querySelector("header [data-school-type]")?.textContent).toBe("Private");
    expect(root.querySelector("header [data-school-type] [data-school-type-mark]")?.getAttribute("aria-label")).toBe("Private school");
    const website = root.querySelector<HTMLAnchorElement>("header a[data-school-website]")!;
    expect(website.getAttribute("href")).toBe("https://harker.org");
    expect(website.target).toBe("_blank");
    expect(website.rel).toContain("noopener");
    expect(website.getAttribute("aria-label")).toBe("Visit Harker website (harker.org)");
    expect(website.querySelector("svg")).not.toBeNull();
    expect(website.textContent).toBe("harker.org");
    expect(root.querySelector("header p")?.textContent).toBe("Label hsld · Label hspf");
    // Divisions, school info, then Follow (inline span) and Message (sign-in link when guest).
    const row = root.querySelector("header [data-school-header-row]")!;
    expect([...row.children].map((el) => el.tagName)).toEqual(["P", "DIV", "SPAN", "A"]);
    expect(row.children[0].textContent).toBe("Label hsld · Label hspf");
    expect(row.children[1].hasAttribute("data-school-info")).toBe(true);
    expect(row.children[2].hasAttribute("data-follow-inline")).toBe(true);
    expect(row.children[3].getAttribute("href")).toBe("/login");
    expect(row.children[3].textContent).toContain("Sign in to message");
    expect(root.querySelectorAll("[data-school-info]")).toHaveLength(1);
    const tiles = root.querySelector("[data-testid=school-stat-tiles]");
    expect(tiles?.textContent).not.toContain("Ranked entries");
    expect(tiles?.textContent).toContain("Best · Label hsld");
    expect(tiles?.textContent).toContain("Best · Label hspf");
    expect(root.textContent).toContain("Label hspf · 2 teams");
    const rows = root.querySelectorAll("table:not([data-event-ranks]) tbody tr");
    expect(rows).toHaveLength(3);
    // LD rows name the debater by last name, after the school.
    expect(rows[0].textContent).toContain("Harker Kim");
    expect(rows[0].textContent).toContain("—");
    const { teamHref } = await import("../src/leaderboard/profile/rankingProfileHelpers");
    expect(root.querySelector(`table a[href="${teamHref({ school: "Harker", name: "Jane Kim" })}"]`)?.textContent).toBe(
      "Kim",
    );
    const urls = fetchMock.mock.calls.map((call) => String(call[0]));
    expect(urls).toContain("/api/caselist-documents?school=Harker&limit=50");
    // Historical legend (program strength + past seasons) leads a high school page.
    expect(root.textContent).toContain("Historical legend");
    expect(root.textContent).toContain("Files from Harker");
    // Ranked high-school pages no longer mount the tournament archive block.
    expect(root.querySelector("[data-testid=hs-archive-school]")).toBeNull();
    expect(root.textContent).not.toContain("Every team the school took to a tournament");
    expect(urls.some((url) => url.startsWith("/api/rankings/hs-archive"))).toBe(false);
  });

  it("keeps an archive-only high school page without the tournament archive block", async () => {
    m.loadRankingDataset.mockImplementation(async (id: string) => ds(id, []));
    fetchMock.mockImplementation(async (url: string) => {
      const path = String(url);
      if (path.startsWith("/api/rankings/school-directory")) {
        return { ok: true, json: async () => ({ school: null }) };
      }
      if (path.startsWith("/api/rankings/hs-archive?school=old-prep")) {
        return {
          ok: true,
          json: async () => ({
            lines: [
              {
                tournamentId: "2010-varsity-toc",
                year: 2010,
                division: "Varsity",
                tournament: "Tournament of Champions",
                school: "Old Prep",
                schoolKey: "old-prep",
                code: "AB",
                debaters: "Ann Best & Bo Cole",
                handle: "old-prep-best-cole",
                wins: 4,
                losses: 2,
                seed: 8,
                teams: 70,
                elim: "Octafinalist",
                speakers: [],
              },
            ],
          }),
        };
      }
      if (path.startsWith("/api/rankings/school-seasons")) {
        return { ok: true, json: async () => ({ seasons: [], ranks: null, pending: 0 }) };
      }
      return { ok: true, json: async () => DOCS };
    });
    const { SchoolProfilePage } = await load();
    view = await mount(<SchoolProfilePage slug="old-prep" />);
    await vi.waitFor(() => expect(view?.container.querySelector("h1")?.textContent).toBe("Old Prep"));
    const root = view.container;
    expect(root.textContent).toContain("No ranked entries yet");
    expect(root.querySelector("[data-testid=hs-archive-school]")).toBeNull();
    expect(root.textContent).not.toContain("Tournament archive");
    expect(root.textContent).not.toContain("Every team the school took to a tournament");
  });

  it("words a college's public or private mark as a college and links its site", async () => {
    m.loadRankingDataset.mockImplementation(async (id: string) =>
      id === "cpd" ? ds(id, [entry(1, "Smith & Jones", "Kansas")]) : ds(id, []),
    );
    const { SchoolProfilePage } = await load();
    view = await mount(<SchoolProfilePage slug="kansas" />);
    await flush();
    const root = view.container;
    expect(root.querySelector("header [data-school-type-mark]")?.getAttribute("aria-label")).toBe("Public college");
    expect(root.querySelector("header [data-school-type]")?.textContent).toBe("Public");
    expect(root.querySelector("header a[data-school-website]")?.getAttribute("href")).toBe("https://ku.edu");
    expect(root.querySelector("[data-testid=school-stat-tiles]")?.textContent).not.toContain("Ranked entries");
    expect(root.querySelector("[data-testid=school-stat-tiles]")?.textContent).toContain("Best ·");
  });

  it("leaves out whatever a school has no data for, and the whole block when nothing is known", async () => {
    m.loadRankingDataset.mockImplementation(async (id: string) =>
      id === "hsld" ? ds(id, [entry(1, "Jane Kim", "Nowhere Academy")]) : ds(id, []),
    );
    const { SchoolProfilePage } = await load();
    view = await mount(<SchoolProfilePage slug="nowhere-academy" />);
    await flush();
    const root = view.container;
    expect(root.querySelector("header [data-school-info]")).toBeNull();
    expect(root.querySelector("header [data-school-type-mark]")).toBeNull();
    expect(root.querySelector("header a[data-school-website]")).toBeNull();
    expect(root.querySelector("header [data-school-header-row] p")?.textContent).toBe("Label hsld");
  });

  it("shows the location and type of a school that has no website on record", async () => {
    m.loadRankingDataset.mockImplementation(async (id: string) =>
      id === "hspf" ? ds(id, [entry(1, "Kim & Lee", "Bellaire")]) : ds(id, []),
    );
    const { SchoolProfilePage } = await load();
    view = await mount(<SchoolProfilePage slug="bellaire" />);
    await flush();
    const root = view.container;
    expect(root.querySelector("header [data-school-type-mark]")?.getAttribute("aria-label")).toBe("Public school");
    expect(root.querySelector("header a[data-school-website]")).toBeNull();
  });

  it("puts a team's rating badge at the bottom of its label in the school's entry table, only when it has a tier", async () => {
    m.loadRankingDataset.mockImplementation(async (id: string) =>
      id === "hspf"
        ? ds(id, [
            entry(1, "Kim & Lee", "Harker", { adjustedRating: 95 }),
            entry(2, "Ng & Oh", "Harker", { adjustedRating: 85 }),
            entry(3, "Ro & Su", "Harker", { adjustedRating: 40 }),
          ])
        : ds(id, []),
    );
    const { SchoolProfilePage } = await load();
    view = await mount(<SchoolProfilePage slug="harker" />);
    await flush();
    const labels = [...view.container.querySelectorAll("table:not([data-event-ranks]) tbody [data-team-label]")]
    expect(labels).toHaveLength(3);
    const tiers = labels.map((label) => label.querySelector("[data-rating-tier]")?.getAttribute("data-rating-tier") ?? null);
    expect(tiers).toEqual(["gold", "silver", null]);
    // The badge is the label's last child, below the school and last names, and the rating column no longer repeats it.
    expect(labels[0].lastElementChild?.getAttribute("data-rating-tier")).toBe("gold");
    expect(view.container.querySelectorAll("table:not([data-event-ranks]) tbody td [data-rating-tier]")).toHaveLength(2);
  });

  it("reports a link that matches no school", async () => {
    const { SchoolProfilePage } = await load();
    view = await mount(<SchoolProfilePage slug="nowhere" />);
    await flush();
    expect(view.container.textContent).toContain("No ranked school matches this link.");
  });
});

describe("TeamProfilePage caselist section", () => {
  const PAGE = {
    configured: true,
    found: true,
    caselist: { name: "hspf25", displayName: "HS PF 2025-26", event: "pf", level: "hs", year: 2025 },
    school: { name: "Harker", displayName: "Harker" },
    team: { name: "KiLe", displayName: "Harker KiLe", debaters: ["Kim", "Lee"] },
    pageUrl: "https://opencaselist.com/hspf25/Harker/KiLe",
    rounds: [
      {
        id: 1, side: "A", sideLabel: "Pro", tournament: "Blake", round: "2", roundLabel: "R2",
        opponent: "Okemos SW", judge: "Judge J", report: "AC: Space colonization", video: null,
        file: { path: "hspf25/Harker/KiLe/a.docx", name: "a.docx", url: "/api/caselist-team/file?path=hspf25%2FHarker%2FKiLe%2Fa.docx" },
      },
      {
        id: 2, side: "N", sideLabel: "Con", tournament: "Glenbrooks", round: "13", roundLabel: "Quarters",
        opponent: null, judge: null, report: null, video: null, file: null,
      },
    ],
    cites: [
      {
        id: 9, roundId: 1, title: "AC - Space", cites: "## Contention 1\n**Smith 21** see https://example.com/x",
        side: "A", sideLabel: "Pro", tournament: "Blake", roundLabel: "R2", opponent: "Okemos SW", judge: "Judge J", createdAt: null,
      },
    ],
  };

  async function renderTeam() {
    caselistTeamMock.mockResolvedValue({ ok: true, json: async () => PAGE });
    const { TeamProfilePage } = await load();
    const { teamHref } = await import("../src/leaderboard/profile/rankingProfileHelpers");
    view = await mount(<TeamProfilePage slug={teamHref({ school: "Harker", name: "Kim & Lee" }).split("/").pop()!} />);
    await flush();
    return view.container;
  }

  it("replaces the archive files with the team's rounds, files and cited arguments", async () => {
    const root = await renderTeam();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(root.textContent).toContain("HS PF 2025-26 · Harker KiLe");
    expect(root.textContent).toContain("Rounds & files (2)");
    expect(root.textContent).toContain("Cited arguments (1)");
    expect(root.textContent).toContain("Quarters");
    // No link out to openCaselist.
    expect(root.querySelector('a[href^="https://opencaselist.com/"]')).toBeNull();
    const download = root.querySelector('a[download="a.docx"]');
    expect(download?.getAttribute("href")).toBe("/api/caselist-team/file?path=hspf25%2FHarker%2FKiLe%2Fa.docx");
    const editor = [...root.querySelectorAll("a")].find((a) => a.textContent === ".docx")!;
    const editorUrl = new URL(editor.getAttribute("href")!, "http://localhost");
    expect(editorUrl.pathname).toBe("/import/docx");
    expect(editorUrl.searchParams.get("name")).toBe("a.docx");
    expect(editorUrl.searchParams.get("url")).toBe(
      `${window.location.origin}/api/caselist-team/file?path=hspf25%2FHarker%2FKiLe%2Fa.docx`,
    );
    expect(editor.hasAttribute("download")).toBe(false);
  });

  it("filters rounds by side", async () => {
    const root = await renderTeam();
    const con = [...root.querySelectorAll("button")].find((b) => b.textContent === "Con")!;
    await click(con);
    expect(root.textContent).toContain("Glenbrooks");
    expect(root.textContent).not.toContain("Blake");
  });

  it("shows a synced team's seasons and links Read to the editor import route", async () => {
    const storedFile = {
      ...PAGE.rounds[0].file!,
      stored: true,
      textUrl: "/api/caselist-team/text?path=a",
    };
    const stored = {
      ...PAGE,
      stored: true,
      syncedAt: 1_700_000_000,
      rounds: [{ ...PAGE.rounds[0], file: storedFile }],
      seasons: [
        { ...PAGE, syncedAt: 1_700_000_000, rounds: [{ ...PAGE.rounds[0], file: storedFile }] },
        { ...PAGE, caselist: { ...PAGE.caselist, name: "hspf24", displayName: "HS PF 2024-25", year: 2024 }, syncedAt: 1_700_000_000, rounds: [], cites: [] },
      ],
    };
    caselistTeamMock.mockResolvedValue({ ok: true, json: async () => stored });
    const { TeamProfilePage } = await load();
    const { teamHref } = await import("../src/leaderboard/profile/rankingProfileHelpers");
    view = await mount(<TeamProfilePage slug={teamHref({ school: "Harker", name: "Kim & Lee" }).split("/").pop()!} />);
    await flush();
    const root = view.container;
    const season = root.querySelector<HTMLSelectElement>('select[aria-label="Season"]');
    expect([...(season?.options ?? [])].map((option) => option.textContent)).toEqual([
      "HS PF 2025-26 · Harker KiLe",
      "HS PF 2024-25 · Harker KiLe",
    ]);
    const read = [...root.querySelectorAll("a")].find((a) => a.textContent?.trim() === "Read")!;
    const href = new URL(read.getAttribute("href")!, "http://localhost");
    expect(href.pathname).toBe("/import/docx");
    expect(href.searchParams.get("name")).toBe("a.docx");
    expect(href.searchParams.get("url")).toBe(
      `${window.location.origin}/api/caselist-team/file?path=hspf25%2FHarker%2FKiLe%2Fa.docx`,
    );
  });

  it("offers admins a Sync button", async () => {
    adminMock.mockImplementation(async (url: string) =>
      String(url).startsWith("/api/admin/me")
        ? { ok: true, json: async () => ({ isAdmin: true }) }
        : { ok: true, json: async () => ({ configured: false, pages: [] }) },
    );
    const root = await renderTeam();
    expect(root.querySelector('[data-testid="caselist-sync"]')?.textContent).toContain("OPENCASELIST_API_KEY");
  });

  it("hides the sync button from guests", async () => {
    const root = await renderTeam();
    expect(root.querySelector('[data-testid="caselist-sync"]')).toBeNull();
  });
});

describe("ProfileCaselistDocuments", () => {
  async function render(props: { school?: string; team?: string }) {
    const { ProfileCaselistDocuments } = await import(
      "../src/leaderboard/profile/ProfileCaselistDocuments"
    );
    view = await mount(<ProfileCaselistDocuments {...props} />);
    await flush();
    return view.container;
  }

  it("renders nothing without a school or team", async () => {
    const root = await render({});
    expect(root.innerHTML).toBe("");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("expands a file to show its details, downloads and copies it", async () => {
    const writeText = vi.fn();
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    const createObjectURL = vi.fn(() => "blob:doc");
    const revokeObjectURL = vi.fn();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    const root = await render({ team: "Kim & Lee" });
    expect(root.textContent).toContain("Files from Kim & Lee");
    expect(root.textContent).toContain("Aff - Oceans.docx");
    expect(root.textContent).not.toContain("Card text");

    const header = [...root.querySelectorAll("div")].find(
      (d) => d.className.includes("cursor-pointer") && d.textContent?.includes("Aff - Oceans.docx"),
    )!;
    await click(header);
    expect(root.textContent).toContain("Card text");
    expect(root.textContent).toContain("Cards: 12");
    expect(root.textContent).toContain("Archive: 2026-01-01");

    const buttons = [...root.querySelectorAll("button")];
    await click(buttons.find((b) => b.textContent?.includes("Download HTML"))!);
    expect(createObjectURL).toHaveBeenCalled();
    expect(anchorClick).toHaveBeenCalled();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:doc");

    await click(buttons.find((b) => b.textContent?.includes("Copy HTML"))!);
    expect(writeText).toHaveBeenCalledWith("<p>Card text</p>");

    await click(header);
    expect(root.textContent).not.toContain("Card text");

    const second = [...root.querySelectorAll("div")].find(
      (d) => d.className.includes("cursor-pointer") && d.textContent?.includes("Neg.docx"),
    )!;
    await click(second);
    expect(root.textContent).toContain("Side: —");
  });

  it("shows an error for a failed response and the empty state for none", async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({}) });
    const root = await render({ school: "Harker" });
    expect(root.textContent).toContain("Error: Failed to fetch: 503");
    await view!.unmount();

    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ documents: [], total: 1 }) });
    const empty = await render({ school: "Solo" });
    expect(empty.textContent).toContain("No caselist documents found.");
    expect(empty.textContent).toContain("1 document found");
  });

  it("ignores an aborted request", async () => {
    fetchMock.mockRejectedValueOnce(Object.assign(new Error("aborted"), { name: "AbortError" }));
    const root = await render({ school: "Harker" });
    expect(root.textContent).not.toContain("Error:");
  });
});

describe("SchoolProfilePage weekly ratings", () => {
  it("puts a weekly rating sparkline in the rows of teams with saved weeks only", async () => {
    eloMock.mockImplementation(async (url: string) => ({
      ok: true,
      json: async () => ({
        teams: url.includes("dataset=hspf") ? { "harker-kim-lee": [{ month: "2026-W51", rating: 9.5, rank: 1 }] } : {},
      }),
    }));
    const { SchoolProfilePage } = await load();
    view = await mount(<SchoolProfilePage slug="harker" />);
    await flush();
    const urls = eloMock.mock.calls.map((call) => String(call[0])).sort();
    expect(urls).toEqual([
      "/api/rankings/elo-history?dataset=hsld&teams=harker-jane-kim",
      "/api/rankings/elo-history?dataset=hspf&teams=harker-kim-lee%2Charker-ng-oh",
    ]);
    const sparkRows = [...view.container.querySelectorAll("table:not([data-event-ranks]) tbody tr")].filter((row) =>
      row.querySelector('[data-testid="elo-sparkline"]'),
    );
    expect(sparkRows).toHaveLength(1);
    expect(sparkRows[0]!.textContent).toContain("Kim");
  });
});
