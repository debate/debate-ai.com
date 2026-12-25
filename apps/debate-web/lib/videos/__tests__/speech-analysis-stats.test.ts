/**
 * @fileoverview Speech AI job bookkeeping that does not call a model:
 * scope parsing, keyset cursor, and the panel counts.
 */
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { describe, expect, it } from "vite-plus/test";
import * as schema from "../../database/schema";
import { applySchema } from "../../database/__tests__/schema-sql";
import { videos } from "../../database/schema";
import { afterCursor, getSpeechAnalysisStats, isSpeechAnalysisScope } from "../speech-analysis";

async function freshDb() {
  const client = createClient({ url: ":memory:" });
  await applySchema(client);
  return drizzle(client, { schema });
}

describe("speech analysis job helpers", () => {
  it("accepts only the two panel scopes", () => {
    expect(isSpeechAnalysisScope("goat")).toBe(true);
    expect(isSpeechAnalysisScope("all")).toBe(true);
    expect(isSpeechAnalysisScope("nope")).toBe(false);
  });

  it("counts videos, transcripts and AI analyses in a scope", async () => {
    const db = await freshDb();
    await db.insert(videos).values([
      { videoId: "goat", source: "round", title: "GOAT", publishedAt: "2024-01-01", isTopPick: true },
      { videoId: "other", source: "round", title: "Other", publishedAt: "2024-01-02", isTopPick: false },
    ]);
    expect(await getSpeechAnalysisStats(db, "all")).toMatchObject({ scope: "all", totalVideos: 2, analyzed: 0 });
    expect(await getSpeechAnalysisStats(db, "goat")).toMatchObject({ scope: "goat", totalVideos: 1 });
  });

  it("falls back to id order when the cursor video is gone", async () => {
    const db = await freshDb();
    await db.insert(videos).values({ videoId: "b", source: "round", title: "B", publishedAt: "2024-01-01" });
    const clause = await afterCursor(db, "missing");
    expect(clause).toBeTruthy();
  });
});
