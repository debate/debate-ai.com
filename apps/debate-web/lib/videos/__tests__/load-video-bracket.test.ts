/**
 * @fileoverview `loadVideoBracket` uses a saved match and loads the college
 * elim bracket from the Shirley fixture.
 */
import { drizzle } from "drizzle-orm/libsql";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { COLLEGE_RESULTS_API } from "@debate-ai/videos-admin/src/lib/college-results";
import { TABROOM_API } from "@debate-ai/videos-admin/src/lib/hs-results";
import shirley from "../../../../../packages/videos/debate-videos-admin/test/fixtures/college-results-shirley-2026.json";
import ucla from "../../../../../packages/videos/debate-videos-admin/test/fixtures/tabroom-results-ucla-2026.json";
import * as schema from "@/lib/database/schema";
import { freshSchemaClient } from "@/lib/database/__tests__/schema-sql";
import { videos } from "@/lib/database/schema";

vi.mock("@/lib/judge-paradigms/tabroom", () => ({
  tabroomFetch: () => fetch,
}));

vi.mock("@/lib/rankings/rankings-catalog-store", () => ({
  readParliRoundsSeason: async () => null,
}));

let db: ReturnType<typeof drizzle<typeof schema>>;

beforeEach(async () => {
  const client = await freshSchemaClient();
  db = drizzle(client, { schema });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string | URL | Request) => {
      const path = String(url).slice(COLLEGE_RESULTS_API.length);
      if (path === "/tournaments/2014/elims") return new Response(JSON.stringify(shirley.elims), { status: 200 });
      if (path === "/tournaments?season=2026-2027&page=1") return new Response(JSON.stringify(shirley.season), { status: 200 });
      return new Response("{}", { status: 404 });
    }),
  );
});

describe("loadVideoBracket", () => {
  it("loads the saved college bracket", async () => {
    await db.insert(videos).values({
      videoId: "final",
      source: "round",
      title: "final",
      publishedAt: "2026-11-17",
      style: 4,
      tournament: "Shirley",
      seasonYear: 2027,
      bracketStatus: "matched",
      bracketSource: "college",
      bracketTournamentId: 2014,
    });
    const { loadVideoBracket } = await import("../load-video-bracket");
    const result = await loadVideoBracket(db, "final");
    expect(result.status).toBe("matched");
    expect(result.bracket?.rounds.at(-1)?.debates[0]).toMatchObject({ aff: "Michigan BS", neg: "Emory GY" });
  });

  it("loads a high school bracket from public Tabroom results when the API returns 401", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string | URL | Request) => {
        const href = String(url);
        if (href.startsWith(`${TABROOM_API}/rest/tourns?`)) return new Response(JSON.stringify(ucla.season), { status: 200 });
        if (href === `${TABROOM_API}/rest/tourns/35001/invite`) {
          return new Response(JSON.stringify({ id: 35001, name: "UCLA Invitational", Events: [{ id: 384229, abbr: "OPLD", name: "Lincoln Douglas (Open)", type: "debate" }] }), { status: 200 });
        }
        if (href.startsWith(TABROOM_API)) return new Response("{}", { status: 401 });
        if (href.includes("/index/tourn/results/index.mhtml")) {
          return new Response("", { status: 302, headers: { location: "/user/login/login.mhtml?err=You must log in to access this area" } });
        }
        if (href.includes("/api/download_data.mhtml?tourn_id=35001")) {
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
      }),
    );
    await db.insert(videos).values({
      videoId: "ucla-ld",
      source: "round",
      title: "ucla-ld",
      publishedAt: "2026-01-20",
      style: 3,
      tournament: "UCLA",
      seasonYear: 2026,
    });
    const { loadVideoBracket } = await import("../load-video-bracket");
    const result = await loadVideoBracket(db, "ucla-ld");
    expect(result.status).toBe("matched");
    expect(result.message).not.toMatch(/log in|login/i);
    expect(result.bracket?.rounds[0]?.debates[0]).toMatchObject({ aff: "Westlake SS", neg: "Valley Christian YN", winnerSide: "neg" });
  });
});
