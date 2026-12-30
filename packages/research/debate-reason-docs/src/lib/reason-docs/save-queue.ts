/**
 * The cloud-save queue behind the REASON docs provider.
 *
 * Every edit in Debate Editor's embed — title or body, on `/reason-editor` or
 * any sidebar route — reaches D1 through here (`PUT /api/doc/documents/:id`).
 * Which makes "did it actually get there?" this module's whole job, and the
 * reason the debounce isn't just a `setTimeout` in the provider anymore:
 *
 *  - **One timer per document, not one for the app.** A single shared timer
 *    meant the next `queue()` call cancelled whatever was still waiting —
 *    so renaming a file and then typing in another one silently dropped the
 *    rename, and switching documents inside the debounce window dropped the
 *    edits to the one you left. Each document now waits on its own timer and
 *    its own merged patch.
 *  - **Nothing is dropped on the way out.** `flushAll` (wired to `pagehide`
 *    and to the tab going hidden) sends what is still waiting with
 *    `keepalive`, so closing the tab mid-sentence doesn't lose the sentence.
 *  - **A failed write stays queued.** Network blips and 5xx retry with
 *    backoff instead of vanishing; the patch is merged back in front of any
 *    newer edit, so a retry never resurrects stale content over fresh.
 *  - **Failure is visible.** `onStateChange` reports what is unsaved and
 *    what is failing, so the editor can say so rather than showing a
 *    "Saving…" that never resolves.
 *  - **A refusal is not retried.** A 400 (a move into a folder that isn't
 *    yours, or into the file's own sub-folder), 403 (not your file) or 404
 *    (the row is gone) will answer the same way every time, so the queue
 *    drops the refused fields at once and tells `onRejected` instead of
 *    burning its attempts on it. A refused patch that also carried a title
 *    or body edit loses only its `parentId`: the server validates the move
 *    first and writes nothing on a 400, so the rest is sent again on its own
 *    rather than being thrown away with the move.
 *  - **Another device's text isn't lost.** A body edit is sent with the
 *    versions it may be based on (`content-version.ts`): the text the file was
 *    opened with, then whatever this queue last saved. When the account holds
 *    anything else, the server keeps that as a second file, which `onSaved`
 *    passes on.
 *  - **An unsent body outlives the tab.** `onUnsent` reports a body edit whose
 *    save failed, or that the closing page can't send, so the caller can keep
 *    it on the device and hand it back to {@link DocumentSaveQueue.resume} on
 *    the next visit. `onSending` does the same job for renames and moves: the
 *    caller keeps those as they are made, and learns here which ones the
 *    account may hold without having said so.
 *
 * Injectable `send`/timer hooks keep it unit-testable without a DOM or a
 * server (see `__tests__/save-queue.test.ts`).
 */

import type { ReasonDocument } from "../../docs/types"
import { contentVersion, MAX_BASE_VERSIONS } from "./content-version"

export interface DocumentPatch {
  title?: string
  content?: string
  parentId?: number | null
}

export interface SaveQueueState {
  /** Document ids with edits not yet acknowledged by the server. */
  pendingIds: number[]
  /** True while at least one write is in flight. */
  saving: boolean
  /** Document ids whose last write attempt failed and is being retried. */
  failedIds: number[]
}

/** What one write's response says. `status` is the HTTP status when there
 *  was a response; `error` the server's `{ error }` message, if any. */
export interface SendResult {
  ok: boolean
  status?: number
  error?: string
  /** The file the server made to keep another device's text, if it did. */
  otherVersion?: ReasonDocument
}

/** A write the server refused for good (see `isRefusal`). */
export interface SaveRejection {
  id: number
  /** The fields dropped from the queue because of the refusal. */
  patch: DocumentPatch
  status: number
  error?: string
}

/** HTTP statuses a retry can't change: a bad request, someone else's
 *  document, or one that no longer exists. A 401 is not one — signing in
 *  again makes the same write succeed — and neither is a 408, 429 or 5xx. */
export function isRefusal(status: number | undefined): status is number {
  return status === 400 || status === 403 || status === 404
}

