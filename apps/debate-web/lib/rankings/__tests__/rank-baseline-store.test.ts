/**
 * The monthly rank baselines in D1, against a real in-memory SQLite database.
 */
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { describe, expect, it, vi } from "vite-plus/test";
import * as schema from "../../database/schema";
import { readRankBaseline, runRankBaselineCapture, saveRankBaseline } from "../rank-baseline-store";

const db = drizzle(createClient({ url: ":memory:" }), { schema }) as unknown as Parameters<typeof readRankBaseline>[0];
const at = (y: number, m: number, d: number, h = 0) => Date.UTC(y, m - 1, d, h) / 1000;
const rowsAt = (rank: number) => [{ rank, school: "Harker", name: "Lee & Kim" }];
const sql = async () => (await import("drizzle-orm")).sql;

describe("rank baselines", () => {
  it("saves each list once a month and serves last month's save", async () => {
    const teams = vi.fn(async () => rowsAt(1));
    const nov = at(2026, 11, 1, 6);
    expect(await runRankBaselineCapture(db, { teams }, nov)).toContain("team:hspf");
    // The month's own save is never served: nothing earlier exists, so the column stays hidden.
    expect(await readRankBaseline(db, "team:hspf", nov + 60)).toBeNull();
    expect(await readRankBaseline(db, "team:hspf", at(2026, 11, 30, 23))).toBeNull();

    teams.mockClear();
    expect(await runRankBaselineCapture(db, { teams }, at(2026, 11, 20))).toEqual([]);
    expect(teams).not.toHaveBeenCalled();

    // In December, November's save is last month's.
    expect(await readRankBaseline(db, "team:hspf", at(2026, 12, 1, 1))).toMatchObject({ capturedAt: nov, rows: rowsAt(1) });
    await runRankBaselineCapture(db, { teams: async () => rowsAt(2) }, at(2026, 12, 1, 6));
    expect((await readRankBaseline(db, "team:hspf", at(2026, 12, 15)))?.capturedAt).toBe(nov);
    expect((await readRankBaseline(db, "team:hspf", at(2027, 1, 2)))?.capturedAt).toBe(at(2026, 12, 1, 6));
  });

  it("falls back to the most recent earlier save when last month has none", async () => {
    await saveRankBaseline(db, "school:NDT", [{ rank: 1, school: "Wake Forest" }], at(2026, 6, 1));
    await saveRankBaseline(db, "school:NDT", [{ rank: 2, school: "Wake Forest" }], at(2026, 8, 1));
    // In December, neither is November's: the newest earlier one (August) is used.
    expect((await readRankBaseline(db, "school:NDT", at(2026, 12, 10)))?.capturedAt).toBe(at(2026, 8, 1));
    // A save this month is skipped in favor of the earlier one.
    await saveRankBaseline(db, "school:NDT", [{ rank: 3, school: "Wake Forest" }], at(2026, 12, 1));
    expect((await readRankBaseline(db, "school:NDT", at(2026, 12, 10)))?.capturedAt).toBe(at(2026, 8, 1));
  });

  it("is null for a list that was never saved", async () => {
    expect(await readRankBaseline(db, "school:VLD", at(2026, 12, 10))).toBeNull();
  });

  it("keeps the last three saves", async () => {
    for (let i = 0; i < 5; i++) await saveRankBaseline(db, "school:VPF", [{ rank: i + 1, school: "X" }], at(2026, 1 + i, 1));
    const rows = (await (db as unknown as { all: (q: unknown) => Promise<unknown[]> }).all(
      (await sql())`SELECT captured_at FROM rank_baselines WHERE scope = 'school:VPF'`,
    )) as unknown[];
    expect(rows).toHaveLength(3);
  });
});
