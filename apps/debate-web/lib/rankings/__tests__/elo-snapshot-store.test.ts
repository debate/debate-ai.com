/**
 * The weekly Elo snapshots in D1, against a real in-memory SQLite database.
 */
import { createClient } from "@libsql/client";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { describe, expect, it, vi } from "vite-plus/test";
import type { RankingEntry } from "@debate-ai/rankings/src/types";
import * as schema from "../../database/schema";
import {
  ELO_SNAPSHOT_JOB,
  clearEloHistoryMonthsCache,
  ensureCurrentWeekDatasetSnapshot,
  readEloHistory,
  runWeeklyEloSnapshot,
} from "../elo-snapshot-store";

const db = drizzle(createClient({ url: ":memory:" }), { schema }) as unknown as Parameters<
  typeof runWeeklyEloSnapshot
>[0];
const at = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d, 6) / 1000;
const entries = (rating: number, rank: number) => [{ school: "Harker", name: "Lee & Kim", rank, adjustedRating: rating }] as RankingEntry[];
const all = (query: ReturnType<typeof sql>) => (db as unknown as { all: (q: unknown) => Promise<unknown[]> }).all(query);

describe("weekly Elo snapshots", () => {
  it("saves each ISO week once, on its first run, and never overwrites a past week", async () => {
    const source = vi.fn(async () => entries(9.5, 2));
    // 2026-12-14 and 2026-12-19 are both ISO week 2026-W51.
    const week = await runWeeklyEloSnapshot(db, source, at(2026, 12, 14));
    expect(week?.month).toBe("2026-W51");
    expect(week?.saved.map((s) => s.dataset)).toEqual(["hspf", "hsld", "hsld_sepoct", "hscx", "cpd"]);

    // Later runs that week only read.
    source.mockClear();
    expect(await runWeeklyEloSnapshot(db, async () => entries(1, 99), at(2026, 12, 19))).toBeNull();
    expect(source).not.toHaveBeenCalled();

    // The next week's first run saves that week; the previous week keeps its numbers.
    await runWeeklyEloSnapshot(db, async () => entries(10, 1), at(2026, 12, 21));
    clearEloHistoryMonthsCache();
    expect(await readEloHistory(db, "hspf", ["harker-lee-kim", "nobody"])).toEqual({
      "harker-lee-kim": [
        { month: "2026-W51", rating: 9.5, rank: 2 },
        { month: "2026-W52", rating: 10, rank: 1 },
      ],
    });

    // One scraper_log row per save.
    const log = (await all(sql`SELECT job, detail FROM scraper_log ORDER BY id`)) as { job: string; detail: string }[];
    expect(log).toHaveLength(2);
    expect(log[0]!.job).toBe(ELO_SNAPSHOT_JOB);
    expect(JSON.parse(log[0]!.detail).month).toBe("2026-W51");
  });

  it("retries a dataset that failed to load, still as that week's snapshot", async () => {
    const source = vi.fn(async (id: string) => {
      if (id === "cpd") throw new Error("upstream down");
      return entries(8, 5);
    });
    // 2027-01-01 through 2027-01-03 are still ISO week 2026-W53.
    const first = await runWeeklyEloSnapshot(db, source, at(2027, 1, 1));
    expect(first?.failed).toEqual(["cpd"]);
    const second = await runWeeklyEloSnapshot(db, async () => entries(8, 5), at(2027, 1, 2));
    expect(second?.saved.map((s) => s.dataset)).toEqual(["cpd"]);
    expect(await runWeeklyEloSnapshot(db, source, at(2027, 1, 3))).toBeNull();
  });

  it("still reads a legacy monthly row and orders it with later weeks", async () => {
    await runWeeklyEloSnapshot(db, async () => entries(8, 5), at(2027, 1, 4));
    await db.run(
      sql`INSERT OR IGNORE INTO elo_monthly_snapshots (month, dataset, captured_at, teams, body)
          VALUES (${"2026-11"}, ${"hspf"}, ${at(2026, 11, 1)}, ${1}, ${JSON.stringify({ "harker-lee-kim": [9, 4] })})`,
    );
    clearEloHistoryMonthsCache();
    const history = await readEloHistory(db, "hspf", ["harker-lee-kim"]);
    expect(history["harker-lee-kim"]?.[0]).toEqual({ month: "2026-11", rating: 9, rank: 4 });
    expect(history["harker-lee-kim"]?.map((point) => point.month)).toEqual([
      "2026-11",
      "2026-W51",
      "2026-W52",
      "2026-W53",
      "2027-W01",
    ]);
  });

  it("saves this week's rating and rank on the first history request when the cron has not run", async () => {
    const source = vi.fn(async () => entries(9.4, 3));
    // 2027-01-11 is ISO week 2027-W02, not saved by the earlier cases.
    await ensureCurrentWeekDatasetSnapshot(db, "hspf", source, at(2027, 1, 11));
    expect(source).toHaveBeenCalledTimes(1);
    source.mockClear();
    await ensureCurrentWeekDatasetSnapshot(db, "hspf", source, at(2027, 1, 13));
    expect(source).not.toHaveBeenCalled();
    clearEloHistoryMonthsCache();
    expect(await readEloHistory(db, "hspf", ["harker-lee-kim"])).toEqual({
      "harker-lee-kim": expect.arrayContaining([{ month: "2027-W02", rating: 9.4, rank: 3 }]),
    });
  });
});
