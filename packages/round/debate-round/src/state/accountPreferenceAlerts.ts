/**
 * @fileoverview Says so when a theme, light/dark mode or font picked in a menu
 * didn't reach the account. The menus have no room for a message of their own
 * (most close on a pick), so it is a toast. `UserSettingsPanel` shows the same
 * failure beside its form instead.
 *
 * @module state/accountPreferenceAlerts
 */

import { toast } from "sonner";
import {
  hasReadPreferenceAccount,
  isPreferenceSaveRetried,
  onAccountPreferencesSettled,
  retryAccountPreferences,
} from "./accountPreferences";

const ALERT_DURATION_MS = 10_000;

const SIGNED_OUT_MESSAGE =
  "Couldn't save your appearance to your account because you're signed out. Sign in again to save it.";

/** The alert on screen. Each one gets a new id: sonner drops a toast re-shown while it is closing. */
let shownId: string | number | undefined;

function dismissAlert(): void {
  if (shownId !== undefined) toast.dismiss(shownId);
  shownId = undefined;
}

function show(message: string, retryable: boolean): void {
  // The same listener again is a no-op.
  onAccountPreferencesSettled(dismissAlert);
  dismissAlert();
  shownId = toast.error(message, {
    duration: ALERT_DURATION_MS,
    // An open menu switches pointer events off for the rest of the page.
    style: { pointerEvents: "auto" },
    ...(retryable ? { action: { label: "Try again", onClick: () => void retry() } } : {}),
  });
}

function describeFailure(error: unknown): string {
  if ((error as { status?: unknown } | null)?.status === 401) return SIGNED_OUT_MESSAGE;
  if (isPreferenceSaveRetried(error)) {
    return "Couldn't save your appearance to your account. Your choice is kept in this browser and will be sent again.";
  }
  const reason = error instanceof Error && error.message ? ` ${error.message}` : "";
  return `Your account didn't accept that appearance choice.${reason}`;
}

async function retry(): Promise<void> {
  try {
    const outcome = await retryAccountPreferences();
    if (outcome === "signed-out") show(SIGNED_OUT_MESSAGE, true);
    else if (outcome === "sent") toast.success("Your appearance is saved to your account.");
  } catch (error) {
    show(describeFailure(error), isPreferenceSaveRetried(error));
  }
}

/**
 * Reports a failed `saveAccountPreferences` from a menu. Quiet until an account
 * has answered on this page: before that, the reader may well be a guest who is
 * offline, with no account to save to.
 */
export function alertPreferenceSaveFailure(error: unknown): void {
  if (!hasReadPreferenceAccount()) return;
  show(describeFailure(error), isPreferenceSaveRetried(error));
}
