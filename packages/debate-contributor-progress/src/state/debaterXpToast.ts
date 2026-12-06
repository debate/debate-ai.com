/**
 * @fileoverview Global +XP toast and claim of pending wiki-partner grants.
 * Mounted once by the app shell next to the Debater Activity listener.
 *
 * @module state/debaterXpToast
 */

import { ACTIVITY_XP, isDebaterActivityKind, type DebaterActivityResult } from "../lib/debater-levels";
import { DEBATER_XP_AWARDED_EVENT, recordDebaterActivity } from "./debaterLevel";

type ToastFn = (message: string) => void;

let toastImpl: ToastFn | null = null;

/** Lets the app shell inject `sonner`'s `toast` without this package depending on it. */
export function setDebaterXpToast(toast: ToastFn | null): void {
  toastImpl = toast;
}

function showXpToast(xpGained: number, label?: string): void {
  if (!toastImpl || xpGained <= 0) return;
  const suffix = label?.trim() ? ` · ${label.trim()}` : "";
  toastImpl(`+${xpGained} XP${suffix}`);
}

/** Listens for XP awards and shows a short +XP toast. Returns cleanup. */
export function installDebaterXpToastListener(): () => void {
  if (typeof window === "undefined") return () => {};
  const onAward = (event: Event) => {
    const result = (event as CustomEvent<DebaterActivityResult>).detail;
    if (!result || typeof result.xpGained !== "number" || result.xpGained <= 0) return;
    const label = result.completedChallenges[0]?.title;
    showXpToast(result.xpGained, label);
  };
  window.addEventListener(DEBATER_XP_AWARDED_EVENT, onAward);
  return () => window.removeEventListener(DEBATER_XP_AWARDED_EVENT, onAward);
}

interface PendingGrant {
  id: string;
  activityKind: string;
  xp: number;
  label: string;
}

/**
 * Fetches claimable wiki-partner grants for the signed-in user, claims them,
 * and records Debater Level XP locally (which fires the toast). Safe to call
 * on focus; no-ops when signed out or the route 401s.
 */
export async function claimPendingDebaterXpGrants(fetchImpl: typeof fetch = fetch): Promise<number> {
  if (typeof window === "undefined") return 0;
  let listed: { grants?: PendingGrant[] };
  try {
    const res = await fetchImpl("/api/debater-level/grants", { credentials: "same-origin" });
    if (!res.ok) return 0;
    listed = (await res.json()) as { grants?: PendingGrant[] };
  } catch {
    return 0;
  }
  const grants = Array.isArray(listed.grants) ? listed.grants : [];
  if (grants.length === 0) return 0;

  let claimed: { claimed?: PendingGrant[] };
  try {
    const res = await fetchImpl("/api/debater-level/grants", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ grantIds: grants.map((g) => g.id) }),
    });
    if (!res.ok) return 0;
    claimed = (await res.json()) as { claimed?: PendingGrant[] };
  } catch {
    return 0;
  }

  const rows = Array.isArray(claimed.claimed) ? claimed.claimed : [];
  let awarded = 0;
  for (const grant of rows) {
    if (!isDebaterActivityKind(grant.activityKind)) continue;
    const unit = ACTIVITY_XP[grant.activityKind] || 1;
    const count = Math.max(1, Math.round(Math.max(1, grant.xp || unit) / unit));
    recordDebaterActivity(grant.activityKind, count);
    awarded += 1;
  }
  return awarded;
}

/** Install toast listener and claim pending grants now + on window focus. */
export function installDebaterXpNotifications(): () => void {
  const stopToast = installDebaterXpToastListener();
  const claim = () => {
    void claimPendingDebaterXpGrants();
  };
  claim();
  if (typeof window === "undefined") return stopToast;
  window.addEventListener("focus", claim);
  return () => {
    stopToast();
    window.removeEventListener("focus", claim);
  };
}
