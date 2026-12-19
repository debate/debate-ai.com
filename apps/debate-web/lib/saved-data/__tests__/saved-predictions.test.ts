/**
 * @fileoverview Prediction Markets in the account downloads
 * (`saved-predictions.ts`): the caller's wallet and bets against in-memory
 * SQLite, owner scoping, outcome labels, the bet cap, the missing-table
 * fallback, Export all's `predictions` part and how Restore treats it.
 */
import { createClient } from "@libsql/client";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { describe, expect, it } from "vite-plus/test";
import * as schema from "../../database/schema";
import { applySchema } from "../../database/__tests__/schema-sql";
import { predictionBets, predictionMarkets, predictionWallets, user } from "../../database/schema";
import { exportAllOwnSavedData } from "../saved-data-items";
import { parseRestoreFile } from "../saved-data-restore";
import {
  PREDICTIONS_KEY,
  exportOwnPredictionRows,
  exportOwnPredictions,
  hasPredictionData,
  isMissingPredictionTable,
  outcomeLabelOf,
} from "../saved-predictions";

const NOW = new Date("2026-12-12T12:00:00.000Z");
const at = (minutesAgo: number) => new Date(NOW.getTime() - minutesAgo * 60_000);

async function freshDb() {
  const client = createClient({ url: ":memory:" });
  await applySchema(client);
  const db = drizzle(client, { schema });
  const row = (id: string) => ({ id, name: id, email: `${id}@example.com`, createdAt: new Date("2024-09-01"), updatedAt: new Date("2024-09-01") });
  await db.insert(user).values([row("a"), row("b")]);
  await db.insert(predictionMarkets).values([
    {
      id: "m1",
      kind: "debate",
      title: "Who wins Lincoln vs Douglas?",
      creatorId: "b",
      outcomes: JSON.stringify([{ id: "yes", label: "Lincoln" }, { id: "no", label: "Douglas" }]),
      shares: JSON.stringify([10, 4]),
      liquidity: 100,
      source: JSON.stringify({ type: "manual" }),
      closesAt: at(-60),
    },
    {
      id: "m2",
      kind: "tournament",
      title: "TOC champion",
      status: "resolved",
      currency: "usd",
      outcomes: "not json",
      shares: "[]",
      liquidity: 50,
      source: "{}",
      closesAt: at(600),
      resolvedOutcome: "o1",
      resolvedAt: at(30),
    },
  ]);
  return db;
}

const bet = (id: string, userId: string, marketId: string, minutesAgo: number, extra: Partial<typeof predictionBets.$inferInsert> = {}) => ({
  id,
  userId,
  marketId,
  outcomeId: "yes",
  stake: 50,
  shares: 61.5,
  createdAt: at(minutesAgo),
  ...extra,
});

describe("outcomeLabelOf", () => {
  it("finds the outcome's label, or null when it's missing or the list is malformed", () => {
    const outcomes = JSON.stringify([{ id: "yes", label: "Aff" }, { id: "no", label: "Neg" }]);
    expect(outcomeLabelOf(outcomes, "no")).toBe("Neg");
    expect(outcomeLabelOf(outcomes, "o3")).toBeNull();
    expect(outcomeLabelOf("not json", "yes")).toBeNull();
    expect(outcomeLabelOf(JSON.stringify({ id: "yes" }), "yes")).toBeNull();
  });
});

