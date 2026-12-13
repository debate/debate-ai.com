/**
 * @fileoverview The file market in the account downloads
 * (`saved-file-market.ts`): the caller's wallet, ledger, listings and
 * purchases against in-memory SQLite, owner scoping, what of a sale is
 * written (never buyers, ids, refs or file contents), the cap, the
 * missing-table fallback, Export all's `fileMarket` part and how Restore
 * treats it.
 */
import { createClient } from "@libsql/client";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { describe, expect, it } from "vitest";
import * as schema from "../../database/schema";
import { applySchema } from "../../database/__tests__/schema-sql";
import { fileListings, filePurchases, user, wallets, walletTransactions } from "../../database/schema";
import { exportAllOwnSavedData } from "../saved-data-items";
import { parseRestoreFile } from "../saved-data-restore";
import { exportOwnFileMarket, exportOwnFileMarketRows, FILE_MARKET_KEY, hasFileMarketData, isMissingFileMarketTable } from "../saved-file-market";

const NOW = new Date("2026-12-13T12:00:00.000Z");
const at = (minutesAgo: number) => new Date(Math.floor((NOW.getTime() - minutesAgo * 60_000) / 1000) * 1000);
const iso = (minutesAgo: number) => at(minutesAgo).toISOString();

async function freshDb(ids = ["me", "ann", "bob"]) {
  const client = createClient({ url: ":memory:" });
  await applySchema(client);
  const db = drizzle(client, { schema });
  await db.insert(user).values(
    ids.map((id) => ({ id, name: `${id[0]!.toUpperCase()}${id.slice(1)}`, email: `${id}@example.com`, image: `https://img/${id}.png`, createdAt: new Date("2024-09-01"), updatedAt: new Date("2024-09-01") })),
  );
  return db;
}

const listing = (id: string, sellerId: string, title: string, minutesAgo: number, extra: Partial<typeof fileListings.$inferInsert> = {}) => ({
  id,
  sellerId,
  title,
  content: `<p>secret cards of ${title}</p>`,
  outline: '[{"level":1,"text":"Heading"}]',
  priceCents: 500,
  createdAt: at(minutesAgo),
  updatedAt: at(minutesAgo),
  ...extra,
});

const tx = (id: string, userId: string, kind: string, amountCents: number, ref: string, minutesAgo: number, listingId: string | null = null) => ({
  id,
  userId,
  kind,
  amountCents,
  ref,
  listingId,
  createdAt: at(minutesAgo),
});