export interface SaveQueueOptions {
  /** Debounce before a document's merged patch is sent. */
  delayMs?: number
  /** Attempts per patch before it is left queued for the next edit/flush. */
  maxAttempts?: number
  /** Base delay for retry backoff (doubled per attempt). */
  retryDelayMs?: number
  /** Performs one write. Defaults to `PUT /api/doc/documents/:id`.
   *  `baseVersions` comes with a body edit whose starting text is known. */
  send?: (id: number, patch: DocumentPatch, init: RequestInit, baseVersions?: readonly string[]) => Promise<SendResult>
  /** Notified whenever the pending/saving/failed picture changes. */
  onStateChange?: (state: SaveQueueState) => void
  /** Notified when the server refuses a write for good, with the fields the
   *  queue dropped — so the caller can undo an optimistic change. */
  onRejected?: (rejection: SaveRejection) => void
  /** Notified after a write succeeds, with the fields it saved and, when the
   *  file had been changed elsewhere, the file that text was kept as. */
  onSaved?: (id: number, patch: DocumentPatch, otherVersion?: ReasonDocument) => void
  /** Notified just before a write goes out, with the fields it carries. */
  onSending?: (id: number, patch: DocumentPatch) => void
  /** Notified with a body edit the account may never get from this tab: its
   *  save failed, or the page is going away and can't send it. Only called
   *  when the text it was based on is known. `closing` is set when the page
   *  may be gone right after the call, so only synchronous work is safe. */
  onUnsent?: (id: number, content: string, baseVersions: readonly string[], closing: boolean) => void
}

/** Browsers refuse a `keepalive` request with a larger body than this. */
const KEEPALIVE_MAX_BYTES = 64 * 1024

/** Whether a page that is going away can still send this save. */
function canSendOnClose(patch: DocumentPatch, baseVersions: readonly string[]): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return false
  return new TextEncoder().encode(JSON.stringify({ ...patch, baseVersions })).length < KEEPALIVE_MAX_BYTES
}

const DEFAULT_DELAY_MS = 800
const DEFAULT_MAX_ATTEMPTS = 4
const DEFAULT_RETRY_DELAY_MS = 1000

async function defaultSend(
  id: number,
  patch: DocumentPatch,
  init: RequestInit,
  baseVersions?: readonly string[],
): Promise<SendResult> {
  const res = await fetch(`/api/doc/documents/${id}`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(baseVersions ? { ...patch, baseVersions } : patch),
    ...init,
  })
  if (res.ok && res.headers.get("x-other-version")) {
    try {
      const { otherVersion } = (await res.json()) as { otherVersion?: ReasonDocument }
      if (typeof otherVersion?.id === "number") return { ok: true, status: res.status, otherVersion }
    } catch {
      // Saved all the same; the kept file shows up on the next load.
    }
  }
  if (res.ok || !isRefusal(res.status)) return { ok: res.ok, status: res.status }
  let error: string | undefined
  try {
    const data = (await res.json()) as { error?: unknown }
    if (typeof data?.error === "string" && data.error.trim()) error = data.error.trim()
  } catch {
    // No JSON body: the status alone says enough.
  }
  return { ok: false, status: res.status, error }
}

interface Entry {
  patch: DocumentPatch
  timer: ReturnType<typeof setTimeout> | null
  inFlight: boolean
  attempts: number
}

export class DocumentSaveQueue {
  private readonly entries = new Map<number, Entry>()
  /** Per document, the texts the account may hold that this tab knows about:
   *  the last confirmed one, then any sent without an answer yet. */
  private readonly baseVersions = new Map<number, string[]>()
  /** Documents whose text was reported through `onUnsent`, or came back from an
   *  earlier visit, and that no save has confirmed since. */
  private readonly reported = new Set<number>()
  /** Documents being deleted: their edits wait (see {@link hold}). */
  private readonly held = new Set<number>()
  private readonly delayMs: number
  private readonly maxAttempts: number
  private readonly retryDelayMs: number
  private readonly send: NonNullable<SaveQueueOptions["send"]>
  private readonly onStateChange: SaveQueueOptions["onStateChange"]
  private readonly onRejected: SaveQueueOptions["onRejected"]
  private readonly onSaved: SaveQueueOptions["onSaved"]
  private readonly onUnsent: SaveQueueOptions["onUnsent"]
  private readonly onSending: SaveQueueOptions["onSending"]

  constructor(options: SaveQueueOptions = {}) {
    this.delayMs = options.delayMs ?? DEFAULT_DELAY_MS
    this.maxAttempts = options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS
    this.retryDelayMs = options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS
    this.send = options.send ?? defaultSend
    this.onStateChange = options.onStateChange
    this.onRejected = options.onRejected
    this.onSaved = options.onSaved
    this.onUnsent = options.onUnsent
    this.onSending = options.onSending
  }

  /** Queue a patch for `id`, merging it into anything already waiting, and
   *  (re)start that document's debounce. Fields not in `patch` are left as
   *  whatever the queue already held — a title edit never clears a pending
   *  body edit. */
  queue(id: number, patch: DocumentPatch): void {
    const entry = this.entryFor(id)
    entry.patch = { ...entry.patch, ...patch }
    // A fresh edit supersedes the failure that was being retried.
    entry.attempts = 0
    if (entry.timer) clearTimeout(entry.timer)
    entry.timer = setTimeout(() => {
      entry.timer = null
      void this.write(id)
    }, this.delayMs)
    this.publish()
  }

