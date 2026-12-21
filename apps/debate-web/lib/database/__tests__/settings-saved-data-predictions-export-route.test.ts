/**
 * @fileoverview `GET /api/settings/saved-data?export=predictions` (the
 * Prediction Markets header download) against a real SQLite database: sign-in
 * required, only the caller's wallet and bets in the file, a file even with
 * nothing saved, and every `TOOL_EXPORT_MODES` link answered by the route.
 */

import { drizzle } from "drizzle-orm/libsql";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import * as schema from "@/lib/database/schema";
import { freshSchemaClient } from "@/lib/database/__tests__/schema-sql";
import { TOOL_EXPORT_MODES, toolDataExportHref } from "@debate-ai/webview/lib/tools/tool-data-export";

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

describe("GET /api/settings/saved-data?export=predictions", () => {
  beforeEach(async () => {
    signedInAs = "user-1";
    db = drizzle(await freshSchemaClient(), { schema });
    const now = new Date();
    await db.insert(schema.user).values(["user-1", "user-2"].map((id) => ({ id, name: id, email: `${id}@example.com`, createdAt: now, updatedAt: now })));
    await db.insert(schema.predictionMarkets).values({
      id: "m1",
      kind: "debate",
      title: "Round 3: who wins?",
      outcomes: JSON.stringify([{ id: "yes", label: "Aff" }, { id: "no", label: "Neg" }]),
      shares: "[0,0]",
      liquidity: 100,
      source: "{}",
      closesAt: new Date(now.getTime() + 3_600_000),
    });
    await db.insert(schema.predictionWallets).values([{ userId: "user-1", balance: 950 }, { userId: "user-2", balance: 1234 }]);
    await db.insert(schema.predictionBets).values([
      { id: "mine", marketId: "m1", userId: "user-1", outcomeId: "yes", stake: 50, shares: 70 },
      { id: "theirs", marketId: "m1", userId: "user-2", outcomeId: "no", stake: 20, shares: 25 },
    ]);
  });

  it("rejects a signed-out caller", async () => {
    signedInAs = null;
    expect((await get("/api/settings/saved-data?export=predictions")).status).toBe(401);
  });

  it("downloads only the caller's wallet and bets as an attachment", async () => {
    const res = await get("/api/settings/saved-data?export=predictions");
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Disposition")).toMatch(/^attachment; filename="debate-ai-predictions-\d{4}-\d{2}-\d{2}\.json"$/);
    const file = await res.json();
    expect(file.predictions.wallet.balance).toBe(950);
    expect(file.predictions.bets).toEqual([expect.objectContaining({ id: "mine", outcomeLabel: "Aff", stake: 50, market: expect.objectContaining({ title: "Round 3: who wins?" }) })]);
    expect(file.truncated).toEqual([]);
    expect(JSON.stringify(file)).not.toContain("theirs");
    expect(JSON.stringify(file)).not.toContain("1234");
  });

  it("still gives a file to someone with nothing saved", async () => {
    signedInAs = "user-3";
    const file = await (await get("/api/settings/saved-data?export=predictions")).json();
    expect(file.predictions).toEqual({ wallet: null, bets: [] });
  });

  it.each(Object.keys(TOOL_EXPORT_MODES))("the %s header link is answered with a download", async (href) => {
    const link = toolDataExportHref(href, "Tool");
    expect(link).not.toBeNull();
    const res = await get(link!);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Disposition")).toMatch(/^attachment;/);
  });
});
