/**
 * @fileoverview The file market in the account downloads
 * (`saved-file-market.ts`): the caller's wallet, ledger, listings and
 * purchases against in-memory SQLite, owner scoping, what of a sale is
 * written (never buyers, ids, refs or file contents), the cap, the
 * missing-table fallback, the research publishers the caller runs (with a
 * live subscriber count, never subscribers) and subscribes to, Export all's
 * `fileMarket` part and how Restore treats it.
 */
import { createClient } from "@libsql/client";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { describe, expect, it } from "vite-plus/test";
import * as schema from "../../database/schema";
import { applySchema } from "../../database/__tests__/schema-sql";
import { fileListings, filePurchases, referralCodes, referrals, researchPublishers, researchPublisherSubscriptions, user, wallets, walletTransactions } from "../../database/schema";
import { exportAllOwnSavedData } from "../saved-data-items";
import { parseRestoreFile } from "../saved-data-restore";
import {
  exportOwnFileMarket,
  exportOwnFileMarketRows,
  FILE_MARKET_KEY,
  hasFileMarketData,
  isMissingFileMarketTable,
  readOwnReferral,
  subscriptionPublisherId,
} from "../saved-file-market";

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
        { kind: "topup", amountCents: 1000, listing: null, publisher: null, at: iso(30) },
        { kind: "purchase", amountCents: -300, listing: "Ann's K file", publisher: null, at: iso(20) },
        { kind: "sale", amountCents: 700, listing: "My Aff file", publisher: null, at: iso(15) },
        { kind: "referral_welcome", amountCents: 1000, listing: null, publisher: null, at: iso(12) },
        { kind: "sale", amountCents: 100, listing: null, publisher: null, at: iso(11) },
      ],
      listings: [
        { title: "My Aff file", priceCents: 700, onSale: true, sales: 1, listedAt: iso(100), updatedAt: iso(90) },
        { title: "Old neg file", priceCents: 500, onSale: false, sales: 0, listedAt: iso(80), updatedAt: iso(80) },
      ],
      purchases: [{ title: "Ann's K file", seller: "Ann", priceCents: 300, boughtAt: iso(20) }],
      publishers: [],
      subscriptions: [],
      referral: null,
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
      fileMarket: { wallet: null, transactions: [], listings: [], purchases: [], publishers: [], subscriptions: [], referral: null },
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
    await db.run(sql`DROP TABLE research_publisher_subscriptions`);
    await db.run(sql`DROP TABLE document_metadata`);
    await db.run(sql`DROP TABLE research_publishers`);
    await db.run(sql`DROP TABLE referrals`);
    await db.run(sql`DROP TABLE referral_codes`);
    expect(await exportOwnFileMarketRows(db, "me", 10)).toEqual({
      fileMarket: { wallet: null, transactions: [], listings: [], purchases: [], publishers: [], subscriptions: [], referral: null },
      truncated: false,
    });
    expect(isMissingFileMarketTable(new Error("x", { cause: new Error("SQLITE_ERROR: no such table: wallet_transactions") }))).toBe(true);
    expect(isMissingFileMarketTable(new Error('no such table: "file_listings"'))).toBe(true);
    expect(isMissingFileMarketTable(new Error("no such table: research_publishers"))).toBe(true);
    expect(isMissingFileMarketTable(new Error("no such table: research_publisher_subscriptions"))).toBe(true);
    expect(isMissingFileMarketTable(new Error("no such table: referral_codes"))).toBe(true);
    expect(isMissingFileMarketTable(new Error('no such table: "referrals"'))).toBe(true);
    expect(isMissingFileMarketTable(new Error("no such table: referrals_old"))).toBe(false);
    expect(isMissingFileMarketTable(new Error("no such table: wallets_archive"))).toBe(false);
    expect(isMissingFileMarketTable(new Error("no such table: prediction_wallets"))).toBe(false);
    expect(isMissingFileMarketTable("no such table: wallets")).toBe(false);
    const broken = { select: () => { throw new Error("disk I/O error"); } } as unknown as Parameters<typeof exportOwnFileMarketRows>[0];
    await expect(exportOwnFileMarketRows(broken, "me", 10)).rejects.toThrow("disk I/O error");
  });
});

