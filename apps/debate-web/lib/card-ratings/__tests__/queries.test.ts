/**
 * @fileoverview Card rating upserts, clears, and aggregates against a real
 * SQLite schema — one row per user, recount-on-write, batch reads.
 */
import { drizzle } from "drizzle-orm/libsql";
import { beforeEach, describe, expect, it } from "vite-plus/test";

import * as schema from "@/lib/database/schema";
import { freshSchemaClient } from "@/lib/database/__tests__/schema-sql";
import { corpusCardRatingKey } from "../keys";
import { emptyCardRatingSummary, getCardRatingSummaries, getCardRatingSummary, setCardRating } from "../queries";

let db: ReturnType<typeof drizzle<typeof schema>>;

beforeEach(async () => {
  db = drizzle(await freshSchemaClient(), { schema });
  const now = new Date();
  await db.insert(schema.user).values([
    { id: "ana", name: "Ana", email: "ana@example.com", createdAt: now, updatedAt: now },
    { id: "ben", name: "Ben", email: "ben@example.com", createdAt: now, updatedAt: now },
    { id: "cam", name: "Cam", email: "cam@example.com", createdAt: now, updatedAt: now },
  ]);
});

const key = corpusCardRatingKey(42);

describe("setCardRating", () => {
  it("stores one rating per user and recounts the aggregate", async () => {
    expect(await setCardRating(db, { cardKey: key, userId: "ana", stars: 3 })).toEqual({
      ok: true,
      value: { cardKey: key, ratingCount: 1, starsTotal: 3, averageStars: 3, viewerStars: 3 },
    });
    expect(await setCardRating(db, { cardKey: key, userId: "ben", stars: 1 })).toEqual({
      ok: true,
      value: { cardKey: key, ratingCount: 2, starsTotal: 4, averageStars: 2, viewerStars: 1 },
    });
    expect(await setCardRating(db, { cardKey: key, userId: "cam", stars: 2 })).toEqual({
      ok: true,
      value: { cardKey: key, ratingCount: 3, starsTotal: 6, averageStars: 2, viewerStars: 2 },
    });
  });

  it("lets a user change their stars without adding a second row", async () => {
    await setCardRating(db, { cardKey: key, userId: "ana", stars: 1 });
    expect(await setCardRating(db, { cardKey: key, userId: "ana", stars: 3 })).toEqual({
      ok: true,
      value: { cardKey: key, ratingCount: 1, starsTotal: 3, averageStars: 3, viewerStars: 3 },
    });
  });

  it("clears a rating with stars: null and preserves other users", async () => {
    await setCardRating(db, { cardKey: key, userId: "ana", stars: 3 });
    await setCardRating(db, { cardKey: key, userId: "ben", stars: 2 });
    expect(await setCardRating(db, { cardKey: key, userId: "ana", stars: null })).toEqual({
      ok: true,
      value: { cardKey: key, ratingCount: 1, starsTotal: 2, averageStars: 2, viewerStars: null },
    });
  });

  it("rejects a bad key or stars value", async () => {
    expect(await setCardRating(db, { cardKey: "nope", userId: "ana", stars: 2 })).toEqual({
      ok: false,
      error: "That is not a card rating key.",
    });
    for (const stars of [0, 6]) {
      expect(await setCardRating(db, { cardKey: key, userId: "ana", stars: stars as never })).toEqual({
        ok: false,
        error: "Rate the card 1, 2, 3, 4, or 5 stars (or null to clear).",
      });
    }
    expect(await getCardRatingSummary(db, { cardKey: key, userId: "ana" })).toEqual({
      ok: true,
      value: emptyCardRatingSummary(key),
    });
  });
});

describe("getCardRatingSummary", () => {
  it("returns an empty summary and the viewer's stars when present", async () => {
    expect(await getCardRatingSummary(db, { cardKey: key, userId: "ana" })).toEqual({
      ok: true,
      value: emptyCardRatingSummary(key),
    });
    await setCardRating(db, { cardKey: key, userId: "ana", stars: 2 });
    expect(await getCardRatingSummary(db, { cardKey: key, userId: "ben" })).toEqual({
      ok: true,
      value: { cardKey: key, ratingCount: 1, starsTotal: 2, averageStars: 2, viewerStars: null },
    });
    expect(await getCardRatingSummary(db, { cardKey: key, userId: "ana" })).toEqual({
      ok: true,
      value: { cardKey: key, ratingCount: 1, starsTotal: 2, averageStars: 2, viewerStars: 2 },
    });
  });
});

describe("getCardRatingSummaries", () => {
  it("batches several keys and fills missing ones as empty", async () => {
    const other = corpusCardRatingKey(99);
    await setCardRating(db, { cardKey: key, userId: "ana", stars: 3 });
    const result = await getCardRatingSummaries(db, { cardKeys: [key, other, key], userId: "ana" });
    expect(result.ok && result.value).toEqual([
      { cardKey: key, ratingCount: 1, starsTotal: 3, averageStars: 3, viewerStars: 3 },
      emptyCardRatingSummary(other),
    ]);
  });
});
