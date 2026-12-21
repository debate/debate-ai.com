/**
 * @fileoverview `GET /api/settings/saved-data?export=fileMarket` (the File
 * Market header download) against a real SQLite database: sign-in required,
 * only the caller's wallet, ledger, listings, purchases, publishers and
 * subscriptions in the file (never buyers, subscribers or ids), and a file even with nothing saved. Every
 * `TOOL_EXPORT_MODES` link (including this one) is checked in
 * `settings-saved-data-predictions-export-route.test.ts`.
 */

import { drizzle } from "drizzle-orm/libsql";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import * as schema from "@/lib/database/schema";
import { freshSchemaClient } from "@/lib/database/__tests__/schema-sql";

let db: ReturnType<typeof drizzle<typeof schema>>;
let signedInAs: string | null = "user-1";

vi.mock("@/lib/database/context", () => ({ getDBFromContext: async () => db,
  getCorpusDBFromContext: async () => db }));
vi.mock("@/lib/auth/session", () => ({
  getUserIdOrUnavailable: async () => signedInAs,
  getSessionOrUnavailable: async () => (signedInAs ? { user: { id: signedInAs, name: "Ada" } } : null),
}));

const { GET } = await import("@/app/api/settings/saved-data/route");

const get = (link: string) => GET(new NextRequest(`http://localhost${link}`));

describe("GET /api/settings/saved-data?export=fileMarket", () => {
  beforeEach(async () => {
    signedInAs = "user-1";
    db = drizzle(await freshSchemaClient(), { schema });
    const now = new Date();
    await db.insert(schema.user).values(["user-1", "user-2", "user-3"].map((id) => ({ id, name: `Name ${id}`, email: `${id}@example.com`, createdAt: now, updatedAt: now })));
    await db.insert(schema.wallets).values([
      { userId: "user-1", balanceCents: 1200 },
      { userId: "user-2", balanceCents: 4400 },
    ]);
    await db.insert(schema.fileListings).values([
      { id: "l-1", sellerId: "user-1", title: "My file", priceCents: 500 },
      { id: "l-2", sellerId: "user-2", title: "Their file", priceCents: 300 },
    ]);
    await db.insert(schema.filePurchases).values([
      { listingId: "l-2", buyerId: "user-1", priceCents: 300 },
      { listingId: "l-1", buyerId: "user-3", priceCents: 500 },
    ]);
    await db.insert(schema.researchPublishers).values([
      { id: "p-1", slug: "my-lab", ownerId: "user-1", name: "My Lab", priceCents: 400 },
      { id: "p-2", slug: "their-lab", ownerId: "user-2", name: "Their Lab", priceCents: 200 },
    ]);
    const later = new Date(Date.now() + 86_400_000);
    await db.insert(schema.researchPublisherSubscriptions).values([
      { publisherId: "p-2", userId: "user-1", priceCents: 200, expiresAt: later },
      { publisherId: "p-1", userId: "user-3", priceCents: 400, expiresAt: later },
    ]);
  });

  it("rejects a signed-out caller", async () => {
    signedInAs = null;
    expect((await get("/api/settings/saved-data?export=fileMarket")).status).toBe(401);
  });

  it("downloads only the caller's file market data as an attachment", async () => {
    const res = await get("/api/settings/saved-data?export=fileMarket");
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Disposition")).toMatch(/^attachment; filename="debate-ai-file-market-\d{4}-\d{2}-\d{2}\.json"$/);
    const file = await res.json();
    expect(file.fileMarket.wallet).toEqual(expect.objectContaining({ balanceCents: 1200 }));
    expect(file.fileMarket.listings).toEqual([expect.objectContaining({ title: "My file", priceCents: 500 })]);
    expect(file.fileMarket.purchases).toEqual([expect.objectContaining({ title: "Their file", seller: "Name user-2", priceCents: 300 })]);
    expect(file.fileMarket.publishers).toEqual([expect.objectContaining({ name: "My Lab", page: "/research/publishers/my-lab", priceCents: 400, subscribers: 1 })]);
    expect(file.fileMarket.subscriptions).toEqual([expect.objectContaining({ publisher: "Their Lab", page: "/research/publishers/their-lab", priceCents: 200, active: true })]);
    expect(file.truncated).toEqual([]);
    const text = JSON.stringify(file);
    expect(text).not.toContain("user-3");
    expect(text).not.toContain("4400");
    expect(text).not.toContain('"user-');
  });

  it("still gives a file to someone who never used the market", async () => {
    signedInAs = "user-9";
    const file = await (await get("/api/settings/saved-data?export=fileMarket")).json();
    expect(file.fileMarket).toEqual({ wallet: null, transactions: [], listings: [], purchases: [], publishers: [], subscriptions: [], referral: null });
  });
});
