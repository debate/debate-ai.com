/**
 * @fileoverview Save a flow as a new REASON document in the signed-in user's
 * files — the request half of **Open flow as doc** (the HTML is built by
 * `round/flow-doc.ts`).
 *
 * Talks to the host app's `POST /api/doc/documents` over HTTP only, as the
 * rest of this package already does (`state/cloudLibraryClient.ts`,
 * `controls/SpeechDocLinkPicker.tsx`).
 *
 * @module round/save-flow-doc
 */

/** Where the host app's REASON document collection is mounted. */
export const DEFAULT_DOCS_URL = "/api/doc/documents"

/** Where a REASON document opens, by row id (the same link Settings uses). */
export function reasonDocHref(id: number): string {
  return `/reason-editor?doc=${id}`
}

export interface SaveFlowDocOptions {
  /** Defaults to {@link DEFAULT_DOCS_URL}. */
  docsUrl?: string
  signal?: AbortSignal
  /** Defaults to the global `fetch`. */
  fetchImpl?: typeof fetch
}

/** A flow saved to the user's files: its row id and the editor link. */
export interface SavedFlowDoc {
  id: number
  href: string
}

/**
 * Saves one flow as a new HTML document in the signed-in user's files.
 * Sends `requireAccount: true`, so a signed-out request answers 401 rather
 * than leaving the flow in the shared signed-out file pool. Throws an
 * `Error` whose message says why on any failure, including a reply without
 * a numeric id.
 */
export async function saveFlowAsDoc(
  doc: { title: string; html: string },
  options: SaveFlowDocOptions = {},
): Promise<SavedFlowDoc> {
  const doFetch = options.fetchImpl ?? fetch
  let response: Response
  try {
    response = await doFetch(options.docsUrl ?? DEFAULT_DOCS_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ title: doc.title, content: doc.html, format: "html", requireAccount: true }),
      signal: options.signal,
    })
  } catch {
    throw new Error("Couldn't save this flow to your files: check your connection and try again.")
  }
  let payload: { id?: unknown; error?: unknown } | null = null
  try {
    payload = (await response.json()) as { id?: unknown; error?: unknown }
  } catch {
    // A non-JSON body adds nothing beyond the status.
  }
  if (response.status === 401) {
    throw new Error("Sign in to save this flow to your files.")
  }
  if (!response.ok) {
    const detail = typeof payload?.error === "string" && payload.error ? `: ${payload.error}` : ""
    throw new Error(`Couldn't save this flow to your files${detail}`)
  }
  const id = payload?.id
  if (typeof id !== "number" || !Number.isSafeInteger(id) || id <= 0) {
    throw new Error("Couldn't save this flow to your files: the server didn't return the new file.")
  }
  return { id, href: reasonDocHref(id) }
}
