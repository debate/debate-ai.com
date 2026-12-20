/**
 * @fileoverview Stable keys for {@link cardRatings}: corpus ids and content
 * fingerprints for editor cards that have no corpus id.
 *
 * @module lib/card-ratings/keys
 */

/** Prefix for a key that names a `debate_cards` row. */
export const CORPUS_CARD_RATING_KEY_PREFIX = "card:";

/** Prefix for a SHA-256 content fingerprint key. */
export const FINGERPRINT_CARD_RATING_KEY_PREFIX = "fp:";

/** Longest accepted `card_key` (prefix + 64 hex chars, with headroom). */
export const MAX_CARD_RATING_KEY_LENGTH = 80;

/** Valid star values: 1 (lowest) through 5 (top). */
export const CARD_RATING_STARS = [1, 2, 3, 4, 5] as const;
export type CardRatingStars = (typeof CARD_RATING_STARS)[number];

/** The rating key for a corpus card id. */
export function corpusCardRatingKey(cardId: number): string {
  return `${CORPUS_CARD_RATING_KEY_PREFIX}${cardId}`;
}

/** Parses a corpus key into its numeric id, or null. */
export function parseCorpusCardRatingKey(cardKey: string): number | null {
  if (!cardKey.startsWith(CORPUS_CARD_RATING_KEY_PREFIX)) return null;
  const id = Number(cardKey.slice(CORPUS_CARD_RATING_KEY_PREFIX.length));
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

/** Whitespace-insensitive form hashed for a content fingerprint. */
export function normalizeCardRatingText(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/**
 * Material hashed for an editor / freeform card: tag, cite, then the
 * highlighted (or underlined, or full) body so lightly edited wrappers still
 * share a key while distinct cards do not.
 */
export function cardRatingFingerprintMaterial(parts: {
  tag: string;
  cite: string;
  body: string;
  highlighted?: string;
  underlined?: string;
}): string {
  const spoken =
    normalizeCardRatingText(parts.highlighted ?? "") ||
    normalizeCardRatingText(parts.underlined ?? "") ||
    normalizeCardRatingText(parts.body);
  return [normalizeCardRatingText(parts.tag), normalizeCardRatingText(parts.cite), spoken].join("\n");
}

/** Hex SHA-256 of normalized text (same shape as card-AI cache keys). */
export async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(normalizeCardRatingText(text));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Content-fingerprint rating key for card text that has no corpus id. */
export async function fingerprintCardRatingKey(material: string): Promise<string> {
  return `${FINGERPRINT_CARD_RATING_KEY_PREFIX}${await sha256Hex(material)}`;
}

/** Whether `stars` is a allowed 1–5 rating. */
export function isCardRatingStars(stars: unknown): stars is CardRatingStars {
  return stars === 1 || stars === 2 || stars === 3 || stars === 4 || stars === 5;
}

/**
 * Whether `cardKey` is a well-formed rating key (corpus or fingerprint).
 * Rejects empty, oversized, or unknown-prefix values so a typo never creates
 * an orphan aggregate.
 */
export function isCardRatingKey(cardKey: unknown): cardKey is string {
  if (typeof cardKey !== "string") return false;
  const key = cardKey.trim();
  if (!key || key.length > MAX_CARD_RATING_KEY_LENGTH) return false;
  if (key.startsWith(CORPUS_CARD_RATING_KEY_PREFIX)) {
    return parseCorpusCardRatingKey(key) !== null;
  }
  if (key.startsWith(FINGERPRINT_CARD_RATING_KEY_PREFIX)) {
    const hex = key.slice(FINGERPRINT_CARD_RATING_KEY_PREFIX.length);
    return /^[a-f0-9]{64}$/i.test(hex);
  }
  return false;
}