const publisher = (id: string, ownerId: string, name: string, minutesAgo: number, extra: Partial<typeof researchPublishers.$inferInsert> = {}) => ({
  id,
  ownerId,
  name,
  slug: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
  createdAt: at(minutesAgo),
  updatedAt: at(minutesAgo),
  ...extra,
});

describe("research publishers in the file market part", () => {
  it("exports the publishers the caller runs and subscribes to, never who subscribed", async () => {
    const db = await freshDb(["me", "ann", "bob", "cat"]);
    await db.insert(researchPublishers).values([
      publisher("p-mine", "me", "Lab Briefs", 100, {
        description: "Weekly PF briefs",
        researchGroup: "Lab HS",
        students: JSON.stringify(["Ada", "Grace", "ada"]),
        years: "2025–2026",
        website: "https://lab.example",
        priceCents: 800,
        updatedAt: at(50),
      }),
      publisher("p-free", "me", "Free Notes", 90),
      publisher("p-ann", "ann", "Ann Research", 80, { priceCents: 500 }),
      publisher("p-bob", "bob", "Bob Policy", 70, { priceCents: 300 }),
      publisher("p-cat", "cat", "Cat Cards", 60),
    ]);
    await db.insert(researchPublisherSubscriptions).values([
      // Readers of my publisher: two live, one lapsed — only the count is exported.
      { publisherId: "p-mine", userId: "ann", priceCents: 800, startedAt: at(40), expiresAt: new Date(NOW.getTime() + 86_400_000) },
      { publisherId: "p-mine", userId: "bob", priceCents: 800, startedAt: at(30), expiresAt: new Date(NOW.getTime() + 3_600_000) },
      { publisherId: "p-mine", userId: "cat", priceCents: 800, startedAt: at(60 * 24 * 40), expiresAt: at(60 * 24 * 10) },
      // My subscriptions: one live, one lapsed.
      { publisherId: "p-ann", userId: "me", priceCents: 500, startedAt: at(20), expiresAt: new Date(NOW.getTime() + 86_400_000) },
      { publisherId: "p-bob", userId: "me", priceCents: 300, startedAt: at(60 * 24 * 45), expiresAt: at(60 * 24 * 15) },
      // Someone else's subscription.
      { publisherId: "p-cat", userId: "ann", priceCents: 0, startedAt: at(10), expiresAt: new Date(NOW.getTime() + 86_400_000) },
    ]);
    await db.insert(walletTransactions).values([
      tx("s1", "me", "subscription", -500, "subscription:p-ann:me:1765600000000", 20),
      tx("s2", "me", "subscription_sale", 800, "subscription-sale:p-mine:bob:1765600000000", 19),
      tx("s3", "me", "subscription", -300, "subscription:p-gone:me:1765600000000", 18),
    ]);

    const { fileMarket, truncated } = await exportOwnFileMarketRows(db, "me", 100, NOW);
    expect(truncated).toBe(false);
    expect(fileMarket.publishers).toEqual([
      {
        name: "Lab Briefs",
        page: "/research/publishers/lab-briefs",
        description: "Weekly PF briefs",
        researchGroup: "Lab HS",
        students: ["Ada", "Grace"],
        years: "2025–2026",
        website: "https://lab.example",
        priceCents: 800,
        subscribers: 2,
        createdAt: iso(100),
        updatedAt: iso(50),
      },
      {
        name: "Free Notes",
        page: "/research/publishers/free-notes",
        description: "",
        researchGroup: "",
        students: [],
        years: "",
        website: "",
        priceCents: 0,
        subscribers: 0,
        createdAt: iso(90),
        updatedAt: iso(90),
      },
    ]);
    expect(fileMarket.subscriptions).toEqual([
      { publisher: "Bob Policy", page: "/research/publishers/bob-policy", priceCents: 300, startedAt: iso(60 * 24 * 45), expiresAt: iso(60 * 24 * 15), active: false },
      { publisher: "Ann Research", page: "/research/publishers/ann-research", priceCents: 500, startedAt: iso(20), expiresAt: new Date(NOW.getTime() + 86_400_000).toISOString(), active: true },
    ]);
    expect(fileMarket.transactions).toEqual([
      { kind: "subscription", amountCents: -500, listing: null, publisher: "Ann Research", at: iso(20) },
      { kind: "subscription_sale", amountCents: 800, listing: null, publisher: "Lab Briefs", at: iso(19) },
      { kind: "subscription", amountCents: -300, listing: null, publisher: null, at: iso(18) },
    ]);
    const text = JSON.stringify(fileMarket);
    expect(text).not.toContain("Cat Cards");
    expect(text).not.toContain("subscription:");
    expect(text).not.toMatch(/"(me|ann|bob|cat|p-mine|p-ann|p-bob|p-cat)"/);
    expect(text).not.toContain("@example.com");
  });

  it("caps publishers and subscriptions and flags the cut", async () => {
    const db = await freshDb();
    await db.insert(researchPublishers).values([
      publisher("a", "me", "A", 9),
      publisher("b", "me", "B", 8),
      publisher("c", "ann", "C", 7),
      publisher("d", "ann", "D", 6),
    ]);
    await db.insert(researchPublisherSubscriptions).values([
      { publisherId: "c", userId: "me", startedAt: at(5), expiresAt: at(1) },
      { publisherId: "d", userId: "me", startedAt: at(4), expiresAt: at(1) },
    ]);
    const cut = await exportOwnFileMarketRows(db, "me", 1, NOW);
    expect(cut.truncated).toBe(true);
    expect(cut.fileMarket.publishers.map((p) => p.name)).toEqual(["A"]);
    expect(cut.fileMarket.subscriptions.map((p) => p.publisher)).toEqual(["C"]);
    expect((await exportOwnFileMarketRows(db, "me", 2, NOW)).truncated).toBe(false);
  });

  it("reads the publisher of a subscription ledger line from its ref only", () => {
    expect(subscriptionPublisherId("subscription", "subscription:p1:me:1")).toBe("p1");
    expect(subscriptionPublisherId("subscription_sale", "subscription-sale:p2:bob:1")).toBe("p2");
    expect(subscriptionPublisherId("sale", "subscription:p1:me:1")).toBeNull();
    expect(subscriptionPublisherId("subscription", null)).toBeNull();
    expect(subscriptionPublisherId("subscription", "stripe:cs_x")).toBeNull();
  });
});

