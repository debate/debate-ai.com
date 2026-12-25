"use client"

/**
 * The REASON docs section of the app sidebar: an "Evidence Library" link to
 * the card search (`/research/cards`), then two collapsible sections,
 * Topic Starters (the public catalogue) and My Personal Documents (the
 * reader's own folder/file tree), stacked above the Videos library tree that
 * follows them in the app sidebar. Ported from quick search's REASON editor
 * sidebar (`packages/reason-editor-sidebar`'s `SidebarContent`), adapted to
 * this app's document model and primitives.
 *
 * There is no "Open Tabs" list here: the open files are the tab strip above
 * Debate Editor (`EditorTabStrip`), whose right-click menu closes and reopens
 * them. Each section remembers whether it was collapsed, per device.
 *
 * It is mounted only where the documents are the subject — `/reason-editor`
 * (replacing the library tree) and the cards workspace (stacked above that
 * tree) in the app sidebar (`lib/reason-docs/sidebar-routes.ts`). Cite
 * search (`/research/cards`, `/cite/{slug}`) keeps that column hidden beside
 * the icon rail; nested cards tools still open it. Elsewhere
 * the sidebar is that page's own nav: `/videos`, which renders its own
 * sidebar rather than the shell, shows the video library and nothing else.
 *
 * Picking a file anywhere routes to `/<username>/<file path>` for one of the
 * reader's own files (`/reason-editor?doc=<file path>` before the username is
 * known), or `/<topic code>/<file path>` for a public topic starter, which brings Debate Editor up
 * in the main column with that file loaded — see `ReasonDocsRouteSync` for why
 * the selection travels in the URL and not only in provider state, and
 * `lib/reason-docs/doc-path.ts` for how the file's own name becomes that URL.
 *
 * The live round sidebar (`/debate`) passes `openInPlace`: the same click
 * opens the file in the provider, but the address stays on the round so FIAT
 * keeps its own sidebar. Routing off `/debate` would swap that column for the
 * shared site sidebar.
 *
 * Files also arrive here: the Upload button and a drop onto the tree import
 * `.docx` (and `.cmir`, and plain text) as Debate Editor native files, so a card
 * document dropped in the sidebar is one click from opening in Debate Editor with
 * its cards, highlighting and comments intact.
 *
 * And they leave here: the row above the tree is where the open file is shared
 * with a contact (`ShareWithContacts`), next to New file / New folder /
 * Upload, so every action on a file is in the row the files are in. Any file
 * can also be shared from its own right-click menu, which opens it with the
 * share dialog up (`?shareOpen=1`).
 *
 * Files and Topic Starters trade rows by drag and drop (and by the same moves
 * in each row's right-click menu): a topic starter dragged onto Files becomes
 * the reader's own copy, and a file dragged onto Topic Starters is submitted
 * to the public share. Signed-in readers can also rename, move, delete and add
 * folders in Topic Starters, and ask the AI to organize it by argument (Aff
 * cases, Neg DA / CP / T / K); moderators' and admins' edits apply at once,
 * everyone else's go to the admin panel's approval queue. The File manager button opens the same files in the SVAR file
 * manager quick search uses (`FileManagerDialog`), for organising many files
 * at once; the Sort control orders the tree.
 */

import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { usePathname, useRouter } from "next/navigation"
import {
  ArrowDownUp,
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  FilePlus2,
  FolderKanban,
  FolderPlus,
  HardDrive,
  Library,
  Loader2,
  Sparkles,
  Upload,
} from "lucide-react"
import { toast } from "sonner"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../ui/primitives/dropdown-menu"
import { FILE_SORTS, FILE_SORT_LABELS, isFileSort, type FileSort } from "../lib/reason-docs/file-sort"
import { cn } from "../ui/lib/utils"
import { IMPORT_ACCEPT } from "../lib/debate-editor/import-files"
import {
  REASON_EDITOR_ROUTE,
  editorHrefForSelection,
  isEditorPathname,
  isReasonEditorPathname,
  topicCodeFromPathname,
  type ReasonDocsSelection,
} from "../lib/reason-docs/route-selection"
import { CARDS_ROUTE, isCardsWorkspacePath } from "../lib/reason-docs/sidebar-routes"
import { SHARE_OPEN_PARAM, ShareWithContacts } from "../editor/ShareWithContacts"
import { SellFileDialog } from "../market/SellFileDialog"
import { FileMetadataNote } from "./metadata/FileMetadataNote"
import { useReasonSession } from "../session"
import { FileManagerDialog } from "./file-manager/FileManagerDialog"
import { FileNotices, SaveRefusalLine } from "./file-manager/FileNotices"
import { FileTree } from "./file-manager/FileTree"
import { LocalFolderTree } from "./local-folders/LocalFolderTree"
import { useLocalFolders } from "./local-folders/use-local-folders"
import { useOpenLocalFile } from "./local-folders/use-open-local-file"
import { TopicStarterTree, type TopicStarterItem } from "./topic-starters/TopicStarterTree"
import { NewTopicFolderDialog, OrganizeTopicsDialog, type OrganizeState } from "./topic-starters/TopicStarterDialogs"
import type { TopicStarterChange } from "../lib/topic-starters/changes"
import { filterItemsByTopic } from "../lib/topic-starters/topic-scope"
import { DEFAULT_TOPIC_CODE } from "../lib/reason-docs/topic-doc-paths"
import { usePersonalUsername } from "./use-personal-username"
import { useReasonDocs } from "./ReasonDocsProvider"

// Lazy: the picker carries every resolution `debate-topics.json` has, which
// only matters once the Topic Starters section is open.
const TopicDocsPicker = lazy(() => import("./topic-starters/TopicDocsPicker").then((m) => ({ default: m.TopicDocsPicker })))
import type { ReasonDocument } from "./types"

