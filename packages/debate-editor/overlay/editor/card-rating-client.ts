/**
 * @fileoverview Browser client for `/api/card-ratings` used by the card hover
 * star button. Keys editor cards by a content fingerprint (`fp:<sha256>`) so
 * the same card text shares one aggregate across documents.
 *
 * @module editor/card-rating-client
 */

export type CardRatingStars = 1 | 2 | 3;

export interface CardRatingSummary {
  cardKey: string;
  ratingCount: number;
  starsTotal: number;
  averageStars: number | null;
  viewerStars: CardRatingStars | null;
}

const DEFAULT_ENDPOINT = '/api/card-ratings';

function normalize(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** Material hashed for an editor card without a corpus id. */
export function cardRatingFingerprintMaterial(parts: {
  tag: string;
  cite: string;
  body: string;
  highlighted?: string;
  underlined?: string;
}): string {
  const spoken =
    normalize(parts.highlighted ?? '') || normalize(parts.underlined ?? '') || normalize(parts.body);
  return [normalize(parts.tag), normalize(parts.cite), spoken].join('\n');
}

async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(normalize(text));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Content-fingerprint rating key for a hovered editor card. */
export async function fingerprintCardRatingKey(material: string): Promise<string> {
  return `fp:${await sha256Hex(material)}`;
}

async function errorFrom(res: Response, fallback: string): Promise<Error> {
  try {
    const payload = (await res.json()) as { error?: unknown };
    if (typeof payload?.error === 'string' && payload.error) return new Error(payload.error);
  } catch {
    // ignore
  }
  return new Error(fallback);
}

/** Loads the aggregate for `cardKey`. */
export async function fetchCardRating(
  cardKey: string,
  endpoint = DEFAULT_ENDPOINT,
): Promise<CardRatingSummary> {
  const res = await fetch(`${endpoint}?key=${encodeURIComponent(cardKey)}`);
  if (!res.ok) throw await errorFrom(res, 'Could not load card ratings.');
  return (await res.json()) as CardRatingSummary;
}

/** Sets or clears the viewer's 1–3 star rating (`null` clears). */
export async function setCardRating(
  cardKey: string,
  stars: CardRatingStars | null,
  endpoint = DEFAULT_ENDPOINT,
): Promise<CardRatingSummary> {
  const res = await fetch(endpoint, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ cardKey, stars }),
  });
  if (!res.ok) throw await errorFrom(res, 'Could not save your rating.');
  return (await res.json()) as CardRatingSummary;
}

/** Cycles none → 1 → 2 → 3 → none. */
export function nextCardRatingStars(current: CardRatingStars | null): CardRatingStars | null {
  if (current == null) return 1;
  if (current === 1) return 2;
  if (current === 2) return 3;
  return null;
}

/** Compact label for the hover button title. */
export function formatHoverRatingLabel(summary: Pick<CardRatingSummary, 'ratingCount' | 'viewerStars'>): string {
  const yours = summary.viewerStars != null ? `Your rating: ${summary.viewerStars}★. ` : '';
  const people =
    summary.ratingCount <= 0
      ? 'No ratings yet'
      : summary.ratingCount === 1
        ? '1 person rated'
        : `${summary.ratingCount} people rated`;
  return `${yours}${people}. Click to cycle 1–3 stars.`;
}