  /** Whether an edit to `field` of `id` is queued or on its way. */
  isWaiting(id: number, field: keyof DocumentPatch): boolean {
    return this.entries.get(id)?.patch[field] !== undefined
  }

  /** Record the stored text `id`'s first edit starts from. Later calls do
   *  nothing: from then on, what this queue saved is the base. */
  startFrom(id: number, content: string): void {
    if (!this.baseVersions.has(id)) this.baseVersions.set(id, [contentVersion(content)])
  }

  /** Record that `id`'s text on screen is an unsent edit from an earlier visit,
   *  based on `versions`, so saving it isn't taken for a conflict. */
  startFromVersions(id: number, versions: readonly string[]): void {
    const merged = new Set([...versions, ...(this.baseVersions.get(id) ?? [])])
    if (merged.size > 0) this.baseVersions.set(id, [...merged].slice(0, MAX_BASE_VERSIONS))
    this.reported.add(id)
  }

  /** Send an unsent body edit from an earlier visit, unless a newer edit to
   *  the same file is already waiting. */
  resume(id: number, content: string): Promise<void> {
    if (this.entries.get(id)?.patch.content === undefined) this.queue(id, { content })
    return this.flush(id)
  }

  /** Forget what `id`'s edits were based on, for a file that left the tree. */
  forgetBase(id: number): void {
    this.baseVersions.delete(id)
    this.reported.delete(id)
  }

  /** {@link forgetBase} for every document (another account signed in). */
  forgetAllBases(): void {
    this.baseVersions.clear()
    this.reported.clear()
  }

  /** Send `id`'s pending patch now, skipping the rest of its debounce. */
  flush(id: number, init: RequestInit = {}): Promise<void> {
    const entry = this.entries.get(id)
    if (!entry) return Promise.resolve()
    if (entry.timer) {
      clearTimeout(entry.timer)
      entry.timer = null
    }
    return this.write(id, init)
  }

  /** Send everything still waiting. Called when the page is going away, with
   *  `keepalive` so the browser finishes the request after the tab is gone. */
  flushAll(init: RequestInit = {}): Promise<void> {
    const ids = [...this.entries.keys()]
    return Promise.all(ids.map((id) => this.flush(id, init))).then(() => undefined)
  }

  /** Drop `id`'s queued work — for a document being deleted, whose PUT would
   *  either 404 or resurrect a row the user just removed. */
  cancel(id: number): void {
    this.held.delete(id)
    const entry = this.entries.get(id)
    if (!entry) return
    if (entry.timer) clearTimeout(entry.timer)
    this.entries.delete(id)
    this.publish()
  }

  /** Keep `id`'s edits queued without sending them while its delete is being
   *  answered. End it with {@link cancel} (it was deleted) or
   *  {@link release} (it wasn't, so the edits still need saving). */
  hold(id: number): void {
    this.held.add(id)
  }

  /** Let a held document's edits go out again. */
  release(id: number): void {
    if (!this.held.delete(id)) return
    const entry = this.entries.get(id)
    if (entry && !entry.timer) void this.write(id)
  }

  /** Stop every timer (component unmount). Anything queued stays queued — a
   *  caller that wants it saved calls `flushAll` first. */
  dispose(): void {
    for (const entry of this.entries.values()) {
      if (entry.timer) clearTimeout(entry.timer)
      entry.timer = null
    }
  }

  state(): SaveQueueState {
    const pendingIds: number[] = []
    const failedIds: number[] = []
    let saving = false
    for (const [id, entry] of this.entries) {
      pendingIds.push(id)
      if (entry.inFlight) saving = true
      if (entry.attempts > 0) failedIds.push(id)
    }
    return { pendingIds, saving, failedIds }
  }

  private entryFor(id: number): Entry {
    let entry = this.entries.get(id)
    if (!entry) {
      entry = { patch: {}, timer: null, inFlight: false, attempts: 0 }
      this.entries.set(id, entry)
    }
    return entry
  }

  /**
   * Drops what the server refused instead of retrying it. Only fields still
   * holding the refused value are dropped — an edit made while the write was
   * in flight is newer and stays queued. A 400 on a patch with a `parentId`
   * blames the move alone (it is the only field the server checks against
   * other rows) and the rest goes out again straight away; anything else
   * drops every field that was sent.
   */
  private reject(id: number, entry: Entry, sent: DocumentPatch, status: number, error?: string): void {
    const blameMoveOnly = status === 400 && "parentId" in sent && Object.keys(sent).length > 1
    const fields = (blameMoveOnly ? ["parentId"] : Object.keys(sent)) as (keyof DocumentPatch)[]
    const dropped: DocumentPatch = {}
    for (const field of fields) {
      if (entry.patch[field] === sent[field]) {
        delete entry.patch[field]
        ;(dropped as Record<string, unknown>)[field] = sent[field]
      }
    }
    entry.attempts = 0
    const empty = Object.keys(entry.patch).length === 0
    if (empty && !entry.timer) this.entries.delete(id)
    this.publish()
    // Nothing dropped means every refused field was edited again mid-flight;
    // the newer edit stands, so there is nothing to undo or report.
    if (Object.keys(dropped).length > 0) {
      this.onRejected?.({ id, patch: dropped, status, ...(error ? { error } : {}) })
    }
    // The fields the refusal didn't blame still need saving; send them now
    // rather than waiting for the next edit. A pending debounce sends them
    // anyway, so leave that one be.
    if (!empty && !entry.timer && this.entries.get(id) === entry) void this.write(id)
  }

