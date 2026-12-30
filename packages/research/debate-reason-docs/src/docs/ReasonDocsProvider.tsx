"use client"

/**
 * Shared state for the REASON docs sidebar — the files tree, the open tabs
 * (shown as the tab strip above the editor) and the topic-starter catalogue — lifted out of `/reason-editor`'s
 * page so the app's persistent sidebar (`AppSidebarShell`) can render those
 * panels on every tool route while `/reason-editor` renders the editor for
 * whatever they select.
 *
 * This mirrors how quick search's REASON sidebar
 * (`packages/reason-editor-sidebar`) is wired: the sidebar components are
 * pure views over a document list and tab list owned above them, so the same
 * panels can be mounted in a different shell without duplicating the CRUD.
 *
 * Loading is lazy: the provider mounts in the root layout (so the sidebar and
 * the editor share one copy of the state) but doesn't touch `/api/doc/...`
 * until someone calls {@link ReasonDocsContextValue.ensureLoaded} — the
 * editor page on mount, or the sidebar when its Documents section is opened.
 * Tool pages that never expand it pay for no fetch.
 *
 * Two things here are about the file *format* rather than the file list, and
 * both exist so an uploaded `.docx` stays a Debate Editor file:
 *
 *  - {@link ReasonDocsContextValue.importFiles} converts an upload with
 *    Debate Editor's own importer and stores the `.cmir` it produces, never card
 *    HTML — see `lib/debate-editor/stored-cmir.ts` for why that is the only shape
 *    that keeps a Verbatim document intact.
 *  - Editing such a file re-encodes it back to `.cmir` before the write, so
 *    the first keystroke doesn't silently downgrade the document to markup.
 *    The editor reports HTML, so the live copy of an open file is held as HTML
 *    in a ref (`openHtmlRef`) and encoded on the way out, on its own debounce —
 *    gzipping a card file on every keystroke would be felt.
 */

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { DocumentSaveQueue, type SaveQueueState } from "../lib/reason-docs/save-queue"
import { otherVersionMessage } from "../lib/reason-docs/content-version"
import {
  createFailedMessage,
  deleteDocumentTree,
  deleteFailedMessage,
  fileActionResult,
  type FileActionResult,
} from "../lib/reason-docs/file-action-failure"
import {
  goneDocumentIds,
  goneOnOpenMessage,
  isGoneDocument,
  isRefusedMove,
  openFailedMessage,
  saveRefusalMessage,
  unsavedCopies as collectUnsavedCopies,
  type UnsavedCopy,
} from "../lib/reason-docs/save-refusal"
import {
  canReopenTab as canReopen,
  closeAllTabs as closeAll,
  closeOtherTabs as closeOthers,
  closeTabs,
  closeTabsToRight as closeToRight,
  reopenClosedTab as reopenClosed,
  type TabState,
} from "../lib/reason-docs/tab-actions"
import { editorContentKey, isTopicTab, topicIdOfTab, topicTabId } from "../lib/reason-docs/tab-ids"
import { pruneUsage, suspendedTabIds, touchTab } from "../lib/reason-docs/tab-suspension"
import { discardEditorState } from "../lib/debate-editor/editor-memory"
import { STORED_FORMATS } from "../lib/debate-editor/format"
import { isCmirContent } from "../lib/debate-editor/content-format"
// Debate Editor's engine is loaded on demand (`lazy-stored-cmir`), not imported:
// this provider wraps every page, and only opening, saving, importing or
// downloading a `.cmir` needs it.
import { DebateEditorImportError, docxDownloadFilename } from "../lib/debate-editor/import-files"
import { loadStoredCmir, storedCmirIfLoaded, type StoredCmir } from "../lib/debate-editor/lazy-stored-cmir"
import type { ReasonDocument } from "./types"
import type { TopicStarterChange } from "../lib/topic-starters/changes"
import type { TopicStarterItem } from "./topic-starters/TopicStarterTree"
import {
  isIndexOnly,
  mergeTopicStarterIndex,
  readStoredTopicStarterIndex,
  refreshTopicStarterIndex,
  type TopicStarterFileIndex,
} from "../lib/topic-starters/file-index"
import {
  downloadFullTopicStarterLibrary,
  getCachedItem,
  getCachedItems,
  isExtensionInstalled,
  resolveCachedTopic,
  upsertCachedItem,
} from "../lib/topic-starters/local-cache"
import {
  MY_FILES_ANONYMOUS_OWNER,
  buildMyFilesIndex,
  canPaintMyFilesIndex,
  clearStoredMyFilesIndex,
  isIndexOnlyDocument,
  fetchMyFilesIndex,
  type MyFilesIndex,
  type MyFilesIndexFetch,
  myFilesOwnerOf,
  mergeMyFilesIndex,
  readStoredMyFilesIndex,
  reconcileMyFilesIndex,
  refreshMyFilesIndex,
  stripIndexOnly,
  withOwner,
  writeStoredMyFilesIndex,
} from "../lib/my-files/file-index"
import {
  clearCachedDocuments,
  getCachedDocument,
  getCachedDocuments,
  putCachedDocuments,
  removeCachedDocuments,
} from "../lib/my-files/local-cache"
import {
  getUnsentSaves,
  putUnsentSave,
  removeUnsentSave,
  withUnsentSaves,
  type UnsentSave,
} from "../lib/my-files/unsent-saves"
import {
  confirmDetails,
  forgetUnsentDetails,
  getUnsentDetails,
  keepUnsentDetails,
  noteDetailsSent,
  settleUnsentDetails,
  withUnsentDetails,
  type DocumentDetails,
} from "../lib/my-files/unsent-details"
import { findImportedFolder, IMPORTED_FOLDER_TITLE } from "../lib/my-files/docx-handoff"
import { useReasonSession } from "../session"

/** How long the My Files index and content copy wait after a change before
 *  they are written to `localStorage`/IndexedDB — a burst of typing writes
 *  once. */
const LOCAL_FILES_WRITE_DELAY_MS = 500

/** At most this many changed files are fetched one by one after the My Files
 *  index check; more than that (or nothing cached yet) and the whole list is
 *  fetched in one request instead. */
const MY_FILES_FETCH_BY_ID_LIMIT = 8

/** How long an edit to a `.cmir` file waits before it is re-encoded. The write
 *  is queued once the encode resolves, so this sits in front of the save
 *  queue's own debounce rather than overlapping it — short enough that the
 *  extra wait is not felt, long enough that a burst of typing gzips the
 *  document once instead of per keystroke. */
const CMIR_ENCODE_DELAY_MS = 600

/** Triggers a browser download of `.docx` bytes under `filename` — shared by
 *  `downloadDocument`, `downloadTopicDocument` and `downloadUnsavedCopies`,
 *  which differ only in where the bytes and filename come from. */
