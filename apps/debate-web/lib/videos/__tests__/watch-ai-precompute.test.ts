/**
 * @fileoverview Watch-page AI job bookkeeping: panel counts and a page that
 * skips a round whose id is not a shared YouTube id, so no model is called.
 */
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { describe, expect, it } from "vite-plus/test";
import * as schema from "../../database/schema";
import { applySchema } from "../../database/__tests__/schema-sql";
import { videos } from "../../database/schema";
import { getWatchAiStats, processWatchAiPage } from "../watch-ai-precompute";

async function freshDb() {
  const client = createClient({ url: ":memory:" });
  await applySchema(client);
  return drizzle(client, { schema });
}

describe("watch AI precompute job", () => {
  it("counts rounds in a scope", async () => {
    const db = await freshDb();
    await db.insert(videos).values([
      { videoId: "abcdefghijk", source: "round", title: "GOAT", publishedAt: "2024-01-01", style: 1, isTopPick: true },
      { videoId: "lecture0001", source: "lecture", title: "Lecture", publishedAt: "2024-01-02", style: null },
    ]);
    expect(await getWatchAiStats(db, "all")).toMatchObject({ scope: "all", rounds: 1, withAlternatives: 0, withSummaries: 0 });
    expect(await getWatchAiStats(db, "goat")).toMatchObject({ rounds: 1 });
  });

  it("skips a round whose id is not a shared YouTube id", async () => {
    const db = await freshDb();
    await db.insert(videos).values({
      videoId: "short",
      source: "round",
      title: "Short",
      publishedAt: "2024-01-01",
      style: 1,
    });
    const page = await processWatchAiPage(db, { provider: "openrouter", apiKey: "x" } as never, "admin", {
      scope: "all",
      afterId: null,
      limit: 1,
    });
    expect(page).toMatchObject({ scanned: 1, skipped: 1, processed: 0, done: true });
  });
});