  private publish(): void {
    this.onStateChange?.(this.state())
  }

  /** Reports `id`'s waiting body edit as one this tab may never deliver. */
  private reportUnsent(id: number, entry: Entry, closing: boolean): void {
    const baseVersions = this.baseVersions.get(id)
    if (entry.patch.content === undefined || !baseVersions) return
    this.reported.add(id)
    this.onUnsent?.(id, entry.patch.content, baseVersions, closing)
  }

  private async write(id: number, init: RequestInit = {}): Promise<void> {
    const entry = this.entries.get(id)
    if (!entry || this.held.has(id)) return
    if (entry.inFlight) {
      // The page may be gone before the answer that would send the rest.
      if (init.keepalive) this.reportUnsent(id, entry, true)
      return
    }
    // A copy: acknowledging or refusing it deletes fields from `entry.patch`,
    // and the fields that were sent are still needed after that.
    const patch = { ...entry.patch }
    if (Object.keys(patch).length === 0) {
      this.entries.delete(id)
      this.publish()
      return
    }
    let baseVersions = this.baseVersions.get(id)
    const sentVersion = baseVersions && patch.content !== undefined ? contentVersion(patch.content) : null
    if (baseVersions && sentVersion !== null) {
      // Remembered before the answer: if the answer is lost, the account may
      // hold this text, and the retry must not take it for someone else's.
      if (!baseVersions.includes(sentVersion)) {
        const [confirmed, ...unanswered] = baseVersions
        baseVersions = [confirmed!, ...unanswered.slice(-(MAX_BASE_VERSIONS - 2)), sentVersion]
        this.baseVersions.set(id, baseVersions)
      }
    } else {
      baseVersions = undefined
    }
    // Also when an older text was reported: this save's answer may never be
    // seen, and the next visit must not put that older text back.
    if (init.keepalive && baseVersions && (this.reported.has(id) || !canSendOnClose(patch, baseVersions))) {
      this.reportUnsent(id, entry, true)
    }
    this.onSending?.(id, patch)
    entry.inFlight = true
    this.publish()
    let result: SendResult = { ok: false }
    try {
      result = baseVersions ? await this.send(id, patch, init, baseVersions) : await this.send(id, patch, init)
    } catch {
      result = { ok: false }
    }
    const ok = result.ok
    entry.inFlight = false

    const current = this.entries.get(id)
    // A `cancel()` (delete) landed while this was in flight — the row is
    // gone, so there is nothing left to retry or acknowledge.
    if (current !== entry) return

    if (ok) {
      if (sentVersion !== null) {
        this.baseVersions.set(id, [sentVersion])
        this.reported.delete(id)
      }
      // Only the fields we just sent are acknowledged: an edit that arrived
      // mid-flight is still pending and keeps its own timer.
      for (const field of Object.keys(patch) as (keyof DocumentPatch)[]) {
        if (entry.patch[field] === patch[field]) delete entry.patch[field]
      }
      entry.attempts = 0
      const empty = Object.keys(entry.patch).length === 0
      if (empty && !entry.timer) this.entries.delete(id)
      this.publish()
      if (result.otherVersion) this.onSaved?.(id, patch, result.otherVersion)
      else this.onSaved?.(id, patch)
      // An edit flushed while this save was in flight has no timer left.
      if (!empty && !entry.timer && this.entries.get(id) === entry) void this.write(id)
      return
    }

    if (this.held.has(id)) {
      // Being deleted: a 404 here is most likely that delete, not news. The
      // edit waits for `cancel` or `release`.
      this.publish()
      return
    }

    if (isRefusal(result.status)) {
      this.reject(id, entry, patch, result.status, result.error)
      return
    }

    entry.attempts += 1
    this.reportUnsent(id, entry, init.keepalive === true)
    this.publish()
    if (entry.attempts >= this.maxAttempts || entry.timer) return
    // Retry with backoff. The patch stays in `entry.patch`, so an edit made
    // in the meantime is merged over it and the retry sends the newer text.
    const backoff = this.retryDelayMs * 2 ** (entry.attempts - 1)
    entry.timer = setTimeout(() => {
      entry.timer = null
      void this.write(id)
    }, backoff)
  }
}
