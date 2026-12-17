/**
 * @fileoverview Holds a `?ref=` code across the sign-up / upgrade flow.
 *
 * Landing with `/?ref=CODE` (or `/invite/CODE`) stores the code in
 * `localStorage` (with an in-memory fallback when storage is blocked). Once
 * the reader signs in, `ReferralClaimer` posts it to `/api/referrals/claim`
 * and clears the pending value. Invite *awareness* stays so they can still
 * upgrade to Pro later (and the subscription dialog can remind them).
 */

const STORAGE_KEY = "debate-ai.referral.pending-code";
const AWARENESS_KEY = "debate-ai.referral.invite-aware";
const MODAL_SHOWN_KEY = "debate-ai.referral.invite-modal-shown-for";

/** Survives the tab when `localStorage` is unavailable (private mode, Node tests). */
let memoryCode: string | null = null;
let memoryAwareness: string | null = null;
let memoryModalShownFor: string | null = null;

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private mode / blocked storage — memory holds it for this document.
  }
}

function removeStorage(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

/** Normalize a raw code the same way the API does (A–Z / 0–9). */
export function normalizeReferralCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** Persist a code until claim succeeds (or the reader clears it). */
export function savePendingReferralCode(raw: string): void {
  const code = normalizeReferralCode(raw);
  if (code.length < 4) return;
  memoryCode = code;
  writeStorage(STORAGE_KEY, code);
  saveReferralInviteAwareness(code);
}

export function readPendingReferralCode(): string | null {
  const value = readStorage(STORAGE_KEY);
  if (value) return normalizeReferralCode(value);
  return memoryCode;
}

export function clearPendingReferralCode(): void {
  memoryCode = null;
  removeStorage(STORAGE_KEY);
}

/**
 * Remembers that this browser received a referral invite, even after the
 * pending code is claimed. Cleared when the welcome bonus lands (or tests).
 */
export function saveReferralInviteAwareness(raw: string): void {
  const code = normalizeReferralCode(raw);
  if (code.length < 4) return;
  memoryAwareness = code;
  writeStorage(AWARENESS_KEY, code);
}

export function readReferralInviteAwareness(): string | null {
  const value = readStorage(AWARENESS_KEY);
  if (value) return normalizeReferralCode(value);
  return memoryAwareness;
}

export function clearReferralInviteAwareness(): void {
  memoryAwareness = null;
  memoryModalShownFor = null;
  removeStorage(AWARENESS_KEY);
  removeStorage(MODAL_SHOWN_KEY);
}

/** Whether the invite modal already opened for this code on this browser. */
export function wasReferralInviteModalShown(code: string): boolean {
  const normalized = normalizeReferralCode(code);
  if (!normalized) return false;
  const value = readStorage(MODAL_SHOWN_KEY);
  if (value) return normalizeReferralCode(value) === normalized;
  return memoryModalShownFor === normalized;
}

/** Records that the invite modal opened for this code (do not re-open). */
export function markReferralInviteModalShown(code: string): void {
  const normalized = normalizeReferralCode(code);
  if (normalized.length < 4) return;
  memoryModalShownFor = normalized;
  writeStorage(MODAL_SHOWN_KEY, normalized);
}

/**
 * Pulls `ref` from the current URL (query or `/invite/:code`) and stores it.
 * Returns the code when one was found.
 */
export function captureReferralCodeFromLocation(
  search = typeof window !== "undefined" ? window.location.search : "",
  pathname = typeof window !== "undefined" ? window.location.pathname : "",
): string | null {
  const fromQuery = new URLSearchParams(search ?? "").get("ref");
  if (fromQuery) {
    savePendingReferralCode(fromQuery);
    return normalizeReferralCode(fromQuery);
  }
  const invite = typeof pathname === "string" ? pathname.match(/^\/invite\/([A-Za-z0-9_-]+)/) : null;
  if (invite?.[1]) {
    savePendingReferralCode(invite[1]);
    return normalizeReferralCode(invite[1]);
  }
  return null;
}
