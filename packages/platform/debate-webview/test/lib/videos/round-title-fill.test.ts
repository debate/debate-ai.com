/**
 * @fileoverview Round title fill: parse → school format → site → Tabroom → college.
 */
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { COLLEGE_RESULTS_API } from "@debate-ai/videos-admin/src/lib/college-results";
import { TABROOM_RESULTS_API } from "@debate-ai/videos-admin/src/lib/tabroom-results";
import shirley from "../../../../../videos/debate-videos-admin/test/fixtures/college-results-shirley-2026.json";
import {
  fillRoundTitle,
  scoreSiteCandidate,
  type SiteRoundCandidate,
} from "../../../src/lib/videos/round-title-fill";

const siteRound = (overrides: Partial<SiteRoundCandidate> = {}): SiteRoundCandidate => ({
  videoId: "abc12345678",
  title: "TOC 2025 Finals Harker AB vs Westminster CD",
  channel: "Debate Channel",
  style: 1,
  tournament: "TOC",
  roundLevel: "Finals",
  affTeam: "Harker AB",
  negTeam: "Westminster CD",
  affWin: false,
  judgeDecision: "2-1",
  seasonYear: 2025,
  publishedAt: "2025-04-26",
  ...overrides,
});

const ballots = (votes: Record<string, string>) =>
  Object.fromEntries(Object.entries(votes).map(([judge, winloss]) => [judge, { winloss }]));

const TABROOM: Record<string, unknown> = {
  "/rest/tourns/34644/rounds": [
    { id: 1012, type: "final", name: 12, label: "Finals", Event: { id: 1, abbr: "CX", name: "Policy Debate", type: "debate" } },
  ],
  "/pages/invite/34644/CX/12/results": {
    id: 1012,
    name: 12,
    label: "Finals",
    Event: { Settings: { affLabel: "Aff", negLabel: "Neg" }, abbr: "CX", name: "Policy Debate", type: "debate" },
    Sections: {
      "77": {
        id: 77,
        Judges: { "1": { first: "Ann", last: "Lee" }, "2": { first: "Bo", last: "Kim" }, "3": { first: "Cy", last: "Diaz" } },
        Entries: {
          "1": {
            code: "Harker AB",
            name: "Able & Baker",
            side: 1,
            schoolName: "The Harker School",
            Ballots: ballots({ "1": "W", "2": "L", "3": "L" }),
          },
          "2": {
            code: "Westminster CD",
            name: "Cole & Dunn",
            side: 2,
            schoolName: "The Westminster Schools",
            Ballots: ballots({ "1": "L", "2": "W", "3": "W" }),
          },
        },
      },
    },
  },
};

const COLLEGE: Record<string, unknown> = {
  "/tournaments?season=2026-2027&page=1": shirley.season,
  "/tournaments/2014/rounds": shirley.rounds,
  "/tournaments/2014/rounds/Finals": shirley.finals,
  "/tournaments/2014/elims": shirley.elims,
};

const resultsFetch = vi.fn(async (url: string | URL | Request) => {
  const href = String(url);
  if (href.startsWith(COLLEGE_RESULTS_API)) {
    const path = href.slice(COLLEGE_RESULTS_API.length);
    if (path in COLLEGE) return new Response(JSON.stringify(COLLEGE[path]), { status: 200 });
    return new Response("{}", { status: 404 });
  }
  if (href.startsWith(TABROOM_RESULTS_API)) {
    const path = href.slice(TABROOM_RESULTS_API.length);
    if (path.startsWith("/rest/tourns?")) {
      const offset = Number(new URLSearchParams(path.split("?")[1]).get("offset"));
      const list =
        offset > 0 ? [] : [{ id: 34644, name: "53rd Annual Tournament of Champions", start: "2025-04-25T12:00:00.000Z" }];
      return new Response(JSON.stringify(list), { status: 200 });
    }
    if (path in TABROOM) return new Response(JSON.stringify(TABROOM[path]), { status: 200 });
    return new Response("{}", { status: 404 });
  }
  return new Response("{}", { status: 404 });
});

