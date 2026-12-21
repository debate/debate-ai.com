/**
 * @fileoverview Tournament matching and bracket loading for round videos,
 * with College Debate Results and Tabroom served from the package fixtures.
 */
import { describe, expect, it, vi } from "vite-plus/test";
import { COLLEGE_RESULTS_API } from "../src/lib/college-results";
import { TABROOM_API } from "../src/lib/hs-results";
import {
  bracketSourceForStyle,
  loadCollegeBracket,
  loadTabroomBracket,
  matchVideoTournament,
} from "../src/lib/tournament-brackets";
import shirley from "./fixtures/college-results-shirley-2026.json";
import ucla from "./fixtures/tabroom-results-ucla-2026.json";

function collegeFetch() {
  const routes: Record<string, unknown> = {
    "/tournaments?season=2026-2027&page=1": shirley.season,
    "/tournaments/2014/elims": shirley.elims,
    "/tournaments/2014/rounds": shirley.rounds,
  };
  return vi.fn(async (url: string | URL | Request) => {
    const path = String(url).slice(COLLEGE_RESULTS_API.length);
    if (path in routes) return new Response(JSON.stringify(routes[path]), { status: 200 });
    return new Response("{}", { status: 404 });
  });
}

function tabroomFetch(auth = true) {
  return vi.fn(async (url: string | URL | Request) => {
    const href = String(url);
    const path = href.slice(TABROOM_API.length);
    if (path.startsWith("/rest/tourns?")) {
      return new Response(JSON.stringify(ucla.season), { status: 200 });
    }
    if (path === "/rest/tourns/35001/invite") {
      return new Response(JSON.stringify({ id: 35001, name: "UCLA Invitational", Events: [{ id: 384229, abbr: "OPLD", name: "Lincoln Douglas (Open)", type: "debate" }] }), { status: 200 });
    }
    if (!auth && (path === "/rest/tourns/35001/rounds" || path.includes("/results"))) {
      return new Response("{}", { status: 401 });
    }
    if (path === "/rest/tourns/35001/rounds") return new Response(JSON.stringify(ucla.rounds), { status: 200 });
    const results = path.match(/^\/pages\/invite\/35001\/OPLD\/(\d+)\/results$/);
    if (results) {
      const body = (ucla.results as Record<string, unknown>)[results[1]];
      return new Response(JSON.stringify(body ?? {}), { status: body ? 200 : 404 });
    }
    return new Response("{}", { status: 404 });
  });
}

describe("bracketSourceForStyle", () => {
  it("sends college to College Debate Results and high school formats to Tabroom", () => {
    expect(bracketSourceForStyle(4)).toBe("college");
    expect(bracketSourceForStyle(1)).toBe("tabroom");
    expect(bracketSourceForStyle(8)).toBe("tabroom");
    expect(bracketSourceForStyle(null)).toBeNull();
  });
});

describe("matchVideoTournament", () => {
  it("matches a college round by tournament name and season", async () => {
    const match = await matchVideoTournament(
      { style: 4, tournament: "Shirley", seasonYear: 2027, publishedAt: "2026-11-17" },
      collegeFetch(),
    );
    expect(match).toMatchObject({ status: "matched", source: "college", tournamentId: 2014 });
    expect(match.tournamentName).toMatch(/Shirley/);
  });

  it("matches Kentucky once the round-robin listing is set aside", async () => {
    const match = await matchVideoTournament(
      { style: 4, tournament: "Kentucky", seasonYear: 2027, publishedAt: "2026-09-28" },
      collegeFetch(),
    );
    expect(match).toMatchObject({ status: "matched", tournamentId: 2005 });
  });

  it("returns not found when no college tournament matches", async () => {
    const match = await matchVideoTournament(
      { style: 4, tournament: "Nowhere Open", seasonYear: 2027, publishedAt: "2026-11-17" },
      collegeFetch(),
    );
    expect(match.status).toBe("not_found");
  });

  it("matches a high school round on Tabroom's public tournament list", async () => {
    const match = await matchVideoTournament(
      { style: 3, tournament: "UCLA", seasonYear: 2026, publishedAt: "2026-01-20" },
      tabroomFetch(),
    );
    expect(match).toMatchObject({ status: "matched", source: "tabroom", tournamentId: 35001, tournamentName: "UCLA Invitational" });
  });

  it("does not match a lecture or a nameless round", async () => {
    expect((await matchVideoTournament({ style: null, tournament: "Shirley", seasonYear: 2027 }, collegeFetch())).status).toBe("not_found");
    expect((await matchVideoTournament({ style: 4, tournament: "  ", seasonYear: 2027 }, collegeFetch())).status).toBe("not_found");
  });
});

describe("load brackets", () => {
  it("groups College Debate Results elims from first elim to the final", async () => {
    const bracket = await loadCollegeBracket(2014, "Shirley / ADA Fall Championship", collegeFetch());
    expect(bracket.rounds.map((round) => round.label)).toEqual(["Semis", "Finals"]);
    expect(bracket.rounds.at(-1)?.debates[0]).toMatchObject({ aff: "Michigan BS", neg: "Emory GY", winnerSide: "neg" });
  });

  it("reads Tabroom elim results when the session is signed in", async () => {
    const bracket = await loadTabroomBracket(35001, "UCLA Invitational", 3, tabroomFetch(true));
    expect(bracket.rounds.map((round) => round.label)).toEqual(["Octafinals", "Quarterfinals", "Semifinals", "Finals"]);
    expect(bracket.rounds.at(-1)?.debates[0]).toMatchObject({ winnerSide: "neg" });
  });

  it("falls back to public Tabroom results when the signed-in API refuses the bracket", async () => {
    const api = tabroomFetch(false);
    const fetcher = vi.fn(async (url: string | URL | Request) => {
      const href = String(url);
      if (href.startsWith(TABROOM_API)) return api(href);
      if (href.includes("/index/tourn/results/index.mhtml")) {
        return new Response("", { status: 302, headers: { location: "/user/login/login.mhtml" } });
      }
      if (href.includes("/api/download_data.mhtml")) {
        return new Response(
          JSON.stringify({
            name: "UCLA Invitational",
            categories: [
              {
                events: [
                  {
                    abbr: "OPLD",
                    name: "Lincoln Douglas (Open)",
                    type: "debate",
                    rounds: [
                      {
                        type: "elim",
                        label: "Finals",
                        sections: [
                          {
                            ballots: [
                              { entry_code: "Westlake SS", side: 1, scores: [{ tag: "winloss", value: 0 }] },
                              { entry_code: "Valley Christian YN", side: 2, scores: [{ tag: "winloss", value: 1 }] },
                            ],
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response("{}", { status: 404 });
    });
    const bracket = await loadTabroomBracket(35001, "UCLA Invitational", 3, fetcher);
    expect(bracket.rounds[0]?.debates[0]).toMatchObject({ aff: "Westlake SS", neg: "Valley Christian YN", winnerSide: "neg" });
  });
});
