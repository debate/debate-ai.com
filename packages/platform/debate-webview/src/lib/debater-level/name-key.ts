/**
 * @fileoverview Name keys for Debater Level pending XP grants. Wiki team sync
 * stores one grant per partner under a folded surname (or full name when only
 * one token is known); claim matches any folded token from the signed-in
 * user's display name.
 *
 * @module lib/debater-level/name-key
 */

/** Collapses a display or partner name to a comparable key. */
export function foldDebaterNameKey(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .trim();
}

/**
 * Keys a signed-in user might claim under: each whitespace token plus the
 * full folded name, so "Alex Kim" matches a grant for "Kim" or "AlexKim".
 */
export function claimNameKeysForDisplayName(displayName: string): string[] {
  const tokens = displayName
    .trim()
    .split(/\s+/)
    .map(foldDebaterNameKey)
    .filter(Boolean);
  const full = foldDebaterNameKey(displayName);
  return [...new Set(full ? [...tokens, full] : tokens)];
}

/** Folds a school display name the same way as partner names. */
export function foldSchoolKey(school: string): string {
  return foldDebaterNameKey(school);
}