beforeEach(() => {
  resultsFetch.mockClear();
});

describe("scoreSiteCandidate", () => {
  it("scores a pairing + tournament hit highly", () => {
    expect(
      scoreSiteCandidate(
        { tournament: "TOC", affTeam: "Harker AB", negTeam: "Westminster CD", style: 1 },
        siteRound(),
      ),
    ).toBeGreaterThanOrEqual(15);
  });
});

describe("fillRoundTitle", () => {
  it("parses a full title without calling lookups", async () => {
    const searchSite = vi.fn(async () => []);
    const result = await fillRoundTitle(
      {
        title: "2025 TOC Policy Finals: Harker AB vs Westminster CD",
        description: "",
      },
      { searchSite, tabroomFetch: resultsFetch, fetch: resultsFetch },
    );
    expect(result.fields.tournament).toBeTruthy();
    expect(result.fields.affTeam).toMatch(/Harker/i);
    expect(result.fields.negTeam).toMatch(/Westminster/i);
    expect(result.sourcesUsed).toContain("parse");
  });

  it("fills from the site library before Tabroom or college", async () => {
    const searchSite = vi.fn(async () => [siteRound()]);
    const result = await fillRoundTitle(
      {
        title: "TOC Harker vs Westminster",
        tournament: "TOC",
        affTeam: "Harker AB",
        negTeam: "Westminster CD",
        style: 1,
        description: "",
      },
      { searchSite, tabroomFetch: resultsFetch, fetch: resultsFetch },
    );
    expect(result.site?.videoId).toBe("abc12345678");
    expect(result.fields.roundLevel).toBe("Finals");
    expect(result.fields.affWin).toBe(false);
    expect(result.sourcesUsed).toContain("site");
    expect(resultsFetch).not.toHaveBeenCalled();
  });

  it("falls through to Tabroom when the site has nothing", async () => {
    const searchSite = vi.fn(async () => []);
    const result = await fillRoundTitle(
      {
        tournament: "TOC",
        roundLevel: "Finals",
        affTeam: "Harker AB",
        negTeam: "Westminster CD",
        style: 1,
        seasonYear: 2025,
        publishedAt: "2025-04-26",
        description: "",
      },
      { searchSite, tabroomFetch: resultsFetch, fetch: resultsFetch },
    );
    expect(result.tabroom?.match?.affTeam).toMatch(/Harker/i);
    expect(result.sourcesUsed).toContain("tabroom");
    expect(result.fields.affWin).toBe(false);
  });

  it("falls through to college results for college policy", async () => {
    const searchSite = vi.fn(async () => []);
    const result = await fillRoundTitle(
      {
        tournament: "Shirley",
        roundLevel: "Finals",
        affTeam: "Michigan BS",
        negTeam: "Emory GY",
        style: 4,
        seasonYear: 2027,
        publishedAt: "2026-11-17",
        description: "",
      },
      { searchSite, tabroomFetch: resultsFetch, fetch: resultsFetch },
    );
    expect(result.college?.match).toBeTruthy();
    expect(result.sourcesUsed).toContain("college");
    expect(result.formatInference.style === 4 || result.fields.style === 4).toBe(true);
  });

  it("infers college style from NDT school names when style is omitted", async () => {
    const result = await fillRoundTitle(
      {
        affTeam: "Michigan BS",
        negTeam: "Northwestern KS",
        description: "",
      },
      { searchSite: async () => [] },
    );
    expect(result.formatInference.confidence).toBe("unique");
    expect(result.fields.style).toBe(4);
    expect(result.sourcesUsed).toContain("school-format");
  });

  it("does not overwrite explicit fields with site data", async () => {
    const result = await fillRoundTitle(
      {
        tournament: "My Tournament",
        affTeam: "Harker AB",
        negTeam: "Westminster CD",
        style: 1,
        description: "",
      },
      {
        searchSite: async () => [siteRound({ tournament: "TOC", roundLevel: "Finals" })],
      },
    );
    expect(result.fields.tournament).toBe("My Tournament");
    expect(result.fields.roundLevel).toBe("Finals");
  });
});