function triggerDocxDownload(bytes: Uint8Array, filename: string): void {
  // `Blob` wants an `ArrayBuffer`-backed part; `toDocx`'s `Uint8Array` is
  // typed over the wider `ArrayBufferLike`, so slice out a concrete one.
  const arrayBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
  const blob = new Blob([arrayBuffer], {
    type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  })
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

/** What one upload produced, for the caller that has to report it. */
export interface ImportOutcome {
  /** Documents created, in upload order. */
  created: ReasonDocument[]
  /** One message per file that could not be imported, ready to show. */
  failures: string[]
}

/** The result of {@link ReasonDocsContextValue.downloadDocument} — a plain
 *  result rather than a throw, so a failed conversion can be shown next to
 *  the tree the same way an import failure is. */
export type DownloadOutcome = { ok: true } | { ok: false; error: string }

/** The result of copying rows between the sidebar's two areas — the rows
 *  made, or why nothing was. */
export type CopyOutcome = { ok: true; created: ReasonDocument[] } | { ok: false; error: string }

/** The result of {@link ReasonDocsContextValue.publishToTopics}: `pending`
 *  when the file went to the moderators rather than straight into the catalogue. */
export type PublishOutcome = { ok: true; pending: boolean; title: string } | { ok: false; error: string }

/** The result of an edit to Topic Starters: applied at once for moderators
 *  and admins, `pending` (waiting on a moderator) for everyone else. */
export type TopicChangeOutcome = { ok: true; pending: boolean } | { ok: false; error: string }

/** The AI's proposed reorganization — `change` is null when nothing would move. */
export type OrganizeOutcome =
  | { ok: true; change: TopicStarterChange | null; summary: string; moves: number }
  | { ok: false; error: string }

export interface ReasonDocsContextValue {
  documents: ReasonDocument[]
  topicItems: TopicStarterItem[]
  /** Every open tab, owned documents and Topic Starters alike, in strip
   *  order. A Topic Starter's tab id is negative (`lib/reason-docs/tab-ids.ts`). */
  openTabs: number[]
  /** The tab on screen — a document's or a Topic Starter's. */
  activeTab: number | null
  /** The owned document on screen; null while a Topic Starter's tab is. */
  activeId: number | null
  /** The read-only public topic starter on screen, when its tab is active. */
  topicDocument: TopicStarterItem | null
  /** What a tab in the strip is called. */
  tabTitle: (tabId: number) => string
  /** True while the initial document fetch is in flight. */
  loading: boolean
  /**
   * True only while My Personal Documents has nothing to show yet: cleared as
   * soon as the tree paints from the localStorage index (or the IndexedDB
   * copy), and otherwise when your own files' first sync answers — never
   * held back by the Topic Starters catalogue, which `loading` waits for.
   */
  filesLoading: boolean
  /** True once that fetch has resolved (successfully or not). */
  loaded: boolean
  /** True while a debounced autosave is being flushed. */
  saving: boolean
  /** True while an edit is queued but not yet acknowledged by the server. */
  unsaved: boolean
  /** True when the last write for some document failed and is being retried. */
  saveFailed: boolean
  /**
   * Why the server last refused a save for good (a move into a folder that
   * isn't yours, a file that no longer exists…), or null. A refused move has
   * already been undone on screen; this says why.
   */
  saveRefusal: string | null
  /** Clears `saveRefusal` and `unsavedCopies`. */
  dismissSaveRefusal: () => void
  /**
   * The in-session edits of files a save found deleted elsewhere (404), kept
   * after those files left the tree so they can still be downloaded. Empty
   * unless `saveRefusal` is that 404's line; any other line clears it.
   */
  unsavedCopies: UnsavedCopy[]
  /** Downloads each of `unsavedCopies` as a `.docx`. */
  downloadUnsavedCopies: () => Promise<DownloadOutcome>
  /** True while an upload is being converted and stored. */
  importing: boolean
  /** Fetches documents and topic starters once, on first request. */
  ensureLoaded: () => void
  /** Opens a document in a tab and makes it active. */
  openDocument: (id: number) => void
  /** Switches to an already-open tab (a document's or a Topic Starter's). */
  selectTab: (id: number) => void
  closeTab: (id: number) => void
  /** The tab strip's right-click menu (`lib/reason-docs/tab-actions.ts`). */
  closeOtherTabs: (id: number) => void
  closeTabsToRight: (id: number) => void
  closeAllTabs: () => void
  /** Closes the given tabs at once — the strip's "Close suspended tabs". */
  closeTabs: (ids: readonly number[]) => void
  /**
   * Open tabs suspended to save memory, in strip order: every tab past the
   * five most recently used (`lib/reason-docs/tab-suspension.ts`). They stay
   * in the strip; their editor state and undo history are freed, and
   * selecting one mounts it again from its stored content with every edit.
   */
  suspendedTabs: number[]
  /** Reopens the most recently closed tab that still exists. */
  reopenClosedTab: () => void
  /** Whether {@link reopenClosedTab} has anything to bring back. */
  canReopenTab: boolean
  /** Creates a file (and opens it) or a folder. Resolves to false when it
   *  wasn't created; `saveRefusal` then says why. */
  createDocument: (parentId?: number | null, isFolder?: boolean) => Promise<boolean>
  /** Deletes a file, or a folder with everything in it. What the server didn't
   *  delete stays in the tree with its unsaved edits, and `saveRefusal` says so. */
  deleteDocument: (id: number) => Promise<void>
  moveDocument: (id: number, parentId: number | null) => Promise<void>
  updateTitle: (id: number, title: string) => void
  updateContent: (id: number, content: string) => void
  /** Opens a Topic Starter in its own tab — beside the open documents rather
   *  than in place of the one on screen — and makes it active. A starter that
   *  is already open is switched to, so each keeps one tab and one undo
   *  history. */
  selectTopicDocument: (item: TopicStarterItem) => void
  /**
   * Imports uploaded files as Debate Editor `.cmir` documents under `parentId`,
   * opening the first one. Never throws: a file that cannot be converted comes
   * back in `failures` so one bad file in a drop doesn't lose the rest.
   */
  importFiles: (files: readonly File[], parentId?: number | null) => Promise<ImportOutcome>
  /**
   * {@link importFiles} into the top-level "Imported" folder, creating that
   * folder the first time — where a `.docx` opened from a link with the
   * browser extension lands (`/import/docx`, `lib/my-files/docx-handoff.ts`).
   * Never throws.
   */
  importToImportedFolder: (files: readonly File[]) => Promise<ImportOutcome>
  /** The open document's content as HTML, whatever shape the row is stored in. */
  documentHtml: (doc: ReasonDocument) => string
  /**
   * Converts an owned document to `.docx` and triggers a browser download,
   * so the sidebar can offer a file without opening it in Debate Editor first.
   * Includes any edit made this session, the same as `documentHtml`. Never
   * throws — a missing/folder id or a conversion failure comes back as
   * `{ ok: false }` for the caller to show.
   */
  downloadDocument: (id: number) => Promise<DownloadOutcome>
  /**
   * Converts a public topic starter to `.docx` and triggers a browser
   * download, mirroring {@link downloadDocument} for the read-only catalogue.
   * Never throws — a folder or a conversion failure comes back as
   * `{ ok: false }` for the caller to show.
   */
  downloadTopicDocument: (item: TopicStarterItem) => Promise<DownloadOutcome>
  /**
   * Copies a public topic starter — a file, or a folder with everything in
   * it — into the reader's own files under `parentId`. This is what dragging a
   * row from Topic Starters onto Files does, and what "Save to my files" and
   * "Edit a copy" do: the catalogue is read-only, so a file is edited by
   * editing your own copy of it. Keeps the stored format, so a `.cmir` stays a
   * `.cmir`. Never throws.
   */
  copyTopicToDocuments: (item: TopicStarterItem, parentId?: number | null) => Promise<CopyOutcome>
  /**
   * Makes a copy of one of the reader's own files (or a folder and its
   * contents) under `parentId` — the same folder when omitted — named
   * "<title> copy". Never throws.
   */
  duplicateDocument: (id: number, parentId?: number | null) => Promise<CopyOutcome>
  /**
   * Submits one of the reader's own files to the public Topic Starters, under
   * the catalogue folder `topicParentId` (top level when null). This is what
   * dropping a file onto Topic Starters does. Applied at once for moderators
   * and admins; anyone else's submission waits for a moderator (`pending`).
   */
  /** `topicCode` files the submission under that topic's tree (`vcx27`). */
  publishToTopics: (id: number, topicParentId?: number | null, topicCode?: string | null) => Promise<PublishOutcome>
  /** Removes a Topic Starter (a folder with everything in it) — or, for a
   *  reader who isn't staff, asks the moderators to. */
  deleteTopicStarter: (id: number) => Promise<TopicChangeOutcome>
  /** Re-files a Topic Starter under another folder, or the top level. A
   *  folder moves with its subtree. Moderated like every catalogue edit. */
  moveTopicStarter: (id: number, parentId: number | null) => Promise<TopicChangeOutcome>
  /** Renames a Topic Starter. Moderated like every catalogue edit. */
  renameTopicStarter: (id: number, title: string) => Promise<TopicChangeOutcome>
  /** Adds a folder to Topic Starters. Moderated like every catalogue edit. */
  createTopicFolder: (title: string, parentId: number | null, topicCode?: string | null) => Promise<TopicChangeOutcome>
  /** Sends any catalogue edit — what the AI organizer's proposal is applied with. */
  proposeTopicChange: (change: TopicStarterChange) => Promise<TopicChangeOutcome>
  /** Asks the AI to sort every public file into Aff/Neg argument folders.
   *  Only proposes: apply the result with {@link proposeTopicChange}. */
  organizeTopicStarters: (topicCode?: string | null) => Promise<OrganizeOutcome>
  /**
   * Opens a public file by the name a URL carries, for a link whose file this
   * client hasn't loaded — the catalogue is capped, and a signed-out reader
   * following a shared link has no documents at all. Resolves to true when the
   * lookup found something.
   */
  openPublicByRef: (ref: string) => Promise<boolean>
}

/** `rows` with `item` in it — added, or replacing a content-less index row. */
function withLoadedRow(rows: TopicStarterItem[], item: TopicStarterItem): TopicStarterItem[] {
  if (rows.some((row) => row.id === item.id && !isIndexOnly(row))) return rows
  return [...rows.filter((row) => row.id !== item.id), item]
}

const ReasonDocsContext = createContext<ReasonDocsContextValue | null>(null)

export function ReasonDocsProvider({ children }: { children: ReactNode }) {
  const [documents, setDocuments] = useState<ReasonDocument[]>([])
  const [topicItems, setTopicItems] = useState<TopicStarterItem[]>([])
  const [openTabs, setOpenTabs] = useState<number[]>([])
  const [activeTab, setActiveTab] = useState<number | null>(null)
  const [closedTabs, setClosedTabs] = useState<number[]>([])
  // Every Topic Starter opened in a tab this session, by row id — including
  // closed ones, so "Undo close" can bring them back. Not looked up in
  // `topicItems`: a shared link can open a starter the catalogue never listed.
  const [topicTabItems, setTopicTabItems] = useState<ReadonlyMap<number, TopicStarterItem>>(() => new Map())
  const activeId = activeTab != null && !isTopicTab(activeTab) ? activeTab : null
  const topicDocument =
    activeTab != null && isTopicTab(activeTab) ? topicTabItems.get(topicIdOfTab(activeTab)) ?? null : null
  const [loading, setLoading] = useState(false)
  const [filesLoading, setFilesLoading] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [importing, setImporting] = useState(false)
  const [saveState, setSaveState] = useState<SaveQueueState>({
    pendingIds: [],
    saving: false,
    failedIds: [],
  })
  // One queue for the whole app: per-document debounces, merged patches,
  // retry on failure, and a flush when the page goes away. See
  // `lib/reason-docs/save-queue.ts` for why each of those is load-bearing.
  const [saveRefusal, setSaveRefusalLine] = useState<string | null>(null)
  const [unsavedCopies, setUnsavedCopies] = useState<UnsavedCopy[]>([])
  // Every refusal line replaces the last one, and with it any copies kept for
  // the last one: only a 404 on a save passes copies.
  const setSaveRefusal = useCallback((line: string | null, copies: UnsavedCopy[] = []) => {
    setSaveRefusalLine(line)
    setUnsavedCopies(copies)
  }, [])
  // The line a failed create or delete left, so the next attempt can clear it
  // without touching a refused save's line (or the copies kept with it).
  const actionFailureRef = useRef<string | null>(null)
  const setActionFailure = useCallback(
    (line: string | null) => {
      const previous = actionFailureRef.current
      actionFailureRef.current = line
      if (line) setSaveRefusal(line)
      else if (previous) setSaveRefusalLine((current) => (current === previous ? null : current))
    },
    [setSaveRefusal],
  )
  // Each moved file's folder as the server last confirmed it, so a move the
  // server refuses (400) can be put back where it really is instead of
  // staying in the wrong folder until the next reload.
  const confirmedParentRef = useRef(new Map<number, number | null>())
  // Set below, once the refs it clears exist; the queue's `onRejected` calls
  // it for a file the server says is gone.
  const dropGoneDocumentsRef = useRef<(ids: readonly number[]) => void>(() => {})
  // Texts an earlier visit couldn't save, for the account on screen, until the
  // account has them (`lib/my-files/unsent-saves.ts`).
  const unsentRef = useRef<ReadonlyMap<number, UnsentSave>>(new Map())
  const forgetUnsent = useCallback((id: number) => {
    if (unsentRef.current.has(id)) {
      const next = new Map(unsentRef.current)
      next.delete(id)
      unsentRef.current = next
    }
    void removeUnsentSave(id)
  }, [])
  const saveQueueRef = useRef<DocumentSaveQueue | null>(null)
  if (!saveQueueRef.current) {
    saveQueueRef.current = new DocumentSaveQueue({
      onStateChange: setSaveState,
      onUnsent: (id, content, baseVersions, closing) => {
        // Signed-out files belong to no one, so there is no account to wait for.
        const owner = sessionOwnerRef.current
        const row = documentsRef.current.find((d) => d.id === id)
        if (!owner || owner === MY_FILES_ANONYMOUS_OWNER || !row) return
        const { title, format } = row
        const save = { id, owner, title, content, baseVersions: [...baseVersions], ...(format ? { format } : {}) }
        void putUnsentSave(save, closing)
      },
      onSending: noteDetailsSent,
      onSaved: (id, patch, otherVersion) => {
        confirmDetails(id, patch)
        if (patch.content !== undefined) forgetUnsent(id)
        if ("parentId" in patch) confirmedParentRef.current.set(id, patch.parentId ?? null)
        // Changed on another device too: that text is now a file of its own.
        // Skipped once the saved file has left the tree (another account
        // signed in since): the new file belongs to the old list.
        const saved = otherVersion && documentsRef.current.find((d) => d.id === id)
        if (otherVersion && saved) {
          setDocuments((prev) => (prev.some((d) => d.id === otherVersion.id) ? prev : [otherVersion, ...prev]))
          setSaveRefusal(otherVersionMessage(saved.title, otherVersion.title))
        }
      },
      onRejected: (rejection) => {
        forgetUnsentDetails(rejection.id, Object.keys(rejection.patch))
        if (isGoneDocument(rejection)) {
          // Deleted on another device or tab: take it (and anything filed
          // under it) out of the tree and its tabs now, not on the next
          // reload. The cache effect then drops this device's copies.
          const unsent = unsentRef.current.get(rejection.id)
          const inTree = documentsRef.current
          const known =
            unsent && !inTree.some((d) => d.id === unsent.id) ? [...inTree, { id: unsent.id, title: unsent.title }] : inTree
          const title = known.find((d) => d.id === rejection.id)?.title
          const gone = goneDocumentIds(known, rejection.id)
          // Keep what this tab typed into them before their live HTML is
          // dropped, so the refused edit can still be downloaded.
          const live = new Map(openHtmlRef.current)
          const report = () =>
            setSaveRefusal(saveRefusalMessage(rejection, title), collectUnsavedCopies(known, gone, live))
          const needsUnsentHtml = unsent && !live.has(unsent.id)
          dropGoneDocumentsRef.current(gone)
          if (!needsUnsentHtml) return report()
          // Typed on an earlier visit, so the editor never reported it here.
          void loadStoredCmir()
            .then(({ storedContentToHtml }) => live.set(unsent.id, storedContentToHtml(unsent)))
            .catch((error) => {
              console.error("[reason-docs] could not read an unsent edit", error)
              if (!isCmirContent(unsent)) live.set(unsent.id, unsent.content)
            })
            .then(report)
          return
        }
        if (isRefusedMove(rejection) && confirmedParentRef.current.has(rejection.id)) {
          const parentId = confirmedParentRef.current.get(rejection.id) ?? null
          setDocuments((prev) => prev.map((d) => (d.id === rejection.id ? { ...d, parentId } : d)))
        }
        setSaveRefusal(saveRefusalMessage(rejection))
      },
    })
  }
  const saveQueue = saveQueueRef.current
  // Guards the lazy fetch: `loaded` only flips once the request resolves, so
  // it can't dedupe the calls the editor page and the sidebar make together
  // on the same render.
  const loadStartedRef = useRef(false)
  // The Topic Starters file index (names of every published file, no
  // content): painted from localStorage first, refreshed in the background.
  // `topicItems` is always the content-bearing rows plus the index rows not
  // among them — see `mergeTopicStarterIndex`.
  const topicIndexRef = useRef<TopicStarterFileIndex | null>(null)
  const applyTopicIndex = useCallback((index: TopicStarterFileIndex) => {
    topicIndexRef.current = index
    setTopicItems((prev) => mergeTopicStarterIndex(prev, index))
  }, [])
  const applyCatalogueRows = useCallback((rows: readonly TopicStarterItem[]) => {
    // The public catalogue is lean (`indexOnly`); keep any already-loaded
    // bodies (IndexedDB / by-path) so a metadata refresh does not wipe them.
    setTopicItems((prev) => {
      const loaded = new Map<number, TopicStarterItem>()
      for (const item of prev) {
        if (!isIndexOnly(item)) loaded.set(item.id, item)
      }
      for (const item of rows) {
        if (!isIndexOnly(item)) loaded.set(item.id, item)
      }
      return mergeTopicStarterIndex([...loaded.values()], topicIndexRef.current)
    })
  }, [])

  // The live HTML of every document opened this session. A ref rather than
  // state because it is written on every keystroke and read only when the
  // editor mounts a document — putting it in state would re-render the whole
  // sidebar for each character typed.
  const openHtmlRef = useRef(new Map<number, string>())
  const encodeTimersRef = useRef(new Map<number, ReturnType<typeof setTimeout>>())
  // Edits to `.cmir` files whose encode hasn't run yet. Held separately from
  // `openHtmlRef` (which keeps every open file's HTML for the whole session)
  // because this is the set that would be *lost* if the page went away now.
  const pendingCmirRef = useRef(new Map<number, string>())

  // Whose files the tree and its local copies hold. `sessionOwner` is the
  // account the host says is signed in (`null` while that is still loading);
  // `ownerRef` is the account the rows on screen belong to — painted from the
  // stored index before the session is known, it can briefly differ, and the
  // effect below then wipes the local copies and loads the right account's.
  // `myFilesGenRef` bumps on every such switch so an answer for the previous
  // account that lands late is dropped.
  const sessionOwner = myFilesOwnerOf(useReasonSession())
  const sessionOwnerRef = useRef(sessionOwner)
  sessionOwnerRef.current = sessionOwner
  const ownerRef = useRef<string | null>(null)
  const myFilesGenRef = useRef(0)

  // Renames and moves the account hasn't confirmed (`lib/my-files/unsent-details.ts`),
  // laid over any rows about to go on screen.
  const withDetails = useCallback(
    <T extends ReasonDocument>(rows: readonly T[]): T[] => withUnsentDetails(rows, getUnsentDetails(ownerRef.current)),
    [],
  )
  // Whether this visit has compared them with the account's own rows. Until it
  // has, they are shown but not sent: another device may have changed the file since.
  const detailsSettledRef = useRef(false)
  const settleDetails = (rows: readonly Pick<ReasonDocument, "id" | "title" | "parentId">[]) => {
    detailsSettledRef.current = true
    settleUnsentDetails(rows, getUnsentDetails(ownerRef.current), (id, field) => saveQueue.isWaiting(id, field))
    // Where to put a file back if the server refuses its move.
    const left = getUnsentDetails(ownerRef.current)
    for (const row of rows) {
      if (left.get(row.id)?.parentId) confirmedParentRef.current.set(row.id, row.parentId ?? null)
    }
  }
  /** Keeps a rename or move until the account confirms it. */
  const keepDetails = useCallback((id: number, change: DocumentDetails) => {
    const owner = ownerRef.current
    const row = documentsRef.current.find((d) => d.id === id)
    // Signed-out files belong to no one, so there is no account to wait for.
    if (owner && owner !== MY_FILES_ANONYMOUS_OWNER && row) keepUnsentDetails(owner, row, change)
  }, [])

  // Returns nothing (not the load's promise): callers fire and forget, and a
  // returned promise turns a caller's `act(() => ensureLoaded())` async.
  const ensureLoaded = useCallback(() => {
    if (loadStartedRef.current) return
    loadStartedRef.current = true
    setLoading(true)
    setFilesLoading(true)
    void loadAll()
  }, [])

  // Reads `owner`'s unsent texts (every account's while the session is loading;
  // only files listed in the tree show theirs) and tells the queue what they are based on.
  // Done before the tree gets its rows, so a file opens with its unsent text
  // and not with the account's older one.
  const unsentReadyRef = useRef<Promise<void>>(Promise.resolve())
  const loadUnsent = (owner: string | null): Promise<void> => {
    const gen = myFilesGenRef.current
    unsentRef.current = new Map()
    unsentReadyRef.current =
      owner === MY_FILES_ANONYMOUS_OWNER
        ? Promise.resolve()
        : getUnsentSaves(owner).then((saves) => {
            if (gen !== myFilesGenRef.current) return
            unsentRef.current = saves
            for (const save of saves.values()) saveQueue.startFromVersions(save.id, save.baseVersions)
          })
    return unsentReadyRef.current
  }

  // Sends them, once the files are loaded and the session says whose they are.
  const filesSyncedRef = useRef(false)
  const sendUnsent = () => {
    const owner = sessionOwnerRef.current
    if (!filesSyncedRef.current || owner === null) return
    // Queued first, so a file with both goes out as one save.
    const details = detailsSettledRef.current ? [...getUnsentDetails(owner).values()] : []
    for (const { id, title, parentId } of details) {
      if (title && !saveQueue.isWaiting(id, "title")) saveQueue.queue(id, { title: title.value })
      if (parentId && !saveQueue.isWaiting(id, "parentId")) saveQueue.queue(id, { parentId: parentId.value })
    }
    for (const save of unsentRef.current.values()) {
      if (save.owner === owner) void saveQueue.resume(save.id, save.content)
    }
    for (const { id } of details) void saveQueue.flush(id)
  }

  // Back online after a load that couldn't read the account: compare the kept
  // renames and moves with it now instead of on the next visit.
  const recheckDetailsRef = useRef<() => Promise<void>>(async () => {})
  recheckDetailsRef.current = async () => {
    if (!filesSyncedRef.current || detailsSettledRef.current) return
    const gen = myFilesGenRef.current
    const kept = getUnsentDetails(ownerRef.current)
    if (kept.size === 0) return
    const { index } = await fetchMyFilesIndex({ storage: null })
    if (!index || gen !== myFilesGenRef.current) return
    settleDetails(index.items)
    const account = new Map(index.items.filter((row) => kept.has(row.id)).map((row) => [row.id, row]))
    setDocuments((prev) =>
      withDetails(
        prev.map((d) => {
          const row = account.get(d.id)
          return row ? { ...d, title: row.title, parentId: row.parentId } : d
        }),
      ),
    )
    sendUnsent()
  }

  /**
   * Checks your files for updates, the way the Topic Starters index is
   * refreshed: fetch the server's names-only index (small), store it, and
   * compare it with the IndexedDB copy. Files whose `updatedAt` still matches
   * are not downloaded again; the few that changed elsewhere are fetched by
   * id. With no index (offline, an error) or nothing cached yet, the full
   * list is fetched as before. A failed request keeps the local copy rather
   * than emptying the tree — and when the server said it was busy, the full
   * list (every file's content, a far heavier read) is not asked for on top
   * while this device has files to show.
   */
  const syncMyFiles = async (
    cachedDocs: readonly ReasonDocument[],
    // Already in flight when the load started it before reading IndexedDB.
    indexRequest: Promise<MyFilesIndexFetch> = fetchMyFilesIndex({ storage: null }),
  ) => {
    const gen = myFilesGenRef.current
    const current = () => gen === myFilesGenRef.current
    // Stored here rather than by the refresh, so an answer for an account
    // signed out meanwhile is never written down as the new one's.
    const fetched = await indexRequest
    if (!current()) return
    if (fetched.status === "busy" && (cachedDocs.length > 0 || (readStoredMyFilesIndex()?.items.length ?? 0) > 0)) return
    const fetchedIndex = fetched.index
    const index = fetchedIndex && withOwner(fetchedIndex, ownerRef.current ?? sessionOwnerRef.current)
    if (index) writeStoredMyFilesIndex(index)
    if (index) {
      const { rows, stale: outdated, removed } = reconcileMyFilesIndex(index, cachedDocs)
      const stale = outdated.filter((id) => !unsentRef.current.has(id))
      settleDetails(index.items)
      setDocuments(withDetails(withUnsentSaves(rows, unsentRef.current)))
      setFilesLoading(false)
      void removeCachedDocuments(removed)
      if (stale.length === 0) return
      if (cachedDocs.length > 0 && stale.length <= MY_FILES_FETCH_BY_ID_LIMIT) {
        const fetched = await Promise.all(
          stale.map((id) =>
            fetch(`/api/doc/documents/${id}`)
              .then((res) => (res.ok ? (res.json() as Promise<ReasonDocument>) : null))
              .catch(() => null),
          ),
        )
        const fresh = new Map<number, ReasonDocument>()
        for (const row of fetched) if (row && typeof row.id === "number") fresh.set(row.id, row)
        if (fresh.size === 0 || !current()) return
        void putCachedDocuments([...fresh.values()])
        // Only rows still waiting for content: an edit made meanwhile wins.
        setDocuments((prev) => withDetails(prev.map((d) => (isIndexOnlyDocument(d) && fresh.get(d.id)) || d)))
        return
      }
    }
    try {
      const res = await fetch("/api/doc/documents")
      const rows = res.ok ? ((await res.json()) as ReasonDocument[]) : null
      if (!Array.isArray(rows) || !current()) return
      settleDetails(rows)
      setDocuments(withDetails(withUnsentSaves(rows, unsentRef.current)))
      const live = new Set(rows.map((doc) => doc.id))
      void removeCachedDocuments(cachedDocs.filter((doc) => !live.has(doc.id)).map((doc) => doc.id))
    } catch {
      // Offline: the local copy stands.
    }
  }

  const loadAll = async () => {
    // Paint the whole tree from the file index in localStorage — synchronous,
    // so it is on screen before any request — then the cached catalogue
    // (IndexedDB); the network copies of both refresh it.
    const storedIndex = readStoredTopicStarterIndex()
    if (storedIndex) applyTopicIndex(storedIndex)
    // Your own files the same way: names from the localStorage index first,
    // then the content copy in IndexedDB, then the network list. Cached rows
    // the index no longer lists were deleted since and stay out.
    // Only for the account signed in: a copy recorded for someone else (or,
    // once the session is known, for no one) is not shown — the network list
    // replaces it, and reconciling against it drops their cached files.
    const gen = myFilesGenRef.current
    const stored = readStoredMyFilesIndex()
    const storedFiles = stored && canPaintMyFilesIndex(stored, sessionOwnerRef.current) ? stored : null
    if (stored && !storedFiles) clearStoredMyFilesIndex()
    ownerRef.current = storedFiles?.owner ?? sessionOwnerRef.current
    if (storedFiles) {
      setDocuments(withDetails(mergeMyFilesIndex([], storedFiles)))
      // The tree is on screen now; everything below refreshes it quietly.
      setFilesLoading(false)
    }
    // Ask the server for its index straight away — not after IndexedDB (or
    // the Topic Starters catalogue, which can be tens of MB) has been read —
    // so the check for updates overlaps the local reads.
    const indexRequest = fetchMyFilesIndex({ storage: null })
    const unsentReady = loadUnsent(ownerRef.current)

    // Your files and the Topic Starters load side by side: neither waits for
    // the other's local read or network answer.
    const myFiles = (async () => {
      const [cachedDocs] = await Promise.all([getCachedDocuments(), unsentReady])
      if (gen !== myFilesGenRef.current) {
        // The account changed while IndexedDB answered; the switch reloads.
        return
      }
      if (cachedDocs.length > 0 && (storedFiles || sessionOwnerRef.current === null)) {
        const listed = storedFiles ? new Set(storedFiles.items.map((entry) => entry.id)) : null
        const known = listed ? cachedDocs.filter((doc) => listed.has(doc.id)) : cachedDocs
        setDocuments(withDetails(withUnsentSaves(mergeMyFilesIndex(known, storedFiles), unsentRef.current)))
        setFilesLoading(false)
      }
      await syncMyFiles(cachedDocs, indexRequest)
      if (gen !== myFilesGenRef.current) return
      filesSyncedRef.current = true
      sendUnsent()
    })().finally(() => setFilesLoading(false))

    const topicStarters = (async () => {
      const cached = await getCachedItems()
      if (cached) applyCatalogueRows(cached.map(({ cachedAt, ...rest }) => rest))
      await Promise.all([
        fetch("/api/topic-starters")
          .then(async (res) => {
            if (!res.ok) return
            const data = (await res.json()) as { items?: TopicStarterItem[] }
            applyCatalogueRows(data.items ?? [])
            // Never write index-only rows into IndexedDB — empty `content`
            // would overwrite a previously cached body.
            for (const item of data.items ?? []) {
              if (!isIndexOnly(item) && item.content) void upsertCachedItem(item)
            }
          })
          .catch(() => {}),
        refreshTopicStarterIndex().then((index) => {
          if (index) applyTopicIndex(index)
        }),
      ])
    })()

    await Promise.all([myFiles.catch(() => {}), topicStarters.catch(() => {})])

    setLoading(false)
    setLoaded(true)

    // When the browser extension is installed, pull the whole published
    // library (~60 MB) into this device's IndexedDB copy in the background,
    // so every topic starter opens instantly — even offline.
    void (async () => {
      if (await isExtensionInstalled()) {
        try {
          await downloadFullTopicStarterLibrary()
        } catch (error) {
          console.error("[topic-starters] could not prime the local library", error)
        }
      }
    })()
  }

  // The latest rows, for callbacks that must not re-create on every edit.
  const documentsRef = useRef(documents)
  documentsRef.current = documents

  /**
   * A document with its content: itself when it has it, else (a row known
   * only from the My Files index) the IndexedDB copy or a fetch by id. The
   * loaded row replaces the index-only one. `null` when the content can't be
   * had (offline and never cached, or deleted elsewhere).
   */
  const loadDocumentContentOrGone = useCallback(async (doc: ReasonDocument): Promise<ReasonDocument | "gone" | null> => {
    if (!isIndexOnlyDocument(doc) || doc.isFolder) return doc
    await unsentReadyRef.current
    const unsent = unsentRef.current.get(doc.id)
    let full = unsent ? withUnsentSaves([doc], unsentRef.current)[0]! : await getCachedDocument(doc.id)
    if (!full) {
      try {
        const res = await fetch(`/api/doc/documents/${doc.id}`)
        if (res.status === 404) {
          // Deleted on another device or tab (or never this account's): take
          // it and anything filed under it out of the tree now, not on the
          // next reload, and say so. Nothing was edited, so nothing is lost.
          const known = documentsRef.current
          const title = known.find((d) => d.id === doc.id)?.title ?? doc.title
          dropGoneDocumentsRef.current(goneDocumentIds(known, doc.id))
          setSaveRefusal(goneOnOpenMessage(title))
          return "gone"
        }
        if (res.ok) {
          const row = (await res.json()) as ReasonDocument
          if (row?.id === doc.id) {
            full = row
            void putCachedDocuments([row])
          }
        }
      } catch {
        // Falls through to null.
      }
    }
    if (!full) return null
    const loadedRow = withDetails([full])[0]!
    // A newer row (the network list landing meanwhile) is kept as it is.
    setDocuments((prev) => prev.map((d) => (d.id === loadedRow.id && isIndexOnlyDocument(d) ? loadedRow : d)))
    return loadedRow
  }, [])

  const loadDocumentContent = useCallback(
    async (doc: ReasonDocument): Promise<ReasonDocument | null> => {
      const loaded = await loadDocumentContentOrGone(doc)
      return loaded === "gone" ? null : loaded
    },
    [loadDocumentContentOrGone],
  )

  const showDocument = useCallback((id: number) => {
    setOpenTabs((prev) => (prev.includes(id) ? prev : [...prev, id]))
    setActiveTab(id)
  }, [])

  // A row from the My Files index has no content yet: load it, then open it,
  // so the editor never mounts (and saves) an empty body over the real one.
  const openDocument = useCallback(
    (id: number) => {
      const doc = documentsRef.current.find((d) => d.id === id)
      if (!doc || !isIndexOnlyDocument(doc) || doc.isFolder) return showDocument(id)
      void loadDocumentContentOrGone(doc).then((loadedRow) => {
        if (loadedRow === "gone") return
        if (loadedRow) showDocument(id)
        // Offline and never cached here: say so instead of doing nothing.
        else setSaveRefusal(openFailedMessage(doc.title))
      })
    },
    [showDocument, loadDocumentContentOrGone],
  )

  // Keep the My Files index (localStorage) and content copy (IndexedDB) in
  // step with the tree: one write per burst of changes, only for rows whose
  // object changed, and a delete for rows that left the tree. Index-only rows
  // have no content to write.
  const writtenDocsRef = useRef(new Map<number, ReasonDocument>())
  useEffect(() => {
    if (!loaded) return
    const timer = setTimeout(() => {
      writeStoredMyFilesIndex(buildMyFilesIndex(documents, new Date(), ownerRef.current))
      const previous = writtenDocsRef.current
      const next = new Map<number, ReasonDocument>()
      const changed: ReasonDocument[] = []
      for (const doc of documents) {
        next.set(doc.id, doc)
        if (!isIndexOnlyDocument(doc) && previous.get(doc.id) !== doc) changed.push(stripIndexOnly(doc))
      }
      const removed = [...previous.keys()].filter((id) => !next.has(id))
      writtenDocsRef.current = next
      void putCachedDocuments(changed)
      void removeCachedDocuments(removed)
    }, LOCAL_FILES_WRITE_DELAY_MS)
    return () => clearTimeout(timer)
  }, [documents, loaded])

  // Someone else is signed in than the account whose files are on screen (a
  // sign-in, sign-out or switch on this browser, or a stored copy painted
  // before the session was known): forget this device's copy of the old
  // account's files, close their tabs, and load the new account's list.
  useEffect(() => {
    if (sessionOwner === null) return
    const previous = ownerRef.current
    ownerRef.current = sessionOwner
    if (previous === null || previous === sessionOwner) return sendUnsent()
    myFilesGenRef.current += 1
    filesSyncedRef.current = false
    detailsSettledRef.current = false
    unsentRef.current = new Map()
    clearStoredMyFilesIndex()
    writtenDocsRef.current = new Map()
    openHtmlRef.current.clear()
    saveQueue.forgetAllBases()
    setDocuments([])
    setOpenTabs((prev) => prev.filter(isTopicTab))
    setActiveTab((prev) => (prev != null && isTopicTab(prev) ? prev : null))
    setClosedTabs((prev) => prev.filter(isTopicTab))
    if (!loadStartedRef.current) {
      void clearCachedDocuments()
      return
    }
    const gen = myFilesGenRef.current
    void Promise.all([clearCachedDocuments(), loadUnsent(sessionOwner)])
      .then(() => syncMyFiles([]))
      .then(() => {
        if (gen !== myFilesGenRef.current) return
        filesSyncedRef.current = true
        sendUnsent()
      })
  }, [sessionOwner])

  const selectTab = useCallback((id: number) => {
    setActiveTab(id)
  }, [])

  /** Runs one of the tab-strip transitions in `lib/reason-docs/tab-actions.ts`
   *  over the open tabs, the active one and the closed-tab stack together. */
  const applyTabs = useCallback(
    (transition: (state: TabState) => TabState) => {
      const next = transition({ openTabs, activeId: activeTab, closed: closedTabs })
      setOpenTabs(next.openTabs)
      setActiveTab(next.activeId)
      setClosedTabs(next.closed)
    },
    [openTabs, activeTab, closedTabs],
  )

  // Closing the active tab falls through to its neighbour, preferring the one
  // that slid into its slot.
  const closeTab = useCallback((id: number) => applyTabs((state) => closeTabs(state, [id])), [applyTabs])
  const closeOtherTabs = useCallback((id: number) => applyTabs((state) => closeOthers(state, id)), [applyTabs])
  const closeTabsToRight = useCallback((id: number) => applyTabs((state) => closeToRight(state, id)), [applyTabs])
  const closeAllTabs = useCallback(() => applyTabs(closeAll), [applyTabs])
  const closeTabList = useCallback(
    (ids: readonly number[]) => applyTabs((state) => closeTabs(state, ids)),
    [applyTabs],
  )

  // Least recently used first: which tabs to keep live and which to suspend
  // (`lib/reason-docs/tab-suspension.ts`). Touched whenever a tab comes on
  // screen; pruned of closed tabs so it only ever lists open ones.
  const [tabUsage, setTabUsage] = useState<readonly number[]>([])
  useEffect(() => {
    setTabUsage((prev) => touchTab(pruneUsage(prev, openTabs), activeTab))
  }, [activeTab, openTabs])
  const suspendedTabs = useMemo(
    () => suspendedTabIds(openTabs, tabUsage, activeTab),
    [openTabs, tabUsage, activeTab],
  )

  const tabExists = useCallback(
    (id: number) =>
      isTopicTab(id)
        ? topicTabItems.has(topicIdOfTab(id))
        : documents.some((doc) => doc.id === id && !doc.isFolder),
    [documents, topicTabItems],
  )
  const reopenClosedTab = useCallback(() => {
    applyTabs((state) => reopenClosed(state, tabExists))
  }, [applyTabs, tabExists])
  const canReopenTab = useMemo(
    () => canReopen({ openTabs, activeId: activeTab, closed: closedTabs }, tabExists),
    [openTabs, activeTab, closedTabs, tabExists],
  )

  const tabTitle = useCallback(
    (id: number) =>
      (isTopicTab(id)
        ? topicTabItems.get(topicIdOfTab(id))?.title
        : documents.find((doc) => doc.id === id)?.title) || "Untitled",
    [documents, topicTabItems],
  )

  const createDocument = useCallback(
    async (parentId: number | null = null, isFolder = false): Promise<boolean> => {
      setActionFailure(null)
      let created: ReasonDocument | null = null
      let result: FileActionResult = { ok: false }
      try {
        const res = await fetch("/api/doc/documents", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            title: isFolder ? "New Folder" : "Untitled",
            content: "",
            parentId,
            isFolder,
          }),
        })
        // A refused write (signed-out quota, server error) answers with an
        // error body, not a row — adding that to the tree would show a
        // nameless file that 404s on every edit.
        if (res.ok) created = (await res.json()) as ReasonDocument
        else result = await fileActionResult(res)
      } catch {
        // No answer: reported below.
      }
      if (typeof created?.id !== "number") {
        setActionFailure(createFailedMessage(isFolder, result))
        return false
      }
      const row = created
      setDocuments((prev) => [row, ...prev])
      if (!isFolder) openDocument(row.id)
      return true
    },
    [openDocument, setActionFailure],
  )

  /**
   * Writes `rows` (a file, or a folder followed by its descendants, each
   * pointing at its parent by *source* id) as new documents under
   * `parentId`, re-pointing each child at its new parent. Shared by the
   * topic-starter copy and duplicate, which differ only in where the rows
   * come from.
   */
  /**
   * A row with its content: itself when it already has it, else (a row known
   * only from the file index) the IndexedDB copy or a lookup by id. The
   * loaded row replaces the index-only one in `topicItems`. `null` when the
   * content can't be had (offline, or the file was deleted since the index
   * was built).
   */
  const loadTopicContent = useCallback(async (item: TopicStarterItem): Promise<TopicStarterItem | null> => {
    if (!isIndexOnly(item) || item.isFolder) return item
    let full: TopicStarterItem | null = null
    const cached = await getCachedItem(item.id)
    if (cached) {
      const { cachedAt: _cachedAt, ...rest } = cached
      full = rest
    } else {
      try {
        const res = await fetch(`/api/topic-starters/by-path?path=${item.id}`)
        if (res.ok) {
          const data = (await res.json()) as { item?: TopicStarterItem }
          if (data.item && data.item.id === item.id) {
            full = data.item
            void upsertCachedItem(data.item)
          }
        }
      } catch {
        // Falls through to null.
      }
    }
    if (!full) return null
    const loaded = full
    setTopicItems((prev) => prev.map((row) => (row.id === loaded.id ? loaded : row)))
    return loaded
  }, [])

  const copyRows = useCallback(
    async (
      rows: readonly { id: number; title: string; content: string; format?: string; parentId: number | null; isFolder: boolean; author?: string | null }[],
      rootId: number,
      parentId: number | null,
      rootTitle: string,
    ): Promise<CopyOutcome> => {
      const created: ReasonDocument[] = []
      const newIds = new Map<number, number>()
      try {
        for (const row of rows) {
          const isRoot = row.id === rootId
          const res = await fetch("/api/doc/documents", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              title: isRoot ? rootTitle : row.title,
              content: row.isFolder ? "" : row.content ?? "",
              format: row.isFolder ? undefined : row.format,
              parentId: isRoot ? parentId : (newIds.get(row.parentId ?? -1) ?? parentId),
              isFolder: row.isFolder,
              // A copy keeps who wrote it; the server defaults to you.
              ...(!row.isFolder && row.author ? { author: row.author } : {}),
            }),
          })
          if (!res.ok) throw new Error(`the server refused it (${res.status})`)
          const saved: ReasonDocument = await res.json()
          newIds.set(row.id, saved.id)
          created.push({ ...saved, format: saved.format ?? row.format })
        }
      } catch (error) {
        if (created.length > 0) setDocuments((prev) => [...created, ...prev])
        return {
          ok: false,
          error: `${rootTitle || "That file"} could not be copied (${error instanceof Error ? error.message : String(error)}).`,
        }
      }
      setDocuments((prev) => [...created, ...prev])
      return { ok: true, created }
    },
    [],
  )

  const copyTopicToDocuments = useCallback(
    async (item: TopicStarterItem, parentId: number | null = null): Promise<CopyOutcome> => {
      const rows: TopicStarterItem[] = []
      for (const row of subtreeOf(topicItems, item)) {
        const loaded = await loadTopicContent(row)
        if (!loaded) return { ok: false, error: `${row.title || "That file"} could not be loaded to copy.` }
        rows.push(loaded)
      }
      return copyRows(rows, item.id, parentId, item.title)
    },
    [topicItems, copyRows, loadTopicContent],
  )

  const duplicateDocument = useCallback(
    async (id: number, parentId?: number | null): Promise<CopyOutcome> => {
      const doc = documents.find((d) => d.id === id)
      if (!doc) return { ok: false, error: "That file could not be found." }
      const rows: ReasonDocument[] = []
      for (const row of subtreeOf(documents, doc)) {
        const loadedRow = await loadDocumentContent(row)
        if (!loadedRow) return { ok: false, error: `${row.title || "That file"} could not be loaded to copy.` }
        rows.push(loadedRow)
      }
      return copyRows(rows, doc.id, parentId === undefined ? doc.parentId : parentId, `${doc.title} copy`)
    },
    [documents, copyRows, loadDocumentContent],
  )

  /** Re-reads the public catalogue — after an edit a moderator applied, whose
   *  effect (a cascade delete, a whole reorganization) is the server's to say. */
  const refreshTopics = useCallback(async () => {
    try {
      const [res, index] = await Promise.all([fetch("/api/topic-starters"), refreshTopicStarterIndex()])
      if (index) applyTopicIndex(index)
      if (!res.ok) return
      const data = (await res.json()) as { items?: TopicStarterItem[] }
      applyCatalogueRows(data.items ?? [])
      for (const item of data.items ?? []) {
        if (!isIndexOnly(item) && item.content) void upsertCachedItem(item)
      }
    } catch {
      // The tree keeps what it had; the next load corrects it.
    }
  }, [applyTopicIndex, applyCatalogueRows])

  const proposeTopicChange = useCallback(
    async (change: TopicStarterChange): Promise<TopicChangeOutcome> => {
      try {
        const res = await fetch("/api/topic-starters/changes", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(change),
        })
        const data = (await res.json().catch(() => ({}))) as { status?: string; error?: string }
        if (res.status === 401) return { ok: false, error: data.error || "Sign in to suggest changes to Topic Starters." }
        if (!res.ok) return { ok: false, error: data.error || `The server refused it (${res.status}).` }
        if (data.status === "pending") return { ok: true, pending: true }
        await refreshTopics()
        return { ok: true, pending: false }
      } catch (error) {
        return { ok: false, error: `The change could not be sent (${error instanceof Error ? error.message : String(error)}).` }
      }
    },
    [refreshTopics],
  )

  const publishToTopics = useCallback(
    async (id: number, topicParentId: number | null = null, topicCode: string | null = null): Promise<PublishOutcome> => {
      const row = documents.find((d) => d.id === id)
      if (!row || row.isFolder) return { ok: false, error: "Only a file can be added to Topic Starters." }
      const doc = await loadDocumentContent(row)
      if (!doc) return { ok: false, error: `${row.title || "This file"} could not be loaded.` }
      const result = await proposeTopicChange({
        kind: "submit",
        title: doc.title,
        content: doc.content ?? "",
        format: doc.format ?? "html",
        parentId: topicParentId,
        year: null,
        ...(topicCode ? { topicCode } : {}),
        ...(doc.author ? { author: doc.author } : {}),
      })
      if (!result.ok) return { ok: false, error: `${doc.title || "This file"} could not be submitted: ${result.error}` }
      return { ok: true, pending: result.pending, title: doc.title }
    },
    [documents, proposeTopicChange, loadDocumentContent],
  )

  const deleteTopicStarter = useCallback(
    async (id: number): Promise<TopicChangeOutcome> => {
      if (!topicItems.some((row) => row.id === id)) return { ok: false, error: "That topic starter could not be found." }
      return proposeTopicChange({ kind: "delete", itemId: id })
    },
    [topicItems, proposeTopicChange],
  )

  const moveTopicStarter = useCallback(
    async (id: number, parentId: number | null): Promise<TopicChangeOutcome> => {
      const item = topicItems.find((row) => row.id === id)
      if (!item) return { ok: false, error: "That topic starter could not be found." }
      if (item.isFolder && parentId != null && subtreeOf(topicItems, item).some((row) => row.id === parentId)) {
        return { ok: false, error: "A folder cannot be moved into its own subtree." }
      }
      if ((item.parentId ?? null) === parentId) return { ok: true, pending: false }
      return proposeTopicChange({ kind: "move", itemId: id, parentId })
    },
    [topicItems, proposeTopicChange],
  )

  const renameTopicStarter = useCallback(
    async (id: number, title: string): Promise<TopicChangeOutcome> => {
      const item = topicItems.find((row) => row.id === id)
      if (!item) return { ok: false, error: "That topic starter could not be found." }
      if (!title.trim() || title.trim() === item.title) return { ok: true, pending: false }
      return proposeTopicChange({ kind: "rename", itemId: id, title: title.trim() })
    },
    [topicItems, proposeTopicChange],
  )

  const createTopicFolder = useCallback(
    (title: string, parentId: number | null, topicCode: string | null = null): Promise<TopicChangeOutcome> =>
      proposeTopicChange({ kind: "create-folder", title, parentId, ...(topicCode ? { topicCode } : {}) }),
    [proposeTopicChange],
  )

  const organizeTopicStarters = useCallback(async (topicCode: string | null = null): Promise<OrganizeOutcome> => {
    try {
      const res = await fetch(
        "/api/topic-starters/organize",
        topicCode
          ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ topicCode }) }
          : { method: "POST" },
      )
      const data = (await res.json().catch(() => ({}))) as {
        change?: TopicStarterChange | null
        summary?: string
        moves?: number
        error?: string
      }
      if (!res.ok) return { ok: false, error: data.error || `The organizer failed (${res.status}).` }
      return { ok: true, change: data.change ?? null, summary: data.summary ?? "", moves: data.moves ?? 0 }
    } catch (error) {
      return { ok: false, error: `The organizer could not be reached (${error instanceof Error ? error.message : String(error)}).` }
    }
  }, [])

  // A file the server no longer has (404 on a save, or just deleted): forget its queued
  // writes and live copies, take it out of the tree, close its tabs. No
  // DELETE — the row is already gone.
  dropGoneDocumentsRef.current = (ids: readonly number[]) => {
    const gone = new Set(ids)
    for (const docId of ids) {
      saveQueue.cancel(docId)
      const timer = encodeTimersRef.current.get(docId)
      if (timer) clearTimeout(timer)
      encodeTimersRef.current.delete(docId)
      pendingCmirRef.current.delete(docId)
      openHtmlRef.current.delete(docId)
      confirmedParentRef.current.delete(docId)
      saveQueue.forgetBase(docId)
      forgetUnsent(docId)
      forgetUnsentDetails(docId)
    }
    setDocuments((prev) => prev.filter((d) => !gone.has(d.id)))
    setOpenTabs((prev) => prev.filter((tabId) => !gone.has(tabId)))
    setClosedTabs((prev) => prev.filter((tabId) => !gone.has(tabId)))
    setActiveTab((prev) => (prev != null && gone.has(prev) ? null : prev))
  }

  const deleteDocument = useCallback(
    async (id: number) => {
      setActionFailure(null)
      // Folders cascade: this app has no FK-enforced cascade delete, so every
      // descendant is deleted from here.
      const ids = goneDocumentIds(documents, id)
      // Hold queued writes rather than drop them: a debounced PUT landing after
      // the DELETE would 404, but if the delete fails the edit is still wanted.
      for (const docId of ids) saveQueue.hold(docId)
      const outcome = await deleteDocumentTree(documents, id)
      dropGoneDocumentsRef.current(outcome.deleted)
      for (const docId of outcome.kept) saveQueue.release(docId)
      if (outcome.failure) {
        setActionFailure(deleteFailedMessage(documents.find((d) => d.id === id)?.title, outcome))
      }
    },
    [documents, saveQueue, setActionFailure],
  )

  const moveDocument = useCallback(
    async (id: number, parentId: number | null) => {
      keepDetails(id, { parentId })
      setDocuments((prev) => {
        const moved = prev.find((d) => d.id === id)
        // The first move since load starts from the folder the server sent.
        if (moved && !confirmedParentRef.current.has(id)) {
          confirmedParentRef.current.set(id, moved.parentId ?? null)
        }
        return prev.map((d) => (d.id === id ? { ...d, parentId } : d))
      })
      // Through the same queue as title/content edits: a re-parent now gets
      // retry-with-backoff and a `pagehide`/tab-hide flush instead of a
      // fire-and-forget PUT that silently drops on a network blip.
      saveQueue.queue(id, { parentId })
    },
    [saveQueue, keepDetails],
  )

  /**
   * Turns every edit still waiting to be gzipped into bytes and queues it,
   * on this thread.
   *
   * The debounced encode below is the reason this exists: without it an edit
   * made in the last half-second before the tab closes has no `content` for
   * `flushAll` to send, and is simply gone. A file that will not encode is
   * skipped rather than queued — leaving the stored `.cmir` alone beats
   * overwriting it with a failure on the way out.
   */
  const flushPendingEncodes = useCallback(() => {
    for (const [id, html] of pendingCmirRef.current) {
      const timer = encodeTimersRef.current.get(id)
      if (timer) clearTimeout(timer)
      encodeTimersRef.current.delete(id)
      try {
        // A `.cmir` only gets a pending encode after the editor reported an
        // edit, so the engine is loaded by now; if it somehow is not, the
        // stored file is left alone, as for a failed encode.
        const engine = storedCmirIfLoaded()
        if (!engine) throw new Error("Debate Editor is not loaded")
        saveQueue.queue(id, { content: engine.htmlToStoredCmirSync(html) })
      } catch (error) {
        console.error("[reason-docs] could not re-encode document as .cmir", error)
      }
    }
    pendingCmirRef.current.clear()
  }, [saveQueue])

  // Nothing queued may be lost to a navigation: `pagehide` fires on tab
  // close, reload and bfcache entry, and `visibilitychange` is often the
  // last event a backgrounded mobile tab gets. Both send with `keepalive`
  // so the browser completes the write after the page is gone.
  useEffect(() => {
    const flush = () => {
      flushPendingEncodes()
      void saveQueue.flushAll({ keepalive: true })
    }
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flush()
    }
    // The queue stops retrying after a few failures; the connection is back.
    const onOnline = () => {
      void saveQueue.flushAll()
      void recheckDetailsRef.current()
    }
    window.addEventListener("online", onOnline)
    window.addEventListener("pagehide", flush)
    document.addEventListener("visibilitychange", onVisibility)
    return () => {
      window.removeEventListener("online", onOnline)
      window.removeEventListener("pagehide", flush)
      document.removeEventListener("visibilitychange", onVisibility)
      flush()
      saveQueue.dispose()
    }
  }, [saveQueue, flushPendingEncodes])

  const saveDocument = useCallback(
    (id: number, patch: { title?: string; content?: string }) => {
      saveQueue.queue(id, patch)
    },
    [saveQueue],
  )

  const updateTitle = useCallback(
    (id: number, title: string) => {
      keepDetails(id, { title })
      setDocuments((prev) => prev.map((d) => (d.id === id ? { ...d, title } : d)))
      saveDocument(id, { title })
    },
    [saveDocument, keepDetails],
  )

  // Set once the engine arrives, so `documentHtml` changes identity and a
  // `.cmir` asked for before then is rendered again with it.
  const [storedCmir, setStoredCmir] = useState<StoredCmir | null>(storedCmirIfLoaded)

  const documentHtml = useCallback(
    (doc: ReasonDocument) => {
      // An edit made this session wins over the stored copy: switching tabs and
      // back must not hand the editor the version from before you typed.
      const open = openHtmlRef.current.get(doc.id)
      if (open !== undefined) return open
      const converter = storedCmir ?? storedCmirIfLoaded()
      if (converter) return converter.storedContentToHtml(doc)
      // An HTML row needs no conversion. A `.cmir` does: the editor screen
      // imports the engine itself, so this is only reached if it has not run
      // yet, and it renders again once the engine is in.
      if (!isCmirContent(doc)) return doc.content ?? ""
      void loadStoredCmir().then(setStoredCmir)
      return ""
    },
    [storedCmir],
  )

  const downloadDocument = useCallback(
    async (id: number): Promise<DownloadOutcome> => {
      const row = documents.find((d) => d.id === id)
      if (!row || row.isFolder) return { ok: false, error: "That file could not be found." }
      const doc = await loadDocumentContent(row)
      if (!doc) return { ok: false, error: `${row.title || "This file"} could not be loaded.` }
      try {
        const { htmlToDocxBytes } = await loadStoredCmir()
        const bytes = await htmlToDocxBytes(documentHtml(doc))
        triggerDocxDownload(bytes, docxDownloadFilename(doc.title))
        return { ok: true }
      } catch (error) {
        console.error("[reason-docs] could not convert document to .docx", error)
        return {
          ok: false,
          error: `${doc.title || "This file"} could not be downloaded (${
            error instanceof Error ? error.message : String(error)
          }).`,
        }
      }
    },
    [documents, documentHtml, loadDocumentContent],
  )

  // Read-only, so no `documentHtml`-style live-edit lookup: a topic starter's
  // `content`/`format` are whatever the catalogue handed the tree, unlike an
  // owned document which may have an unsaved in-session edit.
  const downloadTopicDocument = useCallback(async (row: TopicStarterItem): Promise<DownloadOutcome> => {
    if (row.isFolder) return { ok: false, error: "That file could not be found." }
    const item = await loadTopicContent(row)
    if (!item) return { ok: false, error: `${row.title || "This file"} could not be loaded.` }
    try {
      // `topicStarterHtml` is `storedContentToHtml` under another name.
      const { htmlToDocxBytes, storedContentToHtml } = await loadStoredCmir()
      const bytes = await htmlToDocxBytes(storedContentToHtml(item))
      triggerDocxDownload(bytes, docxDownloadFilename(item.title))
      return { ok: true }
    } catch (error) {
      console.error("[reason-docs] could not convert topic starter to .docx", error)
      return {
        ok: false,
        error: `${item.title || "This file"} could not be downloaded (${
          error instanceof Error ? error.message : String(error)
        }).`,
      }
    }
  }, [loadTopicContent])

  const updateContent = useCallback(
    (id: number, html: string) => {
      // A file that just left the tree (deleted, or another account signed in)
      // still gets the editor's last pending edit as its tab closes. Saving it
      // would only 404 and replace the line that offers the unsaved copy.
      if (!documentsRef.current.some((d) => d.id === id)) return
      const doc = documents.find((d) => d.id === id)
      // Never save over a file whose content this client has not loaded.
      if (doc && isIndexOnlyDocument(doc)) return
      openHtmlRef.current.set(id, html)
      // The first edit starts from the text this tab loaded.
      if (doc) saveQueue.startFrom(id, doc.content ?? "")

      if (!doc || !isCmirContent(doc)) {
        // HTML row: the editor's own output *is* the stored form.
        setDocuments((prev) => prev.map((d) => (d.id === id ? { ...d, content: html } : d)))
        saveDocument(id, { content: html })
        return
      }

      // `.cmir` row: gzip the document on its own debounce rather than on this
      // keystroke, and coalesce — only the last HTML for this document is ever
      // encoded.
      const existing = encodeTimersRef.current.get(id)
      if (existing) clearTimeout(existing)
      pendingCmirRef.current.set(id, html)
      encodeTimersRef.current.set(
        id,
        setTimeout(() => {
          encodeTimersRef.current.delete(id)
          const latest = pendingCmirRef.current.get(id)
          if (latest === undefined) return
          pendingCmirRef.current.delete(id)
          void loadStoredCmir()
            .then(({ htmlToStoredCmir }) => htmlToStoredCmir(latest))
            .then((content) => {
              setDocuments((prev) => prev.map((d) => (d.id === id ? { ...d, content } : d)))
              saveDocument(id, { content })
            })
            .catch((error) => {
              // Leave the stored file alone rather than overwriting a readable
              // `.cmir` with something that failed to encode.
              console.error("[reason-docs] could not re-encode document as .cmir", error)
            })
        }, CMIR_ENCODE_DELAY_MS),
      )
    },
    [documents, saveDocument, saveQueue],
  )

  const showTopicDocument = useCallback((item: TopicStarterItem) => {
    const tab = topicTabId(item.id)
    setTopicTabItems((prev) => new Map(prev).set(item.id, item))
    setOpenTabs((prev) => (prev.includes(tab) ? prev : [...prev, tab]))
    setActiveTab(tab)
  }, [])

  // Bumps on every select so a slower by-path for an earlier click cannot
  // reopen that file over the one the reader just picked (lean catalogue
  // rows are index-only until by-path returns).
  const topicSelectGenRef = useRef(0)

  // A row from the file index has no content yet: load it, then open it.
  const selectTopicDocument = useCallback(
    (item: TopicStarterItem) => {
      const gen = ++topicSelectGenRef.current
      if (!isIndexOnly(item)) return showTopicDocument(item)
      void loadTopicContent(item).then((loaded) => {
        if (gen !== topicSelectGenRef.current) return
        if (loaded) showTopicDocument(loaded)
      })
    },
    [showTopicDocument, loadTopicContent],
  )

  const importFiles = useCallback(
    async (files: readonly File[], parentId: number | null = null): Promise<ImportOutcome> => {
      const created: ReasonDocument[] = []
      const failures: string[] = []
      if (files.length === 0) return { created, failures }

      setImporting(true)
      try {
        for (const file of files) {
          try {
            // Convert before the request so a file that cannot be read leaves
            // no empty row behind.
            const { fileToStoredCmir } = await loadStoredCmir()
            const imported = await fileToStoredCmir(file)
            // A Word file names its author; without one the server uses yours.
            const author = /\.docx$/i.test(file.name)
              ? await import("@debate-ai/card-parser")
                  .then(async ({ readDocxAuthor }) => readDocxAuthor(await file.arrayBuffer()))
                  .catch(() => null)
              : null
            const res = await fetch("/api/doc/documents", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ ...imported, parentId, isFolder: false, ...(author ? { author } : {}) }),
            })
            if (!res.ok) throw new Error(`the server refused it (${res.status})`)
            const row: ReasonDocument = await res.json()
            created.push({ ...row, format: STORED_FORMATS.cmir })
          } catch (error) {
            failures.push(
              error instanceof DebateEditorImportError
                ? error.message
                : `${file.name} could not be uploaded (${
                    error instanceof Error ? error.message : String(error)
                  }).`,
            )
          }
        }
      } finally {
        setImporting(false)
      }

      if (created.length > 0) {
        setDocuments((prev) => [...created, ...prev])
        openDocument(created[0]!.id)
      }
      return { created, failures }
    },
    [openDocument],
  )

  const importToImportedFolder = useCallback(
    async (files: readonly File[]): Promise<ImportOutcome> => {
      // The server's index, not `documents`: this runs on a page that may
      // never have loaded the tree, and a second "Imported" folder made
      // because the tree hadn't painted yet would be worse than a request.
      const index = await refreshMyFilesIndex({ storage: null })
      let folderId = index
        ? findImportedFolder(index.items)
        : findImportedFolder(documents.filter((doc) => doc.isFolder))
      if (folderId === null) {
        try {
          const res = await fetch("/api/doc/documents", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ title: IMPORTED_FOLDER_TITLE, content: "", parentId: null, isFolder: true }),
          })
          const created = res.ok ? ((await res.json()) as ReasonDocument) : null
          if (created && typeof created.id === "number") {
            folderId = created.id
            setDocuments((prev) => (prev.some((d) => d.id === created.id) ? prev : [created, ...prev]))
          }
        } catch {
          // Fall through: the file still imports, at the top level.
        }
      }
      return importFiles(files, folderId)
    },
    [documents, importFiles],
  )

  const openPublicByRef = useCallback(
    async (ref: string): Promise<boolean> => {
      // A shared link to a file this client already has — cached or fully
      // mirrored when the extension is installed — opens without the network.
      const cached = await resolveCachedTopic(ref)
      if (cached) {
        setTopicItems((prev) => withLoadedRow(prev, cached))
        selectTopicDocument(cached)
        return true
      }
      try {
        const res = await fetch(`/api/topic-starters/by-path?path=${encodeURIComponent(ref)}`)
        if (!res.ok) return false
        const data = (await res.json()) as { item?: TopicStarterItem }
        if (!data.item) return false
        void upsertCachedItem(data.item)
        setTopicItems((prev) => withLoadedRow(prev, data.item!))
        selectTopicDocument(data.item)
        return true
      } catch {
        return false
      }
    },
    [selectTopicDocument],
  )

  // Free what a suspended tab held: Debate Editor's saved state for it (the
  // whole doc plus its undo history) and this provider's copy of its HTML.
  // The row's stored content is the copy the tab comes back from, so a
  // `.cmir` edit still waiting for its encode is encoded first — if that
  // can't happen yet, the HTML copy stays until it can. Each tab is freed
  // once per suspension: one that comes back and is suspended again is
  // freed again.
  const freedTabsRef = useRef(new Set<number>())
  useEffect(() => {
    const suspended = new Set(suspendedTabs)
    for (const id of freedTabsRef.current) if (!suspended.has(id)) freedTabsRef.current.delete(id)
    for (const id of suspendedTabs) {
      if (freedTabsRef.current.has(id)) continue
      if (!isTopicTab(id)) {
        const pending = pendingCmirRef.current.get(id)
        if (pending !== undefined) {
          const engine = storedCmirIfLoaded()
          if (!engine) continue
          let content: string
          try {
            content = engine.htmlToStoredCmirSync(pending)
          } catch (error) {
            console.error("[reason-docs] could not re-encode document as .cmir", error)
            continue
          }
          const timer = encodeTimersRef.current.get(id)
          if (timer) clearTimeout(timer)
          encodeTimersRef.current.delete(id)
          pendingCmirRef.current.delete(id)
          setDocuments((prev) => prev.map((d) => (d.id === id ? { ...d, content } : d)))
          saveDocument(id, { content })
        }
        openHtmlRef.current.delete(id)
      }
      discardEditorState(editorContentKey(id))
      freedTabsRef.current.add(id)
    }
  }, [suspendedTabs, saveDocument])

  const dismissSaveRefusal = useCallback(() => setSaveRefusal(null), [setSaveRefusal])

  const downloadUnsavedCopies = useCallback(async (): Promise<DownloadOutcome> => {
    for (const copy of unsavedCopies) {
      try {
        const { htmlToDocxBytes } = await loadStoredCmir()
        triggerDocxDownload(await htmlToDocxBytes(copy.html), docxDownloadFilename(copy.title))
      } catch (error) {
        console.error("[reason-docs] could not convert an unsaved copy to .docx", error)
        return {
          ok: false,
          error: `Your copy of ${copy.title} could not be downloaded (${
            error instanceof Error ? error.message : String(error)
          }).`,
        }
      }
    }
    return { ok: true }
  }, [unsavedCopies])

  const value = useMemo<ReasonDocsContextValue>(
    () => ({
      documents,
      topicItems,
      openTabs,
      activeTab,
      activeId,
      topicDocument,
      tabTitle,
      loading,
      filesLoading,
      loaded,
      saving: saveState.saving,
      unsaved: saveState.pendingIds.length > 0,
      saveFailed: saveState.failedIds.length > 0,
      saveRefusal,
      dismissSaveRefusal,
      unsavedCopies,
      downloadUnsavedCopies,
      importing,
      ensureLoaded,
      openDocument,
      selectTab,
      closeTab,
      closeOtherTabs,
      closeTabsToRight,
      closeAllTabs,
      closeTabs: closeTabList,
      suspendedTabs,
      reopenClosedTab,
      canReopenTab,
      createDocument,
      deleteDocument,
      moveDocument,
      updateTitle,
      updateContent,
      selectTopicDocument,
      importFiles,
      importToImportedFolder,
      documentHtml,
      downloadDocument,
      downloadTopicDocument,
      openPublicByRef,
      copyTopicToDocuments,
      duplicateDocument,
      publishToTopics,
      deleteTopicStarter,
      moveTopicStarter,
      renameTopicStarter,
      createTopicFolder,
      proposeTopicChange,
      organizeTopicStarters,
    }),
    [
      documents,
      topicItems,
      openTabs,
      activeTab,
      activeId,
      topicDocument,
      tabTitle,
      loading,
      filesLoading,
      loaded,
      saveState,
      saveRefusal,
      dismissSaveRefusal,
      unsavedCopies,
      downloadUnsavedCopies,
      importing,
      ensureLoaded,
      openDocument,
      selectTab,
      closeTab,
      closeOtherTabs,
      closeTabsToRight,
      closeAllTabs,
      closeTabList,
      suspendedTabs,
      reopenClosedTab,
      canReopenTab,
      createDocument,
      deleteDocument,
      moveDocument,
      updateTitle,
      updateContent,
      selectTopicDocument,
      importFiles,
      importToImportedFolder,
      documentHtml,
      downloadDocument,
      downloadTopicDocument,
      openPublicByRef,
      copyTopicToDocuments,
      duplicateDocument,
      publishToTopics,
      deleteTopicStarter,
      moveTopicStarter,
      renameTopicStarter,
      createTopicFolder,
      proposeTopicChange,
      organizeTopicStarters,
    ],
  )

  return <ReasonDocsContext.Provider value={value}>{children}</ReasonDocsContext.Provider>
}

/** `item` followed by every row under it, parents before children — the
 *  order a copy has to be written in so each child's new parent exists.
 *  Only folders have children: a row pointing at a *file* as its parent is
 *  stray data, and is not copied along with that file. */
function subtreeOf<T extends { id: number; parentId: number | null; isFolder: boolean }>(items: readonly T[], item: T): T[] {
  const out: T[] = [item]
  const seen = new Set<number>([item.id])
  for (let i = 0; i < out.length; i++) {
    if (!out[i]!.isFolder) continue
    for (const row of items) {
      if (row.parentId === out[i]!.id && !seen.has(row.id)) {
        seen.add(row.id)
        out.push(row)
      }
    }
  }
  return out
}

/** The provider's value, or `null` outside it — for chrome such as the
 *  Ctrl/Cmd-K palette that also renders where no provider is mounted. */
export function useOptionalReasonDocs(): ReasonDocsContextValue | null {
  return useContext(ReasonDocsContext)
}

/** Throws outside the provider — every consumer renders under the root layout. */
export function useReasonDocs(): ReasonDocsContextValue {
  const ctx = useContext(ReasonDocsContext)
  if (!ctx) throw new Error("useReasonDocs must be used inside <ReasonDocsProvider>")
  return ctx
}