describe("exportOwnPredictionRows", () => {
  it("exports only the caller's wallet and bets, oldest first, with each market's public fields", async () => {
    const db = await freshDb();
    await db.insert(predictionWallets).values([
      { userId: "a", balance: 900, grantedAt: at(1000), updatedAt: at(10) },
      { userId: "b", balance: 4321 },
    ]);
    await db.insert(predictionBets).values([
      bet("b2", "a", "m2", 20, { outcomeId: "o1", stake: 200, shares: 300, payout: 0 }),
      bet("b1", "a", "m1", 40),
      bet("theirs", "b", "m1", 30, { outcomeId: "no" }),
    ]);

    const { predictions, truncated } = await exportOwnPredictionRows(db, "a", 100);
    expect(truncated).toBe(false);
    expect(predictions.wallet).toEqual({ balance: 900, grantedAt: at(1000).toISOString(), updatedAt: at(10).toISOString() });
    expect(predictions.bets.map((b) => b.id)).toEqual(["b1", "b2"]);
    expect(predictions.bets[0]).toEqual({
      id: "b1",
      marketId: "m1",
      market: { title: "Who wins Lincoln vs Douglas?", kind: "debate", status: "open", currency: "play", closesAt: at(-60).toISOString(), resolvedOutcome: null, resolvedAt: null },
      outcomeId: "yes",
      outcomeLabel: "Lincoln",
      stake: 50,
      shares: 61.5,
      payout: null,
      createdAt: at(40).toISOString(),
    });
    expect(predictions.bets[1]).toMatchObject({ outcomeLabel: null, payout: 0, market: { status: "resolved", currency: "usd", resolvedOutcome: "o1" } });
    const text = JSON.stringify(predictions);
    expect(text).not.toContain("theirs");
    expect(text).not.toContain("4321");
    expect(text).not.toContain("userId");
    expect(text).not.toContain("liquidity");
  });

  it("answers no wallet and no bets for someone who never opened the markets", async () => {
    const db = await freshDb();
    expect(await exportOwnPredictionRows(db, "a", 100)).toEqual({ predictions: { wallet: null, bets: [] }, truncated: false });
  });

  it("stops at the cap across pages and says more were left out", async () => {
    const db = await freshDb();
    await db.insert(predictionBets).values(Array.from({ length: 5 }, (_, i) => bet(`b${i}`, "a", "m1", 100 - i)));
    const capped = await exportOwnPredictionRows(db, "a", 3);
    expect(capped.truncated).toBe(true);
    expect(capped.predictions.bets.map((b) => b.id)).toEqual(["b0", "b1", "b2"]);
    const exact = await exportOwnPredictionRows(db, "a", 5);
    expect(exact.truncated).toBe(false);
    expect(exact.predictions.bets).toHaveLength(5);
  });

  it("orders bets placed in the same second by id and never repeats one across pages", async () => {
    const db = await freshDb();
    await db.insert(predictionBets).values(["c", "a", "b"].map((id) => bet(id, "a", "m1", 5)));
    const { predictions } = await exportOwnPredictionRows(db, "a", 10);
    expect(predictions.bets.map((b) => b.id)).toEqual(["a", "b", "c"]);
  });

  it("answers nothing saved when the prediction tables don't exist yet, and rethrows other errors", async () => {
    const db = await freshDb();
    await db.run(sql`DROP TABLE prediction_bets`);
    await db.run(sql`DROP TABLE prediction_wallets`);
    expect(await exportOwnPredictionRows(db, "a", 10)).toEqual({ predictions: { wallet: null, bets: [] }, truncated: false });
    expect(isMissingPredictionTable(new Error("x", { cause: new Error("SQLITE_ERROR: no such table: prediction_bets") }))).toBe(true);
    expect(isMissingPredictionTable(new Error("no such table: topic_notes"))).toBe(false);
    expect(isMissingPredictionTable("no such table: prediction_bets")).toBe(false);
  });
});

describe("exportOwnPredictions", () => {
  it("is one file with the predictions part, a cut-off flag and the cap", async () => {
    const db = await freshDb();
    await db.insert(predictionBets).values([bet("b1", "a", "m1", 2), bet("b2", "a", "m1", 1)]);
    const file = await exportOwnPredictions(db, "a", NOW, 1);
    expect(file.filename).toBe("debate-ai-predictions-2026-12-12.json");
    const body = JSON.parse(file.body);
    expect(body.exportedAt).toBe(NOW.toISOString());
    expect(body[PREDICTIONS_KEY].bets.map((b: { id: string }) => b.id)).toEqual(["b1"]);
    expect(body.truncated).toEqual([PREDICTIONS_KEY]);
    expect(body.limitPerKind).toBe(1);
  });
});

describe("Export all and Restore", () => {
  it("Download everything carries the caller's predictions and flags a cut-off list", async () => {
    const db = await freshDb();
    await db.insert(predictionWallets).values({ userId: "a", balance: 750 });
    await db.insert(predictionBets).values([bet("b1", "a", "m1", 2), bet("b2", "a", "m1", 1), bet("x", "b", "m1", 1)]);
    const archive = JSON.parse((await exportAllOwnSavedData(db, "a", NOW, 1)).body);
    expect(archive.predictions.wallet.balance).toBe(750);
    expect(archive.predictions.bets.map((b: { id: string }) => b.id)).toEqual(["b1"]);
    expect(archive.truncated).toContain(PREDICTIONS_KEY);

    const roomy = JSON.parse((await exportAllOwnSavedData(db, "a", NOW)).body);
    expect(roomy.predictions.bets).toHaveLength(2);
    expect(roomy.truncated).not.toContain(PREDICTIONS_KEY);
  });

  it("Restore says a predictions-only file stays in the file instead of nothing to restore", () => {
    const withBets = parseRestoreFile({ exportedAt: NOW.toISOString(), predictions: { wallet: null, bets: [{ id: "b1" }] } });
    expect(withBets).toEqual({ ok: false, error: "Prediction bets and points can't be restored; they stay in the file." });
    const walletOnly = parseRestoreFile({ exportedAt: NOW.toISOString(), predictions: { wallet: { balance: 1000 }, bets: [] } });
    expect(walletOnly.ok).toBe(false);
    const empty = parseRestoreFile({ exportedAt: NOW.toISOString(), predictions: { wallet: null, bets: [] } });
    expect(empty).toEqual({ ok: false, error: "This export file has nothing to restore." });
  });

  it("hasPredictionData only counts a wallet or at least one bet", () => {
    expect(hasPredictionData(undefined)).toBe(false);
    expect(hasPredictionData("x")).toBe(false);
    expect(hasPredictionData({ wallet: null, bets: [] })).toBe(false);
    expect(hasPredictionData({ wallet: { balance: 0 } })).toBe(true);
    expect(hasPredictionData({ bets: [{}] })).toBe(true);
  });
});
