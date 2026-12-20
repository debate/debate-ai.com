/**
 * @fileoverview Deep links to one saved Argument Tree Outline (`debate-round`'s
 * `state/argumentTrees.ts`, synced to the account as the `argumentTrees`
 * tool-record collection, keyed by `roundId`). Free of browser access, so the
 * app's server-side saved-data list can import it.
 *
 * `ArgumentTreePanel` is the Argument Tree Outline page (`/outline`); the
 * Coach Workspace hub mounts the same panel, but links always go to the
 * outline page.
 *
 * @module state/argumentTreeLinks
 */

/** The Argument Tree Outline page, where `ArgumentTreePanel` lists every saved outline. */
export const ARGUMENT_TREE_PAGE_HREF = "/outline";

/**
 * Query param naming one saved outline (its `roundId`) that
 * `ArgumentTreePanel` outlines and scrolls to. Not `round` (Word Count
 * Rounds) or `roundId` (AI Judge Decision's prefilled round).
 */
export const ARGUMENT_TREE_LINK_PARAM = "outlineRound";

/** Longest round id a link carries — the same cap as a flow summary's round id. */
export const ARGUMENT_TREE_LINK_ID_MAX = 200;

/**
 * A usable round id from an untrusted value: a string, trimmed, non-blank, at
 * most {@link ARGUMENT_TREE_LINK_ID_MAX} characters and free of control
 * characters; otherwise `null`.
 */
export function parseArgumentTreeLinkId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const id = value.trim();
  if (!id || id.length > ARGUMENT_TREE_LINK_ID_MAX || hasControlCharacter(id)) return null;
  return id;
}

function hasControlCharacter(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

/**
 * Deep link to one saved outline: `/outline?outlineRound=<roundId>`. The
 * account keeps an outline as a `saved_tool_records` row whose `client_id` is
 * its `roundId`, so Settings → Saved data → **Argument Tree Outline** →
 * **Manage** can link a row straight to it on any device.
 */
export function buildArgumentTreeOpenHref(roundId: string): string {
  return `${ARGUMENT_TREE_PAGE_HREF}?${ARGUMENT_TREE_LINK_PARAM}=${encodeURIComponent(roundId)}`;
}
