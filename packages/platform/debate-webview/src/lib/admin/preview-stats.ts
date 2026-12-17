/**
 * Admin demo preview mode (`?preview=1` on any `/admin` URL).
 *
 * Real account rows and API payloads stay untouched. Only the summary tiles
 * (and the nav user-count badge) are rewritten for screenshots / demos so the
 * headline numbers land in the high thousands and stay stable across refresh.
 *
 * Transform (deterministic, no randomness):
 *   displayed = round(real * PREVIEW_SCALE + PREVIEW_OFFSET)
 * with a floor of PREVIEW_FLOOR so empty / near-empty tenants still look
 * populated. Keys are treated identically — proportional relationships between
 * tiles survive the boost.
 */

export const ADMIN_PREVIEW_QUERY = "preview";
export const ADMIN_PREVIEW_VALUE = "1";

/** Multiplier applied to each real aggregate. */
export const PREVIEW_SCALE = 23;
/** Fixed offset so small real counts still read as thousands. */
export const PREVIEW_OFFSET = 2_847;
/** Minimum displayed value while preview mode is on. */
export const PREVIEW_FLOOR = 1_000;

/** True when the current URL carries `preview=1`. */
export function isAdminPreviewMode(
  search: string = typeof window !== "undefined" ? window.location.search : "",
): boolean {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  return params.get(ADMIN_PREVIEW_QUERY) === ADMIN_PREVIEW_VALUE;
}

/**
 * Boost one aggregate for preview display. Pass through unchanged when preview
 * is off. Non-finite / negative inputs collapse to the floor in preview mode.
 */
export function boostPreviewStat(value: number, preview = isAdminPreviewMode()): number {
  if (!preview) return value;
  if (!Number.isFinite(value) || value < 0) return PREVIEW_FLOOR;
  return Math.max(Math.round(value * PREVIEW_SCALE + PREVIEW_OFFSET), PREVIEW_FLOOR);
}

/** Map every numeric total through {@link boostPreviewStat}. */
export function boostPreviewTotals(
  totals: Record<string, number>,
  preview = isAdminPreviewMode(),
): Record<string, number> {
  if (!preview) return totals;
  return Object.fromEntries(
    Object.entries(totals).map(([key, value]) => [key, boostPreviewStat(value, true)]),
  );
}
