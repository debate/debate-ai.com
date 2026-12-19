/**
 * @fileoverview Admin Aff/Neg/Elim sync: configure + one list/scrape/aggregate
 * batch against an in-memory DB with a stubbed Tabroom/Extinction fetch.
 */
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { describe, expect, it, vi } from "vite-plus/test";

vi.mock("@/lib/judge-paradigms/tabroom", () => ({
  siteTabroomCredentials: vi.fn(async () => ({ token: "test-token" })),
  tabroomFetch: vi.fn(() => fetch),
}));

vi.mock("@/lib/rankings/npdl-rankings-store", () => ({
  readSavedNpdlSeason: vi.fn(async () => null),
}));

import {
  configureSideWinRateSync,
  getSideWinRateSyncStatus,
  resetSideWinRateTablesForTests,
  runSideWinRateSyncBatch,
} from "../season-side-win-rates-sync";

type Db = Parameters<typeof getSideWinRateSyncStatus>[0];

function freshDb(): Db {
  resetSideWinRateTablesForTests();
  return drizzle(createClient({ url: ":memory:" })) as unknown as Db;
}

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
}

function html(body: string, status = 200) {
  return new Response(body, { status, headers: { "content-type": "text/html" } });
}

describe("season-side-win-rates-sync", () => {
  it("configures five formats × ten seasons by default and lists then scrapes one unit", async () => {
    const db = freshDb();
    const status = await configureSideWinRateSync(db, {
      formats: ["college"],
      seasons: [2024],
      teamLimit: 2,
      useTabroom: true,
      useExtinction: true,
      maxTournaments: 1,
    });
    expect(status.unitsTotal).toBe(1);
    expect(status.params.teamLimit).toBe(2);
    expect(status.credentialsConfigured).toBe(true);

    // NDT 2024 is id 30785 in SIDE_BIAS_CHAMPIONSHIPS; calendar can be empty.
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("extinction.gg") && url.includes("/teams/")) {
        return json({
          attribution: "test",
          teams: [
            {
              FullName1: "Gallagher",
              FullName2: "Song",
              OverallELO: "2000",
              SchoolTeamCode: "Emory GS: Gallagher & Song",
            },
            {
              FullName1: "Ada",
              FullName2: "Bee",
              OverallELO: "1900",
              SchoolTeamCode: "Michigan AB: Ada & Bee",
            },
          ],
        });
      }
      if (url.includes("circuit/calendar")) {
        return html(`<h4>2023-2024 Calendar</h4><table><tbody></tbody></table>`);
      }
      if (url.endsWith("/rest/tourns/30785/invite")) {
        return json({
          id: 30785,
          Events: [{ id: 7, abbr: "CX", name: "Open Policy", type: "debate" }],
        });
      }
      if (url.endsWith("/rest/tourns/30785/rounds")) {
        return json([{ id: 101, type: "prelim", name: 1, label: "Round 1", Event: { id: 7, abbr: "CX" } }]);
      }
      if (url.includes("/pages/invite/30785/CX/1/results")) {
        return json({
          Sections: {
            s1: {
              Entries: {
                e1: {
                  code: "Emory GS",
                  side: 1,
                  Ballots: { j1: { winloss: "W" } },
                },
                e2: {
                  code: "Michigan AB",
                  side: 2,
                  Ballots: { j1: { winloss: "L" } },
                },
              },
            },
          },
        });
      }
      return json({ detail: "unexpected " + url }, 500);
    }) as unknown as typeof fetch;

    const listed = await runSideWinRateSyncBatch(db, { fetchImpl, requestDelayMs: 0 });
    expect(listed.action).toBe("listed");
    expect(listed.tournamentsListed).toBe(1);

    const scraped = await runSideWinRateSyncBatch(db, { fetchImpl, requestDelayMs: 0 });
    expect(scraped.action).toBe("scraped");
    expect(scraped.tournId).toBe("30785");

    const done = await runSideWinRateSyncBatch(db, { fetchImpl, requestDelayMs: 0 });
    expect(done.action).toBe("unit_done");
    expect(done.teamsWithRates).toBeGreaterThan(0);
    expect(done.done).toBe(true);

    const after = await getSideWinRateSyncStatus(db);
    expect(after.unitsDone).toBe(1);
    expect(after.recentResults[0]?.teamsWithRates).toBeGreaterThan(0);
  });

  it("skips Extinction formats when that source toggle is off", async () => {
    const db = freshDb();
    await configureSideWinRateSync(db, {
      formats: ["pf"],
      seasons: [2024],
      teamLimit: 10,
      useTabroom: true,
      useExtinction: false,
    });
    const batch = await runSideWinRateSyncBatch(db, {
      fetchImpl: vi.fn() as unknown as typeof fetch,
      requestDelayMs: 0,
    });
    expect(batch.action).toBe("skipped");
    expect(batch.message).toMatch(/Extinction/);
  });

  it("fails clearly when Tabroom is required but credentials are missing", async () => {
    const { siteTabroomCredentials } = await import("@/lib/judge-paradigms/tabroom");
    vi.mocked(siteTabroomCredentials).mockImplementation(async () => null);

    const db = freshDb();
    await configureSideWinRateSync(db, {
      formats: ["college"],
      seasons: [2024],
      teamLimit: 10,
      useTabroom: true,
      useExtinction: true,
    });
    const batch = await runSideWinRateSyncBatch(db, { requestDelayMs: 0 });
    expect(batch.action).toBe("error");
    expect(batch.error).toMatch(/TABROOM_API_KEY|Service logins/);

    vi.mocked(siteTabroomCredentials).mockImplementation(async () => ({ token: "test-token" }));
  });
});
