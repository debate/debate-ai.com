/**
 * @fileoverview Read and write card star ratings (1–3) over `card_ratings`.
 *
 * One row per (card_key, user). Setting stars upserts; clearing deletes the
 * row. Aggregates are always re-counted from the rows so concurrent writes
 * settle on a number the table supports — the same recount pattern as forum
 * thread likes.
 *
 * @module lib/card-ratings/queries
 */

import { and, eq, inArray, sql } from "drizzle-orm";
import { getDBFromContext } from "@/lib/database/context";
import { cardRatings } from "@/lib/database/schema";
import { isCardRatingKey, isCardRatingStars, type CardRatingStars } from "./keys";

type Db = Awaited<ReturnType<typeof getDBFromContext>>;

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

/** Aggregate + the viewer's own stars for one card. */
export interface CardRatingSummary {
  cardKey: string;
  /** How many distinct people have a rating on this card. */
  ratingCount: number;
  /** Sum of every person's stars (1–3 each); useful as a "total likes" signal. */
  starsTotal: number;
  /** Mean stars among raters, or null when nobody has rated. */
  averageStars: number | null;
  /** The viewer's stars, or null when unsigned / unrated. */
  viewerStars: CardRatingStars | null;
}

function summarize(
  cardKey: string,
  ratingCount: number,
  starsTotal: number,
  viewerStars: CardRatingStars | null,
): CardRatingSummary {
  const count = Math.max(0, ratingCount);
  const total = Math.max(0, starsTotal);
  return {
    cardKey,
    ratingCount: count,
    starsTotal: total,
    averageStars: count > 0 ? Math.round((total / count) * 10) / 10 : null,
    viewerStars,
  };
}

/** Empty summary for a card nobody has rated (or a key that was never written). */
export function emptyCardRatingSummary(cardKey: string, viewerStars: CardRatingStars | null = null): CardRatingSummary {
  return summarize(cardKey, 0, 0, viewerStars);
}

async function loadAggregate(
  db: Db,
  cardKey: string,
  viewerId: string | null | undefined,
): Promise<CardRatingSummary> {
  const [counted] = await db
    .select({
      ratingCount: sql<number>`count(*)`,
      starsTotal: sql<number>`coalesce(sum(${cardRatings.stars}), 0)`,
    })
    .from(cardRatings)
    .where(eq(cardRatings.cardKey, cardKey));

  let viewerStars: CardRatingStars | null = null;
  if (viewerId) {
    const [mine] = await db
      .select({ stars: cardRatings.stars })
      .from(cardRatings)
      .where(and(eq(cardRatings.cardKey, cardKey), eq(cardRatings.userId, viewerId)))
      .limit(1);
    if (mine && isCardRatingStars(mine.stars)) viewerStars = mine.stars;
  }

  return summarize(cardKey, Number(counted?.ratingCount ?? 0), Number(counted?.starsTotal ?? 0), viewerStars);
}

/**
 * Reads the aggregate (and the viewer's stars) for one card key.
 */
export async function getCardRatingSummary(
  db: Db,
  { cardKey, userId }: { cardKey: string; userId?: string | null },
): Promise<Parsed<CardRatingSummary>> {
  if (!isCardRatingKey(cardKey)) {
    return { ok: false, error: "That is not a card rating key." };
  }
  return { ok: true, value: await loadAggregate(db, cardKey.trim(), userId) };
}

/**
 * Reads aggregates for several keys in two queries (counts + viewer rows).
 * Missing keys come back as empty summaries.
 */
export async function getCardRatingSummaries(
  db: Db,
  { cardKeys, userId }: { cardKeys: string[]; userId?: string | null },
): Promise<Parsed<CardRatingSummary[]>> {
  const keys = [...new Set(cardKeys.map((k) => k.trim()).filter(isCardRatingKey))];
  if (keys.length === 0) return { ok: true, value: [] };
  if (keys.length > 50) {
    return { ok: false, error: "Ask for at most 50 cards at once." };
  }

  type AggregateRow = { cardKey: string; ratingCount: number; starsTotal: number };
  const aggregates: AggregateRow[] = await db
    .select({
      cardKey: cardRatings.cardKey,
      ratingCount: sql<number>`count(*)`,
      starsTotal: sql<number>`coalesce(sum(${cardRatings.stars}), 0)`,
    })
    .from(cardRatings)
    .where(inArray(cardRatings.cardKey, keys))
    .groupBy(cardRatings.cardKey);

  const byKey = new Map<string, AggregateRow>(
    aggregates.map((row: AggregateRow) => [row.cardKey, row]),
  );

  const viewerByKey = new Map<string, CardRatingStars>();
  if (userId) {
    const mine = await db
      .select({ cardKey: cardRatings.cardKey, stars: cardRatings.stars })
      .from(cardRatings)
      .where(and(inArray(cardRatings.cardKey, keys), eq(cardRatings.userId, userId)));
    for (const row of mine) {
      if (isCardRatingStars(row.stars)) viewerByKey.set(row.cardKey, row.stars);
    }
  }

  return {
    ok: true,
    value: keys.map((cardKey) => {
      const row = byKey.get(cardKey);
      return summarize(
        cardKey,
        Number(row?.ratingCount ?? 0),
        Number(row?.starsTotal ?? 0),
        viewerByKey.get(cardKey) ?? null,
      );
    }),
  };
}

/**
 * Sets or clears the viewer's 1–3 star rating on a card, then returns the
 * settled aggregate. `stars: null` removes their rating.
 */
export async function setCardRating(
  db: Db,
  {
    cardKey,
    userId,
    stars,
  }: {
    cardKey: string;
    userId: string;
    stars: CardRatingStars | null;
  },
): Promise<Parsed<CardRatingSummary>> {
  if (!isCardRatingKey(cardKey)) {
    return { ok: false, error: "That is not a card rating key." };
  }
  if (stars !== null && !isCardRatingStars(stars)) {
    return { ok: false, error: "Rate the card 1, 2, 3, 4, or 5 stars (or null to clear)." };
  }

  const key = cardKey.trim();
  const now = new Date();

  if (stars === null) {
    await db.delete(cardRatings).where(and(eq(cardRatings.cardKey, key), eq(cardRatings.userId, userId)));
  } else {
    await db
      .insert(cardRatings)
      .values({ cardKey: key, userId, stars, createdAt: now, updatedAt: now })
      .onConflictDoUpdate({
        target: [cardRatings.cardKey, cardRatings.userId],
        set: { stars, updatedAt: now },
      });
  }

  return { ok: true, value: await loadAggregate(db, key, userId) };
}