describe("the referral program in the file market part", () => {
  const referral = (id: string, referrerUserId: string, refereeUserId: string, code: string, status: string, minutesAgo: number) => ({
    id,
    referrerUserId,
    refereeUserId,
    code,
    status,
    createdAt: at(minutesAgo),
    rewardedAt: status === "rewarded" ? at(minutesAgo - 1) : null,
  });

  it("holds what the referral dialog shows the caller, never which friends", async () => {
    const db = await freshDb(["me", "ann", "bob", "cat", "dan"]);
    await db.insert(referralCodes).values([
      { userId: "me", code: "MYCODE22", createdAt: at(100) },
      { userId: "dan", code: "DANCODE9", createdAt: at(100) },
    ]);
    await db.insert(referrals).values([
      referral("r-ann", "me", "ann", "MYCODE22", "rewarded", 50),
      referral("r-bob", "me", "bob", "MYCODE22", "pending", 40),
      referral("r-cat", "me", "cat", "MYCODE22", "pending", 30),
      referral("r-me", "dan", "me", "DANCODE9", "rewarded", 90),
    ]);
    await db.insert(walletTransactions).values([
      tx("t1", "me", "referral_reward", 1000, "referral-reward:r-ann", 49),
      tx("t2", "me", "referral_welcome", 1000, "referral-welcome:r-me", 89),
      tx("t3", "dan", "referral_reward", 1000, "referral-reward:r-me", 89),
    ]);

    const { fileMarket } = await exportOwnFileMarketRows(db, "me", 100, NOW);
    expect(fileMarket.referral).toEqual({
      code: "MYCODE22",
      link: "/?ref=MYCODE22",
      earnedCents: 1000,
      rewardedFriends: 1,
      pendingFriends: 2,
      referredWith: { code: "DANCODE9", status: "rewarded" },
    });
    const text = JSON.stringify(fileMarket.referral);
    expect(text).not.toMatch(/Ann|Bob|Cat|Dan\b|@example\.com|r-ann|r-me/);

    expect(await readOwnReferral(db, "dan")).toEqual({
      code: "DANCODE9",
      link: "/?ref=DANCODE9",
      earnedCents: 1000,
      rewardedFriends: 1,
      pendingFriends: 0,
      referredWith: null,
    });
    expect(await readOwnReferral(db, "bob")).toEqual({
      code: null,
      link: null,
      earnedCents: 0,
      rewardedFriends: 0,
      pendingFriends: 0,
      referredWith: { code: "MYCODE22", status: "pending" },
    });
  });

  it("is null for someone who never opened it, and exporting never mints a code", async () => {
    const db = await freshDb();
    expect(await readOwnReferral(db, "me")).toBeNull();
    expect((await exportOwnFileMarketRows(db, "me", 100, NOW)).fileMarket.referral).toBeNull();
    expect(await db.select().from(referralCodes)).toEqual([]);
  });

  it("encodes the code in the link and is read whatever the list cap", async () => {
    const db = await freshDb();
    await db.insert(referralCodes).values({ userId: "me", code: "AB CD", createdAt: at(10) });
    await db.insert(walletTransactions).values([tx("t1", "me", "topup", 1000, "stripe:a", 3), tx("t2", "me", "topup", 1000, "stripe:b", 2)]);
    const { fileMarket, truncated } = await exportOwnFileMarketRows(db, "me", 1, NOW);
    expect(truncated).toBe(true);
    expect(fileMarket.referral?.link).toBe("/?ref=AB%20CD");
  });

  it("Restore says a referral-only file stays in the file", () => {
    const referralOnly = { wallet: null, transactions: [], listings: [], purchases: [], publishers: [], subscriptions: [], referral: { code: "MYCODE22" } };
    expect(hasFileMarketData(referralOnly)).toBe(true);
    expect(hasFileMarketData({ ...referralOnly, referral: null })).toBe(false);
    expect(hasFileMarketData({ ...referralOnly, referral: ["x"] })).toBe(false);
    expect(parseRestoreFile({ exportedAt: NOW.toISOString(), fileMarket: referralOnly })).toEqual({
      ok: false,
      error: "File market balances, purchases, publishers, subscriptions and referrals can't be restored; they stay in the file.",
    });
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
      error: "File market balances, purchases, publishers, subscriptions and referrals can't be restored; they stay in the file.",
    });
    expect(
      parseRestoreFile({ exportedAt: NOW.toISOString(), fileMarket: { wallet: null, transactions: [], listings: [], purchases: [], publishers: [], subscriptions: [{ publisher: "Lab" }] } }),
    ).toEqual({ ok: false, error: "File market balances, purchases, publishers, subscriptions and referrals can't be restored; they stay in the file." });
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
    expect(hasFileMarketData({ wallet: null, publishers: [{ name: "Lab" }] })).toBe(true);
    expect(hasFileMarketData({ wallet: null, subscriptions: [{ publisher: "Lab" }] })).toBe(true);
  });
});