/** Each section's collapse choice, per device. Both start open. */
const TOPICS_OPEN_STORAGE_KEY = "reason-editor-sidebar-topics-open"
const FILES_OPEN_STORAGE_KEY = "reason-editor-sidebar-files-open"
const SORT_STORAGE_KEY = "reason-editor-sidebar-sort"
/** Fraction of the shared sidebar height the Topic Starters section takes
 *  (0-1). The rest is My Personal Documents. Saved per device so a drag
 *  between the two survives a reload. */
const TOPIC_SPLIT_STORAGE_KEY = "reason-editor-sidebar-topic-split"

/** A section's stored collapse choice; open when there is none (or storage
 *  is unavailable — private mode). */
function loadSectionOpen(key: string): boolean {
  try {
    return localStorage.getItem(key) !== "false"
  } catch {
    return true
  }
}

function saveSectionOpen(key: string, open: boolean) {
  try {
    localStorage.setItem(key, String(open))
  } catch {
    // Storage unavailable — the toggle still works for this visit, it just
    // won't be remembered.
  }
}

/** The split the user last dragged the handle to, or the default 50/50. */
function loadTopicSplit(): number {
  try {
    const stored = localStorage.getItem(TOPIC_SPLIT_STORAGE_KEY)
    // `Number(null)` is 0, so a first visit must not read as "dragged to the top".
    if (stored === null || stored.trim() === "") return 0.5
    const raw = Number(stored)
    if (!Number.isFinite(raw)) return 0.5
    return clampTopicSplit(raw)
  } catch {
    return 0.5
  }
}

function saveTopicSplit(split: number) {
  try {
    localStorage.setItem(TOPIC_SPLIT_STORAGE_KEY, String(split))
  } catch {
    // Storage unavailable — the drag still works for this visit.
  }
}

/** The narrowest share of the split either section may be dragged to. */
const MIN_TOPIC_SPLIT = 0.1
const MAX_TOPIC_SPLIT = 0.9
/** How far one arrow-key press moves the split. */
const TOPIC_SPLIT_KEY_STEP = 0.05

/** Clamps a split to the usable range, rounded to 0.1% so the stored value
 *  and the two sections' shares stay tidy (no `0.19999999999999996`). */
export function clampTopicSplit(split: number): number {
  return roundSplit(Math.min(MAX_TOPIC_SPLIT, Math.max(MIN_TOPIC_SPLIT, split)))
}

function roundSplit(split: number): number {
  return Math.round(split * 1000) / 1000
}

/**
 * The split a pointer at `clientY` asks for: its distance down the two
 * sections' combined box (Topic Starters' top edge to My Personal Documents'
 * bottom edge), as a fraction of that box, clamped so neither section
 * shrinks past what its header needs. A zero-height box (not laid out yet)
 * leaves the split where it was.
 */
export function topicSplitFromPointer(clientY: number, top: number, bottom: number, current: number): number {
  const height = bottom - top
  if (!(height > 0)) return current
  return clampTopicSplit((clientY - top) / height)
}

/**
 * The draggable bar between Topic Starters and My Personal Documents when both
 * are open and the two are sharing the sidebar's height (the `fill` case, in
 * the app sidebar and the Research Workspace). It is a separator: pointer
 * events (mouse, touch and pen alike) on it, a hit area either side, and it
 * drags the split between the two sections. Arrow keys move it too. Outside
 * the shared-height case the two keep their own fixed heights and this is not
 * rendered — there is nothing to resize.
 *
 * The drag's move/up listeners go on the document only for the length of a
 * drag (added on pointer-down, removed on up/cancel), so the split follows the
 * pointer even once it leaves the 8px bar. `touch-action: none` stops a touch
 * drag from scrolling the sidebar instead, and `user-select: none` keeps a
 * drag from turning into a text selection.
 */
function TopicSplitHandle({
  split,
  dragging,
  onDragStart,
  onDragMove,
  onDragEnd,
  onStep,
}: {
  split: number
  dragging: boolean
  onDragStart: () => void
  onDragMove: (clientY: number) => void
  onDragEnd: () => void
  onStep: (delta: number) => void
}) {
  /** Detaches the in-progress drag's document listeners, if any. */
  const detachRef = useRef<(() => void) | null>(null)
  useEffect(() => () => detachRef.current?.(), [])

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return
    event.preventDefault()
    detachRef.current?.()
    onDragStart()
    const move = (e: PointerEvent) => {
      e.preventDefault()
      onDragMove(e.clientY)
    }
    const end = () => {
      detach()
      onDragEnd()
    }
    const detach = () => {
      document.removeEventListener("pointermove", move)
      document.removeEventListener("pointerup", end)
      document.removeEventListener("pointercancel", end)
      detachRef.current = null
    }
    document.addEventListener("pointermove", move)
    document.addEventListener("pointerup", end)
    document.addEventListener("pointercancel", end)
    detachRef.current = detach
  }

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowUp") onStep(-TOPIC_SPLIT_KEY_STEP)
    else if (event.key === "ArrowDown") onStep(TOPIC_SPLIT_KEY_STEP)
    else return
    event.preventDefault()
  }

  return (
    <div
      data-topic-split-handle
      className={cn(
        "group relative h-2 shrink-0 cursor-row-resize -my-1 select-none touch-none",
        dragging && "bg-primary/5",
      )}
      style={{ touchAction: "none" }}
      role="separator"
      tabIndex={0}
      aria-orientation="horizontal"
      aria-label="Resize Topic Starters and My Personal Documents"
      aria-valuemin={MIN_TOPIC_SPLIT * 100}
      aria-valuemax={MAX_TOPIC_SPLIT * 100}
      aria-valuenow={Math.round(split * 100)}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
    >
      <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 px-2">
        <div
          className={cn(
            "mx-auto h-1 w-8 rounded-full bg-border transition-colors",
            dragging ? "bg-primary" : "group-hover:bg-primary/60",
          )}
        />
      </div>
    </div>
  )
}
/**
 * The "Evidence library" row above Topic Starters: one click to the card
 * search at `/research/cards` (the Research Workspace), the same page these
 * panels sit beside there. A plain link row rather than a section — the
 * search is a page, not a tree. Marked current anywhere in that subtree, and
 * a real `href` so middle-click and "open in new tab" still work.
 */
