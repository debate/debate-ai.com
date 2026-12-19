/**
 * @fileoverview Deep links to one saved prep note (`state/prepNotes.ts`,
 * synced to the account as the `prepNotes` tool-record collection). Free of
 * browser access, so the app's server-side saved-data list can import it.
 *
 * `PrepNotesPanel` is mounted on the Coaching page's Coach Workspace tab,
 * Prep stage (`components/coach/CoachHub.tsx` in `debate-webview`), so the
 * link targets that stage and the panel's hub anchor. Settings → Saved data
 * → **Prep Notes** → **Manage** uses it for a note it can't open on a flow
 * or a round summary.
 *
 * @module state/prepNoteLinks
 */

/** The Coach Workspace's Prep stage, where `PrepNotesPanel` is mounted. */
export const PREP_NOTES_PAGE_HREF = "/research?section=workspace&stage=prep";

/**
 * Element id of the hub anchor wrapping the panel on that stage
 * (`panelAnchor("Prep Notes")` in `debate-webview`'s `hubs/hub-sections.ts`).
 */
export const PREP_NOTES_PANEL_ANCHOR = "panel-prep-notes";

/** Query param naming the prep note (its `id`) the panel outlines and scrolls to. */
export const PREP_NOTE_LINK_PARAM = "prepNote";

/** Longest prep note id a link accepts; ids are generated and much shorter. */
export const PREP_NOTE_ID_MAX = 200;

/**
 * A usable prep note id: a string, trimmed, non-empty, at most
 * {@link PREP_NOTE_ID_MAX} characters and free of control characters.
 *
 * @returns The trimmed id, or `null` when `value` isn't one.
 */
export function parsePrepNoteLinkId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const id = value.trim();
  if (!id || id.length > PREP_NOTE_ID_MAX || hasControlCharacter(id)) return null;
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
 * Deep link to one prep note:
 * `/research?section=workspace&stage=prep&prepNote=<id>#panel-prep-notes`.
 * The account stores a note as a `saved_tool_records` row whose `client_id`
 * is its `id`, so the link resolves on any device the note syncs to.
 */
export function buildPrepNoteOpenHref(noteId: string): string {
  return `${PREP_NOTES_PAGE_HREF}&${PREP_NOTE_LINK_PARAM}=${encodeURIComponent(noteId)}#${PREP_NOTES_PANEL_ANCHOR}`;
}
