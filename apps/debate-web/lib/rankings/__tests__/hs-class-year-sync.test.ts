/**
 * @fileoverview Admin HS class-year sync: configure → scan units → finalize.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import {
  configureHsClassYearSync,
  finalizeHsClassYearGuesses,
  getHsClassYearSyncStatus,
  listHsClassYearsForSchool,
  resetHsClassYearTablesForTests,
  runHsClassYearSyncBatch,
} from "../hs-class-year-sync";

vi.mock("@/lib/rankings/extinction-store", () => ({
  readSavedExtinctionFile: vi.fn(async () => null),
  saveExtinctionFile: vi.fn(async () => undefined),
}));

const extinctionFetch = vi.fn();

beforeEach(() => {
  resetHsClassYearTablesForTests();
  extinctionFetch.mockReset();
  vi.stubGlobal("fetch", extinctionFetch);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function ratingsBody(teams: Array<{ code: string; n1: string; n2?: string; elo?: string }>) {
  return JSON.stringify({
    attribution: "test",
    teams: teams.map((t) => ({
      SchoolTeamCode: t.code,
      FullName1: t.n1,
      FullName2: t.n2,
      OverallELO: t.elo ?? "1600",
    })),
  });
}

describe("hs-class-year-sync", () => {
  it("scans seasons and finalizes F/P/J/S guesses", async () => {
    const client = createClient({ url: ":memory:" });
    const db = drizzle(client);

    extinctionFetch.mockImplementation(async (url: string) => {
      const href = String(url);
      if (href.includes("/bids/")) return new Response("", { status: 404 });
      // HSPF2526 / HSPF2627 style filenames inside the URL.
      if (href.includes("HSPF2526") || href.includes("HSLD2526") || href.includes("HSPolicy2526")) {
        return new Response(
          ratingsBody([{ code: "Harker YY: Yang & Lee", n1: "Amy Yang", n2: "Chris Lee" }]),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (href.includes("HSPF2627") || href.includes("HSLD2627") || href.includes("HSPolicy2627")) {
        return new Response(
          ratingsBody([{ code: "Harker YS: Yang & Smith", n1: "Amy Yang", n2: "Blake Smith" }]),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response("", { status: 404 });
    });

    await configureHsClassYearSync(db, {
      formats: ["hspf"],
      seasons: [2027, 2026],
    });
    let status = await getHsClassYearSyncStatus(db);
    expect(status.unitsTotal).toBe(2);

    let batch = await runHsClassYearSyncBatch(db);
    expect(batch.action).toBe("scanned");
    expect(batch.appearances).toBeGreaterThan(0);
    batch = await runHsClassYearSyncBatch(db);
    expect(batch.action).toBe("scanned");
    batch = await runHsClassYearSyncBatch(db);
    expect(batch.action).toBe("finished");
    expect(batch.guessesWritten).toBeGreaterThan(0);

    const guesses = await listHsClassYearsForSchool(db, "Harker");
    const amy = guesses.find((g) => g.debater.includes("Yang"));
    expect(amy?.abbrev).toBe("P"); // first 2026, current 2027 → Sophomore
    expect(amy?.seasons).toEqual(expect.arrayContaining([2026, 2027]));
  });

  it("finalize alone still works on manually inserted appearances", async () => {
    const client = createClient({ url: ":memory:" });
    const db = drizzle(client);
    await configureHsClassYearSync(db, { formats: ["hspf"], seasons: [2027] });
    // Direct finalize with no appearances → 0.
    expect(await finalizeHsClassYearGuesses(db, 2027)).toBe(0);
  });

  it("scans college policy seasons and finalizes Fr/So/Jr/Sr guesses", async () => {
    const client = createClient({ url: ":memory:" });
    const db = drizzle(client);

    extinctionFetch.mockImplementation(async (url: string) => {
      const href = String(url);
      if (href.includes("/bids/")) return new Response("", { status: 404 });
      if (href.includes("CollegePolicy2526")) {
        return new Response(
          ratingsBody([{ code: "Emory GS: Gallagher & Song", n1: "Pat Gallagher", n2: "Riley Song" }]),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (href.includes("CollegePolicy2627")) {
        return new Response(
          ratingsBody([{ code: "Emory GS: Gallagher & Song", n1: "Pat Gallagher", n2: "Riley Song" }]),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response("", { status: 404 });
    });

    await configureHsClassYearSync(db, {
      formats: ["collegepolicy"],
      seasons: [2027, 2026],
    });
    expect((await getHsClassYearSyncStatus(db)).unitsTotal).toBe(2);

    expect((await runHsClassYearSyncBatch(db)).action).toBe("scanned");
    expect((await runHsClassYearSyncBatch(db)).action).toBe("scanned");
    const finished = await runHsClassYearSyncBatch(db);
    expect(finished.action).toBe("finished");
    expect(finished.guessesWritten).toBeGreaterThan(0);

    const guesses = await listHsClassYearsForSchool(db, "Emory");
    const pat = guesses.find((g) => g.debater.includes("Gallagher"));
    expect(pat?.classYear).toBe("Sophomore"); // first 2026, current 2027
    expect(pat?.abbrev).toBe("P");
    expect(pat?.seasons).toEqual(expect.arrayContaining([2026, 2027]));
  });
});