function EvidenceLibraryLink({ active, onNavigate }: { active: boolean; onNavigate: () => void }) {
  return (
    <a
      href={CARDS_ROUTE}
      onClick={(event) => {
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
        event.preventDefault()
        onNavigate()
      }}
      aria-current={active ? "page" : undefined}
      title="Search evidence cards"
      className={cn(
        "mx-1 flex shrink-0 items-center gap-1.5 rounded-md px-1 py-1 text-xs font-semibold uppercase tracking-wide",
        active ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
      )}
    >
      <Library className="h-3.5 w-3.5 shrink-0" />
      <span className="truncate">Evidence Library</span>
    </a>
  )
}

/** One collapsible section: a chevron header (with any `actions` beside it)
 *  over a body that scrolls within a bounded box. When `flex` is a number the
 *  body takes that fraction of the shared height the two open sections split;
 *  a falsy `flex` (0) gives the body a fixed height, since the sidebar scrolls
 *  as a whole there and a flexible box would be squeezed to nothing by the
 *  section under it. */
function SidebarSection({
  title,
  open,
  onToggle,
  actions,
  flex,
  children,
  onResizeHandle,
  sectionKey,
}: {
  sectionKey?: string
  title: string
  open: boolean
  onToggle: () => void
  actions?: ReactNode
  flex: number
  /** A drag handle drawn on this section's top edge, between it and the one
   *  above. Omitted for the top section (Topic Starters). */
  onResizeHandle?: ReactNode
  children: ReactNode
}) {
  return (
    // The split is applied to the section itself (`flex: <share> 1 0`): two
    // `flex-1` sections would always split the column 50/50 whatever share
    // their bodies asked for.
    <section
      data-sidebar-section={sectionKey}
      className="flex min-h-0 flex-col"
      style={open && flex > 0 ? { flex: `${flex} 1 0px` } : undefined}
    >
      {onResizeHandle}
      <div className="flex items-center gap-1 px-1">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className="flex min-w-0 flex-1 items-center gap-1 rounded-md px-1 py-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground hover:text-foreground"
        >
          {open ? <ChevronDown className="h-3.5 w-3.5 shrink-0" /> : <ChevronRight className="h-3.5 w-3.5 shrink-0" />}
          <span className="truncate">{title}</span>
        </button>
        {open && actions}
      </div>
      {/* Where these sections are the whole column the open ones share its
          height; everywhere else each keeps a definite height, since the
          sidebar scrolls as a whole there and a flexible box would be
          squeezed to nothing by the Videos tree under it. */}
      {open && (
        <div
          className={cn("flex min-h-0 flex-col", flex > 0 ? "flex-1" : "h-[300px] max-h-[25vh] md:max-h-[40vh]")}
        >
          {children}
        </div>
      )}
    </section>
  )
}

/** The Files tree's sort, per device like the other view choices here. */
function loadSort(): FileSort {
  try {
    const raw = localStorage.getItem(SORT_STORAGE_KEY)
    return isFileSort(raw) ? raw : "name"
  } catch {
    return "name"
  }
}

/** The pieces of the docs sidebar a host can ask for. */
export type ReasonDocsSidebarSection = "evidence" | "topics" | "files"

export interface ReasonDocsSidebarPanelsProps {
  className?: string
  /**
   * Which pieces to render, all three by default. The live round sidebar
   * (`/debate`) passes `["files"]` to embed just My Personal Documents — the
   * same section, state and actions as here — beneath its own sections. With
   * Topic Starters absent there is no split to resize, and nothing about the
   * Topic Starters catalogue is requested.
   */
  sections?: readonly ReasonDocsSidebarSection[]
  /**
   * Take the height the container gives instead of the panels' own fixed one.
   *
   * Passed on `/research/cards`, where these panels are a column of their own
   * inside the page and so own its full height. Left off where something else sits
   * below them in a scrolling column (`/reason-editor`'s sidebar, and the
   * strip above the editor below `md`): a flexible box there is squeezed to
   * nothing by the nav tree under it.
   */
  fill?: boolean
  /**
   * Open the file without leaving this page. The live round (`/debate`) sets
   * this so a click stays in FIAT: the provider still opens the file, and
   * `onOpenedInPlace` tells the host to show it in the round's main column.
   */
  openInPlace?: boolean
  /** Fired after an in-place open, including New document and Upload. */
  onOpenedInPlace?: () => void
}

