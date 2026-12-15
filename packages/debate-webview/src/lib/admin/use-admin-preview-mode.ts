"use client";

import { useSyncExternalStore } from "react";
import { isAdminPreviewMode } from "./preview-stats";

function subscribe(onStoreChange: () => void) {
  window.addEventListener("popstate", onStoreChange);
  return () => window.removeEventListener("popstate", onStoreChange);
}

function getSnapshot() {
  return isAdminPreviewMode(window.location.search);
}

function getServerSnapshot() {
  return false;
}

/**
 * Whether the admin UI is in `?preview=1` demo mode. Re-reads on back/forward
 * navigation; in-app `history.replaceState` that only edits the hash (the
 * admin shell) leaves search params alone, so a remount is not required.
 */
export function useAdminPreviewMode(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
