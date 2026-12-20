/**
 * @fileoverview Deep links to one saved Flow-in-Speech annotation
 * (`state/flowAnnotations.ts`, synced to the account as the `flowAnnotations`
 * tool-record collection, keyed by its `id`). Free of browser access, so the
 * app's server-side saved-data list can import it.
 *
 * `FlowAnnotationsPanel` is the Flow-in-Speech Annotations page
 * (`/annotations`).
 *
 * @module state/flowAnnotationLinks
 */

/** The Flow-in-Speech Annotations page, where `FlowAnnotationsPanel` lists every saved annotation. */
export const FLOW_ANNOTATIONS_PAGE_HREF = "/annotations";

/** Query param naming one saved annotation (its `id`) that `FlowAnnotationsPanel` outlines and scrolls to. */
export const FLOW_ANNOTATION_LINK_PARAM = "annotation";

/** Longest annotation id a link carries — the same cap as the other record links. */
export const FLOW_ANNOTATION_LINK_ID_MAX = 200;

/**
 * A usable annotation id from an untrusted value: a string, trimmed,
 * non-blank, at most {@link FLOW_ANNOTATION_LINK_ID_MAX} characters and free
 * of control characters; otherwise `null`.
 */
export function parseFlowAnnotationLinkId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const id = value.trim();
  if (!id || id.length > FLOW_ANNOTATION_LINK_ID_MAX || hasControlCharacter(id)) return null;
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
 * Deep link to one saved annotation: `/annotations?annotation=<id>`. The
 * account keeps an annotation as a `saved_tool_records` row whose
 * `client_id` is its `id`, so Settings → Saved data → **Flow Annotations** →
 * **Manage** can link a row straight to it on any device.
 */
export function buildFlowAnnotationOpenHref(id: string): string {
  return `${FLOW_ANNOTATIONS_PAGE_HREF}?${FLOW_ANNOTATION_LINK_PARAM}=${encodeURIComponent(id)}`;
}