describe("exportOwnFileMarketRows", () => {
  it("exports the caller's wallet, ledger, listings and purchases, never buyers, ids, refs or contents", async () => {
    const db = await freshDb();
    await db.insert(wallets).values([
      { userId: "me", balanceCents: 1300, updatedAt: at(5) },
      { userId: "ann", balanceCents: 9999, updatedAt: at(5) },
    ]);
    await db.insert(fileListings).values([
      listing("l-mine", "me", "My Aff file", 100, { priceCents: 700, sales: 1, updatedAt: at(90) }),
      listing("l-old", "me", "Old neg file", 80, { active: false }),
      listing("l-ann", "ann", "Ann's K file", 70, { priceCents: 300 }),
      listing("l-bob", "bob", "Bob's DA file", 60),
    ]);
    await db.insert(filePurchases).values([
      { listingId: "l-ann", buyerId: "me", priceCents: 300, createdAt: at(20) },
      { listingId: "l-mine", buyerId: "bob", priceCents: 700, createdAt: at(15) },
      { listingId: "l-bob", buyerId: "ann", priceCents: 500, createdAt: at(10) },
    ]);
    await db.insert(walletTransactions).values([
      tx("t1", "me", "topup", 1000, "stripe:cs_test_secret", 30),
      tx("t2", "me", "purchase", -300, "purchase:l-ann:me", 20, "l-ann"),
      tx("t3", "me", "sale", 700, "sale:l-mine:bob", 15, "l-mine"),
      tx("t4", "me", "referral_welcome", 1000, "referral-welcome:r1", 12),
      tx("t5", "me", "sale", 100, "sale:gone:bob", 11, "gone"),
      tx("t6", "ann", "topup", 2000, "stripe:cs_ann", 25),
    ]);

    const { fileMarket, truncated } = await exportOwnFileMarketRows(db, "me", 100);
    expect(truncated).toBe(false);
    expect(fileMarket).toEqual({
      wallet: { balanceCents: 1300, updatedAt: iso(5) },
      transactions: [
        { kind: "topup", amountCents: 1000, listing: null, at: iso(30) },
        { kind: "purchase", amountCents: -300, listing: "Ann's K file", at: iso(20) },
        { kind: "sale", amountCents: 700, listing: "My Aff file", at: iso(15) },
        { kind: "referral_welcome", amountCents: 1000, listing: null, at: iso(12) },
        { kind: "sale", amountCents: 100, listing: null, at: iso(11) },
      ],
      listings: [
        { title: "My Aff file", priceCents: 700, onSale: true, sales: 1, listedAt: iso(100), updatedAt: iso(90) },
        { title: "Old neg file", priceCents: 500, onSale: false, sales: 0, listedAt: iso(80), updatedAt: iso(80) },
      ],
      purchases: [{ title: "Ann's K file", seller: "Ann", priceCents: 300, boughtAt: iso(20) }],
    });
    const text = JSON.stringify(fileMarket);
    expect(text).not.toContain("Bob's DA file");
    expect(text).not.toContain("9999");
    expect(text).not.toContain("cs_");
    expect(text).not.toContain("secret cards");
    expect(text).not.toContain("https://img/");
    expect(text).not.toContain("@example.com");
    expect(text).not.toMatch(/"(me|ann|bob|l-mine|l-ann|l-bob|t1)"/);
    expect(text).not.toContain("Bob");
  });

  it("answers no wallet and empty lists for someone who never used the market", async () => {
    const db = await freshDb();
    expect(await exportOwnFileMarketRows(db, "me", 100)).toEqual({
      fileMarket: { wallet: null, transactions: [], listings: [], purchases: [] },
      truncated: false,
    });
  });

  it("caps each list and says more were left out; an exact fit isn't cut off", async () => {
    const db = await freshDb();
    await db.insert(walletTransactions).values([
      tx("t1", "me", "topup", 1000, "stripe:a", 30),
      tx("t2", "me", "topup", 2000, "stripe:b", 20),
      tx("t3", "me", "topup", 1000, "stripe:c", 10),
    ]);
    const cut = await exportOwnFileMarketRows(db, "me", 2);
    expect(cut.truncated).toBe(true);
    expect(cut.fileMarket.transactions.map((t) => t.amountCents)).toEqual([1000, 2000]);
    const exact = await exportOwnFileMarketRows(db, "me", 3);
    expect(exact.truncated).toBe(false);
    expect(exact.fileMarket.transactions).toHaveLength(3);

    await db.insert(fileListings).values([listing("a", "me", "A", 9), listing("b", "me", "B", 8), listing("c", "ann", "C", 7), listing("d", "ann", "D", 6)]);
    await db.insert(filePurchases).values([
      { listingId: "c", buyerId: "me", priceCents: 500, createdAt: at(5) },
      { listingId: "d", buyerId: "me", priceCents: 500, createdAt: at(4) },
    ]);
    const lists = await exportOwnFileMarketRows(db, "me", 1);
    expect(lists.fileMarket.listings.map((l) => l.title)).toEqual(["A"]);
    expect(lists.fileMarket.purchases.map((p) => p.title)).toEqual(["C"]);
  });

  it("answers nothing saved when the tables don't exist yet, and rethrows other errors", async () => {
    const db = await freshDb();
    await db.run(sql`DROP TABLE file_purchases`);
    await db.run(sql`DROP TABLE wallet_transactions`);
    await db.run(sql`DROP TABLE file_listings`);
    await db.run(sql`DROP TABLE wallets`);
    expect(await exportOwnFileMarketRows(db, "me", 10)).toEqual({
      fileMarket: { wallet: null, transactions: [], listings: [], purchases: [] },
      truncated: false,
    });
    expect(isMissingFileMarketTable(new Error("x", { cause: new Error("SQLITE_ERROR: no such table: wallet_transactions") }))).toBe(true);
    expect(isMissingFileMarketTable(new Error('no such table: "file_listings"'))).toBe(true);
    expect(isMissingFileMarketTable(new Error("no such table: wallets_archive"))).toBe(false);
    expect(isMissingFileMarketTable(new Error("no such table: prediction_wallets"))).toBe(false);
    expect(isMissingFileMarketTable("no such table: wallets")).toBe(false);
    const broken = { select: () => { throw new Error("disk I/O error"); } } as unknown as Parameters<typeof exportOwnFileMarketRows>[0];
    await expect(exportOwnFileMarketRows(broken, "me", 10)).rejects.toThrow("disk I/O error");
  });
});

