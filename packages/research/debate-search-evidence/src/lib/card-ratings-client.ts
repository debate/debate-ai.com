/**
 * @fileoverview Browser client for `/api/card-ratings` — 1–3 star ratings on
 * corpus cards (research quote view) and content-fingerprint keys (editor).
 *
 * @module lib/card-ratings-client
 */

/** Valid star values; 5 is the top rating. */
export type CardRatingStars = 1 | 2 | 3 | 4 | 5;

/** Aggregate + the viewer's own stars for one card. */
export interface CardRatingSummary {
  cardKey: string;
  ratingCount: number;
  starsTotal: number;
  averageStars: number | null;
  viewerStars: CardRatingStars | null;
}

const DEFAULT_BASE = "/api/card-ratings";

export interface CardRatingsClientOptions {
  basePath?: string;
  fetchImpl?: typeof fetch;
}

async function errorFrom(response: Response, fallback: string): Promise<Error> {
  try {
    const payload = (await response.json()) as { error?: unknown };
    if (typeof payload?.error === "string" && payload.error.length > 0) {
      return new Error(payload.error);
    }
  } catch {
    // non-JSON body
  }
  return new Error(fallback);
}

/** Rating key for a corpus / search card id. */
export function corpusCardRatingKey(cardId: number): string {
  return `card:${cardId}`;
}

/** Loads the aggregate (and viewer stars when signed in) for one card key. */
export async function fetchCardRating(
  cardKey: string,
  options: CardRatingsClientOptions = {},
): Promise<CardRatingSummary> {
  const base = options.basePath ?? DEFAULT_BASE;
  const fetchImpl = options.fetchImpl ?? fetch;
  const res = await fetchImpl(`${base}?key=${encodeURIComponent(cardKey)}`);
  if (!res.ok) throw await errorFrom(res, "Could not load card ratings.");
  return (await res.json()) as CardRatingSummary;
}

/**
 * Sets or clears the viewer's rating. `stars: null` removes it.
 * Throws with a reader-facing message (including the 401 sign-in prompt).
 */
export async function setCardRating(
  cardKey: string,
  stars: CardRatingStars | null,
  options: CardRatingsClientOptions = {},
): Promise<CardRatingSummary> {
  const base = options.basePath ?? DEFAULT_BASE;
  const fetchImpl = options.fetchImpl ?? fetch;
  const res = await fetchImpl(base, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ cardKey, stars }),
  });
  if (!res.ok) throw await errorFrom(res, "Could not save your rating.");
  return (await res.json()) as CardRatingSummary;
}

/** Short label for the aggregate, matching forum-like count patterns. */
export function formatCardRatingCount(ratingCount: number): string {
  if (ratingCount <= 0) return "No ratings yet";
  if (ratingCount === 1) return "1 person rated";
  return `${ratingCount} people rated`;
}
