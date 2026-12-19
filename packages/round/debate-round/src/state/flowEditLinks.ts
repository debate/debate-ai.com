/**
 * @fileoverview Deep links to one logged Flow Edit Log entry
 * (`state/flowEdits.ts`, synced to the account as the `flowEdits`
 * tool-record collection). Free of browser access, so the app's server-side
 * saved-data list can import it.
 *
 * `FlowEditLogPanel` is mounted on the Coaching page's Coach Workspace tab,
 * Flow stage (`components/coach/CoachHub.tsx` in `debate-webview`), so the
 * link targets that stage and the panel's hub anchor. Settings → Saved data
 * → **Flow Edit Log** → **Manage** uses it for an entry whose `flowId` it
 * can't open on `/debate`.
 *
 * @module state/flowEditLinks
 */

/** The Coach Workspace's Flow stage, where `FlowEditLogPanel` is mounted. */
export const FLOW_EDITS_PAGE_HREF = "/research?section=workspace&stage=flow";

/**
 * Element id of the hub anchor wrapping the panel on that stage
 * (`panelAnchor("Flow Edit Log")` in `debate-webview`'s `hubs/hub-sections.ts`).
 */
export const FLOW_EDIT_LOG_PANEL_ANCHOR = "panel-flow-edit-log";

/** Query param naming the logged edit (its `id`) the panel outlines and scrolls to. */
export const FLOW_EDIT_LINK_PARAM = "flowEdit";

/** Longest edit id a link accepts; ids are generated (`edit-<ms>-<rand>`) and much shorter. */
export const FLOW_EDIT_ID_MAX = 200;

/**
 * A usable edit id: a string, trimmed, non-empty, at most
 * {@link FLOW_EDIT_ID_MAX} characters and free of control characters.
 *
 * @returns The trimmed id, or `null` when `value` isn't one.
 */
export function parseFlowEditLinkId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const id = value.trim();
  if (!id || id.length > FLOW_EDIT_ID_MAX || hasControlCharacter(id)) return null;
  return id;
}

/** True when `value` holds a C0 control character or DEL. */
function hasControlCharacter(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

/**
 * Deep link to one logged edit:
 * `/research?section=workspace&stage=flow&flowEdit=<id>#panel-flow-edit-log`.
 * The account stores an edit as a `saved_tool_records` row whose `client_id`
 * is its `id`, so the link resolves on any device the edit syncs to.
 */
export function buildFlowEditOpenHref(editId: string): string {
  return `${FLOW_EDITS_PAGE_HREF}&${FLOW_EDIT_LINK_PARAM}=${encodeURIComponent(editId)}#${FLOW_EDIT_LOG_PANEL_ANCHOR}`;
}