export function ReasonDocsSidebarPanels({
  className,
  fill = false,
  sections,
  openInPlace = false,
  onOpenedInPlace,
}: ReasonDocsSidebarPanelsProps) {
  const showEvidence = !sections || sections.includes("evidence")
  const showTopics = !sections || sections.includes("topics")
  const showFiles = !sections || sections.includes("files")
  const router = useRouter()
  const pathname = usePathname()
  const {
    documents,
    topicItems,
    activeId,
    loading,
    filesLoading,
    ensureLoaded,
    openDocument,
    createDocument,
    deleteDocument,
    moveDocument,
    saveRefusal,
    dismissSaveRefusal,
    unsavedCopies,
    downloadUnsavedCopies,
    updateTitle,
    selectTopicDocument,
    importFiles,
    importToImportedFolder,
    importing,
    downloadDocument,
    downloadTopicDocument,
    copyTopicToDocuments,
    duplicateDocument,
    publishToTopics,
    deleteTopicStarter,
    moveTopicStarter,
    renameTopicStarter,
    createTopicFolder,
    proposeTopicChange,
    organizeTopicStarters,
  } = useReasonDocs()
  const username = usePersonalUsername()
  /** Folders on this computer, shown under the files in the desktop app only. */
  const localFolders = useLocalFolders()

  const [topicsOpen, setTopicsOpen] = useState(true)
  const [filesOpen, setFilesOpen] = useState(true)
  /** Whether the stored collapse choices have been read yet. */
  const [hydrated, setHydrated] = useState(false)
  /** Last render's My Outlines (`/reason-editor`) membership — entering that
   *  view expands My Personal Documents even if the reader had collapsed it. */
  const wasReasonEditorRef = useRef(false)
  /** What the last upload couldn't take, shown under the tree until the next
   *  one. Silence would leave a reader watching a file that never appears. */
  const [importErrors, setImportErrors] = useState<string[]>([])
  /** Why the last download failed, shown the same way until the next attempt. */
  const [downloadError, setDownloadError] = useState<string | null>(null)
  /** Same as `downloadError`, for the Topic Starters panel — kept separate so
   *  a failure in one panel isn't shown under the other. */
  const [topicDownloadError, setTopicDownloadError] = useState<string | null>(null)
  const uploadInputRef = useRef<HTMLInputElement>(null)
  const [sort, setSort] = useState<FileSort>("name")
  const [fileManagerOpen, setFileManagerOpen] = useState(false)
  /** The file whose "Sell…" dialog is open. */
  const [sellingId, setSellingId] = useState<number | null>(null)
  const { isAuthenticated, accountExportHref } = useReasonSession()
  /** Moderators and admins edit Topic Starters directly; everyone else's
   *  edits go to them for approval. Only changes wording — the server decides. */
  const [canEditTopics, setCanEditTopics] = useState(false)
  /** The folder a "New folder" dialog creates in (`null` = top level); undefined when closed. */
  const [newFolderParent, setNewFolderParent] = useState<number | null | undefined>(undefined)
  const [organize, setOrganize] = useState<OrganizeState>({ phase: "closed" })
  const [organizeChange, setOrganizeChange] = useState<TopicStarterChange | null>(null)
  const [sendingOrganize, setSendingOrganize] = useState(false)
  /** Fraction of the shared sidebar height the Topic Starters section takes
   *  (0-1). Only meaningful when both sections are open and `fill`, where the
   *  two split the column; elsewhere each keeps its own fixed height. */
  const [topicSplit, setTopicSplit] = useState(0.5)
  /** Whether the handle is being dragged right now. */
  const [dragging, setDragging] = useState(false)

  useEffect(() => {
    if (!isAuthenticated || !showTopics) {
      setCanEditTopics(false)
      return
    }
    let cancelled = false
    fetch("/api/admin/me", { credentials: "include" })
      .then((res) => (res.ok ? (res.json() as Promise<{ canEditContent?: boolean }>) : null))
      .then((data) => {
        if (!cancelled) setCanEditTopics(Boolean(data?.canEditContent))
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [isAuthenticated, showTopics])

  // Collapse state and sort are per-device view preferences; read after
  // mount so the SSR markup stays deterministic.
  useEffect(() => {
    setTopicsOpen(loadSectionOpen(TOPICS_OPEN_STORAGE_KEY))
    setFilesOpen(loadSectionOpen(FILES_OPEN_STORAGE_KEY))
    setSort(loadSort())
    setTopicSplit(loadTopicSplit())
    setHydrated(true)
  }, [])

  // My Outlines (`/reason-editor`) opens personal files expanded: force the
  // section open on arrival, including a soft nav from Shared Cites where
  // these panels stay mounted. Collapses while already there stay collapsed
  // until the reader leaves and comes back.
  useEffect(() => {
    if (!hydrated) return
    const onReasonEditor = isReasonEditorPathname(pathname)
    if (onReasonEditor && !wasReasonEditorRef.current) {
      setFilesOpen(true)
      saveSectionOpen(FILES_OPEN_STORAGE_KEY, true)
    }
    wasReasonEditorRef.current = onReasonEditor
  }, [hydrated, pathname])

  const onEditorRoute = isEditorPathname(pathname)
  // The topic the reader is browsing (`vcx27` on `/vcx27/...`), which
  // every starter link keeps; `null` off a topic address, for the default.
  const topicCode = topicCodeFromPathname(pathname)
  // Each format / year / topic has its own tree: the rows filed under the
  // topic on screen (the default topic off a topic address). See
  // `lib/topic-starters/topic-scope`.
  const treeTopicCode = topicCode ?? DEFAULT_TOPIC_CODE
  const topicTreeItems = useMemo(() => filterItemsByTopic(topicItems, treeTopicCode), [topicItems, treeTopicCode])

  /** The open document, which is what the share control shares. */
  const activeDocument = useMemo(
    () => (activeId == null ? null : documents.find((doc) => doc.id === activeId) ?? null),
    [documents, activeId],
  )

  // Nothing is fetched until a section is actually on screen, so a reader who
  // collapses both makes no document requests at all — which is why this
  // waits for the stored choices rather than acting on the open defaults.
  const anyOpen = (showTopics && topicsOpen) || (showFiles && filesOpen)
  useEffect(() => {
    if (hydrated && anyOpen) ensureLoaded()
  }, [hydrated, anyOpen, ensureLoaded])

  const toggleTopics = () => {
    setTopicsOpen(!topicsOpen)
    saveSectionOpen(TOPICS_OPEN_STORAGE_KEY, !topicsOpen)
  }

  const toggleFiles = () => {
    setFilesOpen(!filesOpen)
    saveSectionOpen(FILES_OPEN_STORAGE_KEY, !filesOpen)
  }

  /** Whether the two sections are sharing the sidebar's height — the only
   *  case the resize handle exists. Both must be open and the container must
   *  have given its height to them (`fill`). */
  const shareHeight = fill && showTopics && showFiles && topicsOpen && filesOpen
  /** The split is only applied while both are open; collapsing one restores
   *  the other to fill the column. */
  const topicsFlex = shareHeight ? topicSplit : 0
  const filesFlex = shareHeight ? roundSplit(1 - topicSplit) : 0

  /** The panels' root, to find the two sections' boxes during a drag. */
  const rootRef = useRef<HTMLDivElement>(null)
  /** The split as of the last drag move or key press, saved when it ends. */
  const splitRef = useRef(topicSplit)
  splitRef.current = topicSplit

  /** Start a drag on the handle: the pointer moves are on the document. */
  const onSplitStart = useCallback(() => setDragging(true), [])
  const onSplitMove = useCallback(
    (clientY: number) => {
      if (!shareHeight) return
      const root = rootRef.current
      const topics = root?.querySelector('[data-sidebar-section="topics"]')
      const files = root?.querySelector('[data-sidebar-section="files"]')
      if (!topics || !files) return
      const next = topicSplitFromPointer(
        clientY,
        topics.getBoundingClientRect().top,
        files.getBoundingClientRect().bottom,
        splitRef.current,
      )
      splitRef.current = next
      setTopicSplit(next)
    },
    [shareHeight],
  )
  const onSplitEnd = useCallback(() => {
    setDragging(false)
    saveTopicSplit(splitRef.current)
  }, [])
  const onSplitStep = useCallback((delta: number) => {
    const next = clampTopicSplit(splitRef.current + delta)
    splitRef.current = next
    setTopicSplit(next)
    saveTopicSplit(next)
  }, [])

  /** A new document has no id until the POST resolves, so its hop carries no
   *  selection — `createDocument` opens the created file itself. */
  const goToBlankEditor = useCallback(() => {
    if (openInPlace) {
      onOpenedInPlace?.()
      return
    }
    if (!onEditorRoute) router.push(REASON_EDITOR_ROUTE)
  }, [openInPlace, onOpenedInPlace, onEditorRoute, router])

  /**
   * Carries a selection into the editor's main column, as a URL the editor
   * route can reopen on its own: `?doc=<file name>` for an owned document,
   * `?topic=<file name>` for a public topic starter. The name comes from the
   * tree the file is in, folders included, so the link reads as the file's own
   * path rather than a row id.
   *
   * The provider state set alongside this makes the switch immediate on a
   * client-side hop; the URL is what makes the same click survive a reload, a
   * shared link, or a hard navigation (`/videos` is a different layout
   * branch), so Debate Editor always comes up with *that* file rather than
   * whatever the editor would otherwise fall back to.
   *
   * Already on the route, nothing is routed at all: the provider has the file
   * open, and `ReasonDocsRouteSync` renames the address bar in place. Routing
   * would mean a Next route change between `/reason-editor/<a>` and
   * `/reason-editor/<b>`, which remounts Debate Editor — ten files opened in a
   * row would be ten editor remounts, and ten Back presses to leave.
   */
  const goToEditor = useCallback(
    (selection: ReasonDocsSelection, extraItems: readonly ReasonDocument[] = []) => {
      // Already on the editor: the provider has the file open, and
      // `ReasonDocsRouteSync` renames the address bar with `replaceState`.
      // `router.replace` between `/vcx27/<a>` and `/vcx27/<b>` is a Next soft
      // navigation that remounts Debate Editor — and, with lean index-only
      // Topic Starters (bodies still loading via by-path), races RouteSync's
      // own URL rewrite into a replaceState/navigation ping-pong that walks
      // files until the main thread freezes.
      if (onEditorRoute) return
      // Stay on `/debate`: a hop to `/<username>/…` leaves FIAT and mounts
      // the shared site sidebar around Debate Editor.
      if (openInPlace) {
        onOpenedInPlace?.()
        return
      }
      // `extraItems` covers a file whose row hasn't reached state yet — a
      // just-uploaded one — so its link is its name rather than its id.
      const href = editorHrefForSelection(
        selection,
        selection.kind === "document" ? [...extraItems, ...documents] : topicItems,
        topicCode,
        username,
      )
      router.push(href)
    },
    [onEditorRoute, openInPlace, onOpenedInPlace, router, documents, topicItems, topicCode, username],
  )

  /**
   * Takes files from the Upload button or a drop onto the tree.
   *
   * Everything becomes a Debate Editor native file on the way in — the sidebar
   * never stores a `.docx` as-is and never runs it through the card parser, so
   * an imported Verbatim document keeps its cards, highlighting and comments
   * (`lib/debate-editor/stored-cmir.ts`). The first file imported is opened, which
   * is what makes uploading and clicking one file the same gesture.
   */
  const uploadFiles = useCallback(
    async (files: readonly File[], parentId: number | null) => {
      if (files.length === 0) return
      setImportErrors([])
      const { created, failures } = await importFiles(files, parentId)
      setImportErrors(failures)
      const first = created[0]
      if (first) goToEditor({ kind: "document", id: first.id }, created)
    },
    [importFiles, goToEditor],
  )

  const downloadFile = useCallback(
    (id: number) => {
      setDownloadError(null)
      void downloadDocument(id).then((result) => {
        if (!result.ok) setDownloadError(result.error)
      })
    },
    [downloadDocument],
  )

  // The copy of a file deleted elsewhere that this tab had edited: its
  // failure goes under the tree like any other download's.
  const downloadUnsaved = useCallback(() => {
    setDownloadError(null)
    void downloadUnsavedCopies().then((result) => {
      if (!result.ok) setDownloadError(result.error)
    })
  }, [downloadUnsavedCopies])

  const downloadTopicFile = useCallback(
    (item: TopicStarterItem) => {
      setTopicDownloadError(null)
      void downloadTopicDocument(item).then((result) => {
        if (!result.ok) setTopicDownloadError(result.error)
      })
    },
    [downloadTopicDocument],
  )

  const chooseSort = useCallback((next: FileSort) => {
    setSort(next)
    try {
      localStorage.setItem(SORT_STORAGE_KEY, next)
    } catch {
      // See above — the order holds for this visit.
    }
  }, [])

  const openFile = useCallback(
    (id: number) => {
      openDocument(id)
      goToEditor({ kind: "document", id })
    },
    [openDocument, goToEditor],
  )

  const { open: openLocalFile, openExternally: openLocalFileExternally } = useOpenLocalFile({
    documents,
    importToImportedFolder,
    openDocument: openFile,
    openImported: (created) => {
      const first = created[0]
      if (first) goToEditor({ kind: "document", id: first.id }, created)
    },
  })

  const openTopic = useCallback(
    (item: TopicStarterItem) => {
      selectTopicDocument(item)
      goToEditor({ kind: "topic", id: item.id })
    },
    [selectTopicDocument, goToEditor],
  )

  /** "Share…" on a row: open the file with the share dialog already up. The
   *  dialog lives on the editor page (sharing starts a live session in the
   *  editor), so the file has to be open there first. */
  const shareFile = useCallback(
    (id: number) => {
      openDocument(id)
      const href = editorHrefForSelection({ kind: "document", id }, documents, null, username)
      const withShare = `${href}${href.includes("?") ? "&" : "?"}${SHARE_OPEN_PARAM}=1`
      if (onEditorRoute) router.replace(withShare)
      else router.push(withShare)
    },
    [openDocument, documents, onEditorRoute, router, username],
  )

  /** A topic starter into the reader's own files — the drop from Topic
   *  Starters onto Files, "Save to my files", and (with `open`) "Edit a copy". */
  const saveTopicCopy = useCallback(
    (item: TopicStarterItem, parentId: number | null, open = false) => {
      void copyTopicToDocuments(item, parentId).then((result) => {
        if (!result.ok) {
          toast.error(result.error)
          return
        }
        const first = result.created.find((doc) => !doc.isFolder)
        if (open && first) {
          openDocument(first.id)
          goToEditor({ kind: "document", id: first.id }, result.created)
        } else {
          toast.success(`Saved ${item.title} to your files.`)
        }
      })
    },
    [copyTopicToDocuments, openDocument, goToEditor],
  )

  const saveTopicCopyById = useCallback(
    (topicId: number, parentId: number | null) => {
      const item = topicItems.find((t) => t.id === topicId)
      if (item) saveTopicCopy(item, parentId)
    },
    [topicItems, saveTopicCopy],
  )

  const duplicateFile = useCallback(
    (id: number, parentId?: number | null) => {
      void duplicateDocument(id, parentId).then((result) => {
        if (!result.ok) toast.error(result.error)
      })
    },
    [duplicateDocument],
  )

  const publishFile = useCallback(
    (id: number, topicParentId: number | null = null) => {
      void publishToTopics(id, topicParentId, treeTopicCode).then((result) => {
        if (!result.ok) toast.error(result.error)
        else if (result.pending) toast.success(`Sent ${result.title} to the moderators to add to Topic Starters.`)
        else toast.success(`Added ${result.title} to Topic Starters.`)
      })
    },
    [publishToTopics, treeTopicCode],
  )

  /** The toast for a Topic Starters edit: done (moderators), sent for
   *  approval (everyone else), or why it failed. */
  const reportTopicChange = useCallback(
    (result: { ok: true; pending: boolean } | { ok: false; error: string }, done: string, proposed: string) => {
      if (!result.ok) toast.error(result.error)
      else toast.success(result.pending ? `${proposed} Sent to the moderators for approval.` : done)
    },
    [],
  )

  const deleteTopic = useCallback(
    (id: number) => {
      const name = topicItems.find((t) => t.id === id)?.title || "Topic starter"
      void deleteTopicStarter(id).then((result) => reportTopicChange(result, `${name} deleted.`, `Delete ${name}?`))
    },
    [topicItems, deleteTopicStarter, reportTopicChange],
  )

  const moveTopic = useCallback(
    (id: number, parentId: number | null) => {
      const name = topicItems.find((t) => t.id === id)?.title || "Topic starter"
      void moveTopicStarter(id, parentId).then((result) => reportTopicChange(result, `${name} moved.`, `Move ${name}?`))
    },
    [topicItems, moveTopicStarter, reportTopicChange],
  )

  const renameTopic = useCallback(
    (id: number, title: string) => {
      void renameTopicStarter(id, title).then((result) => reportTopicChange(result, `Renamed to ${title}.`, `Rename to ${title}?`))
    },
    [renameTopicStarter, reportTopicChange],
  )

  const createFolder = useCallback(
    (title: string, parentId: number | null) => {
      void createTopicFolder(title, parentId, treeTopicCode).then((result) =>
        reportTopicChange(result, `Folder ${title} created.`, `New folder ${title}?`),
      )
    },
    [createTopicFolder, reportTopicChange, treeTopicCode],
  )

  /** "Organize by argument": ask the AI, then show its proposal to confirm. */
  const startOrganize = useCallback(() => {
    setOrganize({ phase: "loading" })
    setOrganizeChange(null)
    void organizeTopicStarters(treeTopicCode).then((result) => {
      if (!result.ok) {
        setOrganize({ phase: "error", error: result.error })
        return
      }
      setOrganizeChange(result.change)
      setOrganize({ phase: "ready", summary: result.summary, moves: result.moves, hasChange: result.change != null })
    })
  }, [organizeTopicStarters, treeTopicCode])

  const confirmOrganize = useCallback(() => {
    if (!organizeChange) return
    setSendingOrganize(true)
    void proposeTopicChange(organizeChange).then((result) => {
      setSendingOrganize(false)
      if (!result.ok) {
        setOrganize({ phase: "error", error: result.error })
        return
      }
      setOrganize({ phase: "closed" })
      toast.success(result.pending ? "Reorganization sent to the moderators for approval." : "Topic Starters organized by argument.")
    })
  }, [organizeChange, proposeTopicChange])

  /** The topic starter's own editor link, which anyone can open — the
   *  catalogue is public, unlike a reader's own files. */
  const copyTopicLink = useCallback(
    (item: TopicStarterItem) => {
      const href = editorHrefForSelection({ kind: "topic", id: item.id }, topicItems, topicCode)
      const url = `${window.location.origin}${href}`
      void navigator.clipboard
        ?.writeText(url)
        .then(() => toast.success("Link copied."))
        .catch(() => toast.error("The link could not be copied."))
    },
    [topicItems, topicCode],
  )

  const spinner = (
    <div className="flex justify-center py-8">
      <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
    </div>
  )

  const iconButton =
    "flex h-6 w-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"

  return (
    <div ref={rootRef} className={cn("flex min-h-0 flex-col gap-1", className)}>
      {showEvidence && (
        <EvidenceLibraryLink active={isCardsWorkspacePath(pathname)} onNavigate={() => router.push(CARDS_ROUTE)} />
      )}
      {showTopics && (
        <SidebarSection
          sectionKey="topics"
          title="Topic Starters"
          open={topicsOpen}
          onToggle={toggleTopics}
          flex={topicsFlex}
          actions={
            isAuthenticated ? (
              <>
                <button
                  type="button"
                  onClick={() => setNewFolderParent(null)}
                  title={canEditTopics ? "New folder" : "Suggest a new folder"}
                  className={iconButton}
                >
                  <FolderPlus className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={startOrganize}
                  disabled={organize.phase === "loading"}
                  title="Organize by argument (AI): Aff cases, Neg DA / CP / T / K"
                  aria-label="Organize by argument"
                  className={iconButton}
                >
                  {organize.phase === "loading" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                </button>
              </>
            ) : undefined
          }
        >
          <Suspense fallback={null}>
            <TopicDocsPicker className="shrink-0" />
          </Suspense>
          {/* The cached file index fills `topicItems` before the load finishes,
              so the tree shows at once; the spinner is only for a first visit. */}
          {loading && topicTreeItems.length === 0 ? (
            spinner
          ) : (
            <>
              <TopicStarterTree
                items={topicTreeItems}
                onSelect={openTopic}
                onDownload={downloadTopicFile}
                onSaveCopy={(item) => saveTopicCopy(item, null)}
                onEditCopy={(item) => saveTopicCopy(item, null, true)}
                onCopyLink={copyTopicLink}
                onPublish={publishFile}
                onMove={isAuthenticated ? moveTopic : undefined}
                onRename={isAuthenticated ? renameTopic : undefined}
                onDelete={isAuthenticated ? deleteTopic : undefined}
                onCreateFolder={isAuthenticated ? setNewFolderParent : undefined}
              />
              {topicDownloadError && (
                <p className="shrink-0 px-3 pb-2 text-xs text-destructive">{topicDownloadError}</p>
              )}
            </>
          )}
        </SidebarSection>
      )}

      {shareHeight && (
        <TopicSplitHandle
          split={topicSplit}
          dragging={dragging}
          onDragStart={onSplitStart}
          onDragMove={onSplitMove}
          onDragEnd={onSplitEnd}
          onStep={onSplitStep}
        />
      )}

      {showFiles && (
        <SidebarSection
          sectionKey="files"
          title="My Personal Documents"
          open={filesOpen}
          onToggle={toggleFiles}
          flex={filesFlex}
          actions={
            <>
              <button
                type="button"
                onClick={() => {
                  void createDocument(null, false)
                  goToBlankEditor()
                }}
                title="New document"
                className={iconButton}
              >
                <FilePlus2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => void createDocument(null, true)}
                title="New folder"
                className={iconButton}
              >
                <FolderPlus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => uploadInputRef.current?.click()}
                disabled={importing}
                title={`Upload a file (${IMPORT_ACCEPT})`}
                className={iconButton}
              >
                {importing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
              </button>
              {/* One JSON file of everything this editor saved to the account
                  (the host builds the link: `ReasonSession.accountExportHref`).
                  Signed out there is nothing on the account to download. */}
              {isAuthenticated && accountExportHref ? (
                <a
                  href={accountExportHref}
                  download
                  title="Download your documents, quick cards and flashcards (JSON)"
                  aria-label="Download my saved documents"
                  data-tool-data-export
                  className={iconButton}
                >
                  <Download className="h-3.5 w-3.5" />
                </a>
              ) : null}
              {localFolders.available && (
                <button
                  type="button"
                  onClick={() => void localFolders.add()}
                  disabled={localFolders.adding}
                  title="Add a folder from this computer"
                  aria-label="Add local folder"
                  className={iconButton}
                >
                  {localFolders.adding ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <HardDrive className="h-3.5 w-3.5" />
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => setFileManagerOpen(true)}
                title="File manager"
                className={iconButton}
              >
                <FolderKanban className="h-3.5 w-3.5" />
              </button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button type="button" title={`Sort: ${FILE_SORT_LABELS[sort]}`} aria-label="Sort files" className={iconButton}>
                    <ArrowDownUp className="h-3.5 w-3.5" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {FILE_SORTS.map((option) => (
                    <DropdownMenuItem key={option} onClick={() => chooseSort(option)}>
                      <Check className={cn("mr-2 h-4 w-4", sort === option ? "opacity-100" : "opacity-0")} />
                      {FILE_SORT_LABELS[option]}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
              {/* Sharing rides in this row rather than in the editor's own
                  header strip: it is a thing done to the open file, and this is
                  the row the file's other actions are in. Only on the editor
                  route — sharing starts a live co-editing session through the
                  Debate Editor engine, which is mounted by that page, so the
                  control would fail anywhere else. `?shareWith=` puts it
                  straight into the dialog, hence the Suspense. */}
              {onEditorRoute && activeDocument && (
                <Suspense>
                  <ShareWithContacts variant="icon" title={activeDocument.title} />
                </Suspense>
              )}
            </>
          }
        >
          {/* Only while there is nothing to show: the tree paints from the
              localStorage index at once and refreshes in place, without
              waiting for the Topic Starters catalogue. */}
          {filesLoading && documents.length === 0 ? (
            spinner
          ) : (
            <>
              <FileTree
                documents={documents}
                activeId={activeId}
                sort={sort}
                onSelect={openFile}
                onAdd={(parentId, isFolder) => void createDocument(parentId, isFolder)}
                onRename={updateTitle}
                onDelete={(id) => void deleteDocument(id)}
                onMove={(id, parentId) => void moveDocument(id, parentId)}
                onUpload={(files, parentId) => void uploadFiles(files, parentId)}
                onDownload={downloadFile}
                onDuplicate={duplicateFile}
                onShare={shareFile}
                onSell={isAuthenticated ? setSellingId : undefined}
                onPublish={publishFile}
                onImportTopic={saveTopicCopyById}
              />
              {localFolders.available && (
                <LocalFolderTree
                  folders={localFolders}
                  onOpenFile={(row) => void openLocalFile(row)}
                  onOpenExternally={openLocalFileExternally}
                  className="max-h-[50%] shrink-0"
                />
              )}
              {importErrors.length > 0 && (
                <ul className="shrink-0 space-y-1 px-3 pb-2 text-xs text-destructive">
                  {importErrors.map((message) => (
                    <li key={message}>{message}</li>
                  ))}
                </ul>
              )}
              {downloadError && <p className="shrink-0 px-3 pb-2 text-xs text-destructive">{downloadError}</p>}
              <SaveRefusalLine
                message={saveRefusal}
                unsavedCopyCount={unsavedCopies.length}
                onDownloadUnsaved={downloadUnsaved}
                onDismiss={dismissSaveRefusal}
                className="px-3 pb-2"
              />
            </>
          )}
        </SidebarSection>
      )}

      {/* The open file's publication details (author, publisher, research
          group, students, dates), with a link to the publisher's page and
          an "Edit details" dialog. Only for a signed-in reader's own file. */}
      {showFiles && showTopics && isAuthenticated && activeDocument && !activeDocument.isFolder && (
        <FileMetadataNote
          key={activeDocument.id}
          documentId={activeDocument.id}
          title={activeDocument.title}
          className="mx-2 mb-1"
        />
      )}

      <input
        ref={uploadInputRef}
        type="file"
        multiple
        accept={IMPORT_ACCEPT}
        className="hidden"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? [])
          // Cleared before the await so picking the same file twice in a
          // row still fires `change` the second time.
          event.target.value = ""
          void uploadFiles(files, null)
        }}
      />
      <FileManagerDialog
        open={fileManagerOpen}
        onOpenChange={setFileManagerOpen}
        documents={documents}
        topics={topicItems}
        onOpenDocument={openFile}
        onOpenTopic={openTopic}
        onCreate={(parentId, isFolder) => void createDocument(parentId, isFolder)}
        onUpload={(files, parentId) => void uploadFiles(files, parentId)}
        onRename={updateTitle}
        onDelete={(id) => void deleteDocument(id)}
        onMove={(id, parentId) => void moveDocument(id, parentId)}
        onDuplicate={duplicateFile}
        onDownload={downloadFile}
        onDownloadTopic={downloadTopicFile}
        onSaveTopicCopy={(item, parentId) => saveTopicCopy(item, parentId)}
        onPublish={publishFile}
        notice={
          <FileNotices
            importErrors={importErrors}
            downloadErrors={[downloadError, topicDownloadError]}
            saveRefusal={saveRefusal}
            unsavedCopyCount={unsavedCopies.length}
            onDownloadUnsaved={downloadUnsaved}
            onDismiss={dismissSaveRefusal}
          />
        }
      />
      <SellFileDialog documentId={sellingId} onClose={() => setSellingId(null)} />
      <NewTopicFolderDialog
        parentId={newFolderParent}
        canEdit={canEditTopics}
        onClose={() => setNewFolderParent(undefined)}
        onCreate={createFolder}
      />
      <OrganizeTopicsDialog
        state={organize}
        canEdit={canEditTopics}
        sending={sendingOrganize}
        onClose={() => setOrganize({ phase: "closed" })}
        onConfirm={confirmOrganize}
      />
    </div>
  )
}