describe("exportOwnFileMarket", () => {
  it("is one file with the fileMarket part, a cut-off flag and the cap", async () => {
    const db = await freshDb();
    await db.insert(walletTransactions).values([tx("t1", "me", "topup", 1000, "stripe:a", 2), tx("t2", "me", "topup", 2000, "stripe:b", 1)]);
    const file = await exportOwnFileMarket(db, "me", NOW, 1);
    expect(file.filename).toBe("debate-ai-file-market-2026-12-13.json");
    const body = JSON.parse(file.body);
    expect(body.exportedAt).toBe(NOW.toISOString());
    expect(body[FILE_MARKET_KEY].transactions.map((t: { amountCents: number }) => t.amountCents)).toEqual([1000]);
    expect(body.truncated).toEqual([FILE_MARKET_KEY]);
    expect(body.limitPerKind).toBe(1);
  });
});

describe("Export all and Restore", () => {
  it("Download everything carries the caller's file market and flags a cut-off part", async () => {
    const db = await freshDb();
    await db.insert(wallets).values({ userId: "me", balanceCents: 3000, updatedAt: at(1) });
    await db.insert(walletTransactions).values([tx("t1", "me", "topup", 1000, "stripe:a", 2), tx("t2", "me", "topup", 2000, "stripe:b", 1), tx("t3", "ann", "topup", 5, "stripe:c", 1)]);
    const archive = JSON.parse((await exportAllOwnSavedData(db, "me", NOW, 1)).body);
    expect(archive.fileMarket.wallet).toEqual({ balanceCents: 3000, updatedAt: iso(1) });
    expect(archive.fileMarket.transactions).toHaveLength(1);
    expect(archive.truncated).toContain(FILE_MARKET_KEY);

    const roomy = JSON.parse((await exportAllOwnSavedData(db, "me", NOW)).body);
    expect(roomy.fileMarket.transactions.map((t: { amountCents: number }) => t.amountCents)).toEqual([1000, 2000]);
    expect(roomy.truncated).not.toContain(FILE_MARKET_KEY);
  });

  it("Restore says a file-market-only file stays in the file instead of nothing to restore", () => {
    expect(parseRestoreFile({ exportedAt: NOW.toISOString(), fileMarket: { wallet: { balanceCents: 0 }, transactions: [], listings: [], purchases: [] } })).toEqual({
      ok: false,
      error: "File market balances and purchases can't be restored; they stay in the file.",
    });
    expect(parseRestoreFile({ exportedAt: NOW.toISOString(), fileMarket: { wallet: null, transactions: [], listings: [], purchases: [] } })).toEqual({
      ok: false,
      error: "This export file has nothing to restore.",
    });
  });

  it("hasFileMarketData reads only a fileMarket object with something in it", () => {
    expect(hasFileMarketData(undefined)).toBe(false);
    expect(hasFileMarketData([])).toBe(false);
    expect(hasFileMarketData({ wallet: null, purchases: "x" })).toBe(false);
    expect(hasFileMarketData({ purchases: [{ title: "t" }] })).toBe(true);
    expect(hasFileMarketData({ wallet: { balanceCents: 0 } })).toBe(true);
  });
});
