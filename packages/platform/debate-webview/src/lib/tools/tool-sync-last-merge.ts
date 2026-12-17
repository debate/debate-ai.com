/**
 * @fileoverview The `sessionStorage` mark `useToolRecordSync` writes after a
 * merge that reached the server cleanly (it is what the 10-minute "already
 * reconciled" check reads). A merge that hit server errors leaves the mark
 * alone. The shell document and every dock frame share one per-tab store.
 *
 * @module lib/tools/tool-sync-last-merge
 */

/** `sessionStorage` key holding the epoch ms of the tab's last complete merge. */
export const TOOL_SYNC_HYDRATED_KEY = "toolRecordSyncHydratedAt"
