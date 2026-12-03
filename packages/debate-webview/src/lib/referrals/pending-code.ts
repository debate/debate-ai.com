/**
 * @fileoverview Holds a `?ref=` code across the sign-up flow.
 *
 * Landing with `/?ref=CODE` (or `/invite/CODE`) stores the code in
 * `localStorage` (with an in-memory fallback when storage is blocked). Once
 * the reader signs in, `ReferralClaimer` posts it to `/api/referrals/claim`
 * and clears the pending value.
 */

const STORAGE_KEY = "debate-ai.referral.pending-code";

/** Survives the tab when `localStorage` is unavailable (private mode, Node tests). */
let memoryCode: string | null = null;

/** Normalize a raw code the same way the API does (A–Z / 0–9). */
export function normalizeReferralCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** Persist a code until claim succeeds (or the reader clears it). */
export function savePendingReferralCode(raw: string): void {
  const code = normalizeReferralCode(raw);
  if (code.length < 4) return;
  memoryCode = code;
  try {
    localStorage.setItem(STORAGE_KEY, code);
  } catch {
    // Private mode / blocked storage — memory holds it for this document.
  }
}

export function readPendingReferralCode(): string | null {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    if (value) return normalizeReferralCode(value);
  } catch {
    // fall through to memory
  }
  return memoryCode;
}

export function clearPendingReferralCode(): void {
  memoryCode = null;
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

/**
 * Pulls `ref` from the current URL (query or `/invite/:code`) and stores it.
 * Returns the code when one was found.
 */
export function captureReferralCodeFromLocation(
  search = typeof window !== "undefined" ? window.location.search : "",
  pathname = typeof window !== "undefined" ? window.location.pathname : "",
): string | null {
  const fromQuery = new URLSearchParams(search).get("ref");
  if (fromQuery) {
    savePendingReferralCode(fromQuery);
    return normalizeReferralCode(fromQuery);
  }
  const invite = pathname.match(/^\/invite\/([A-Za-z0-9_-]+)/);
  if (invite?.[1]) {
    savePendingReferralCode(invite[1]);
    return normalizeReferralCode(invite[1]);
  }
  return null;
}
