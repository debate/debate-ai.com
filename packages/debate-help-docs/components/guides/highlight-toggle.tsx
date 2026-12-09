"use client"
/**
 * @file highlight-toggle.tsx
 * @description The Marks tools sidebar (`MarksMenu`) on the Synergy Slayer
 * pages' toolbar. Opens under the topbar button grid (not a floating
 * dropdown). Synergy also nests Edit and Flow chart here. Every marking tool
 * lives in it, in three groups:
 *
 * - **Show annotations**: one On/Off switch for every kind of annotation at
 *   once: underlining, (long) highlighting (the background of the `==text==`
 *   marks authored into the MDX (`lib/mdx/remark-debate-highlight.ts`) and of
 *   the reader's highlights), short highlighting (the reader's secondary,
 *   minimal highlight, a low marker stroke), emphasized words (boxed, bolded,
 *   tinted and underlined) and summary tags. The quoted excerpts in the
 *   References cards and the citation hover tooltips keep theirs either way.
 * - **Auto underline / highlight / lowlight / emphasize**: while one is
 *   on, every text selection on the page is toggled at
 *   once (Alt+Shift+U / H / S / E): unmarked text gets marked, and selecting
 *   text that is already marked takes the mark off that part (authored marks
 *   included, so your own highlighting overrides the page's). Highlighting is
 *   long by default; long and short auto highlighting are either-or, and either
 *   can run with auto underline and auto emphasize. The marking is `toggleMarks`
 *   from `@debate-ai/reading-mode/marks`. The reader's long highlights look
 *   exactly like the page's (`styles/docs.css`). Shortcuts live in
 *   `reading-tool-hotkeys.ts` (Alt+Shift family, Ctrl/⌘+8 for Minimize unread).
 * - **Summary tag** (shown by Show annotations; mode: "Summary tag"): with the mode
 *   on, selecting highlighted text (long or short, one highlight or several)
 *   opens a card (`summary-tag.tsx`) with an AI-suggested one-sentence summary
 *   the reader can edit, then Save. The summary is an annotation on those
 *   highlights (`@debate-ai/reading-mode/summary-tags`): a small tag
 *   icon (no label) in the left gutter of the paragraph holding it, the summary
 *   as the highlight's tooltip, and a click on the highlight opens the card
 *   again to edit or delete. It is exclusive with the auto modes, and part of
 *   the mark history, so Undo mark / Redo mark take it back and put it back.
 * - **Undo mark** / **Redo mark**: every change to the marks (added, removed,
 *   AI, reset, removed all) is kept, the last 50 of them (`mark-history.ts`);
 *   Cmd/Ctrl+Z undoes and Cmd/Ctrl+Shift+Z or Ctrl+Y redoes, except in text fields.
 * - **Minimize unread**: a view switch, off by default (and so not under Show,
 *   which is on by default). While on, the body text of the page (and of
 *   the References cards) that is not underlined, highlighted (long or short)
 *   or emphasized renders at 8pt, so only what was marked reads at full size.
 *   Pure CSS (`styles/docs.css`) keyed off `data-debate-minimize-unread` and
 *   the mark elements themselves, so marks added by hand, by an auto mode, by
 *   the AI, or brought back by Undo / Redo shrink or grow with no extra work.
 *   Reset to default highlighting and Remove all marks switch it off (with no
 *   marks left to read, a page of 8pt text would only be unreadable).
 * - **AI highlight & underline**, **Reset to default highlighting**,
 *   which drops every mark the reader made and restores the page's own, and
 *   **Remove all marks**, which clears every mark and highlight of every kind
 *   (the page's own included; Reset brings those back).
 *
 * Show annotations (and Minimize unread) are stored per browser, so they carry across every
 * Synergy Slayer page (`debate-docs-annotations`), and applied as
 * `data-debate-annotations` plus one attribute per kind, `data-debate-highlights` /
 * `data-debate-underlines` / `data-debate-short-highlights` / `data-debate-emphasis` / `data-debate-summary-tags`,
 * all set together on `<html>`; `styles/docs.css` (and anything else that
 * decorates annotations, such as tag icons) keys off them, inside `.synergy-slayer-doc`
 * only. Show annotations is on unless the reader turned it off and Minimize
 * unread is off unless the reader turned it on. `HIGHLIGHT_INIT_SCRIPT`
 * applies a stored "off" (or, for Minimize unread, "on") before first paint, so it never flashes.
 *
 * Before the single switch, each kind had its own stored choice
 * (`debate-docs-highlights`, `-underlines`, `-short-highlights`, `-emphasis`,
 * `-summary-tags`). Those map to Show annotations On unless all five were
 * stored "off" (missing keys count as on); the old keys are then removed. The auto
 * modes last for the visit and set `data-debate-auto-<kind>` (the selection is
 * tinted, and the pointer over the content is an animated pen or pencil
 * cursor from `styles/cursors/`, while one is on; the pen arrives with a swoosh,
 * `auto-highlight-swoosh.ts`). Every copy of the menu stays in step through
 * `CHANGE_EVENT`. The reader's
 * own marks are not saved: they last until the page changes.
 */
import { useEffect, useRef, useState, type ReactNode } from "react"
import { Bold, Check, ChevronDown, Eye, Highlighter, Eraser, Loader2, Minimize2, Redo2, RotateCcw, Sparkles, Tag, Underline, Undo2, type LucideIcon } from "lucide-react"
import {
  AUTO_CUT_SYSTEM_PROMPT,
  autoCutPrompt,
  chunkPassages,
  clearMarks,
  MARK_KINDS,
  markPhrase,
  parseAutoCut,
  removeAllMarks,
  toggleMarks,
  type MarkKind,
} from "@debate-ai/reading-mode/marks"
import { summaryTargets, summaryTargetsAt } from "@debate-ai/reading-mode/summary-tags"
import { cn } from "../../lib/utils"
import {
  DocsToolsSidebarPanel,
  useExclusiveDocsToolsPanel,
} from "../fumadocs/layout/docs-tools-sidebar"
import { playAutoHighlightSwoosh } from "./auto-highlight-swoosh"
import { buttonVariants } from "../ui/button"
import { generateWithSite, readableText } from "./docs-ai"
import { SummaryTagCard, openSummaryTag } from "./summary-tag"
import {
  HISTORY_EVENT,
  canRedoMark,
  canUndoMark,
  handleMarkHistoryKey,
  recordMarkChange,
  redoMark,
  undoMark,
} from "./mark-history"
import {
  matchReadingHotkey,
  readingHotkeyLabel,
  type ReadingHotkeyId,
} from "./reading-tool-hotkeys"

/** Fired on `window` when a Marks hotkey needs the open menu (AI / reset / remove / open). */
export const MARKS_HOTKEY_EVENT = "debate-docs-marks-hotkey"

const MARKS_MENU_HOTKEYS = new Set<ReadingHotkeyId>([
  "marks-menu",
  "ai-marks",
  "reset-marks",
  "remove-all-marks",
])

const AUTO_HOTKEY: Partial<Record<ReadingHotkeyId, MarkKind>> = {
  "auto-underline": "underline",
  "auto-highlight": "highlight",
  "auto-short-highlight": "short-highlight",
  "auto-emphasize": "emphasis",
}

/** The element marking works inside (`SYNERGY_SLAYER_CLASS` in routes/docs-page.tsx). */
const CONTENT_SELECTOR = ".synergy-slayer-doc"
/** Fired on `window` when a setting or the marks change, so every copy of the controls agrees. */
export const CHANGE_EVENT = "debate-docs-highlights-change"

/** The one stored switch behind "Show annotations". */
const ANNOTATIONS_SETTING = "annotations"
/** The per-kind attributes Show annotations sets together on `<html>` (CSS keys off them); they have no storage of their own. */
type ShowSetting = "highlights" | "underlines" | "short-highlights" | "emphasis" | "summary-tags"
/** The Summary tag mode isn't a `MarkKind`: it annotates highlights instead of toggling a mark. */
const SUMMARY_MODE = "auto-summary-tag"
/** Not a mark either: dims the unmarked body text. */
const MINIMIZE_SETTING = "minimize-unread"
type Setting = typeof ANNOTATIONS_SETTING | `auto-${MarkKind}` | typeof SUMMARY_MODE | typeof MINIMIZE_SETTING

const SHOW_SETTING: Record<MarkKind, ShowSetting> = {
  highlight: "highlights",
  underline: "underlines",
  "short-highlight": "short-highlights",
  emphasis: "emphasis",
}
const AUTO_SETTING = (kind: MarkKind): Setting => `auto-${kind}`
const SHOW_SETTINGS: ShowSetting[] = [...Object.values(SHOW_SETTING), "summary-tags"]

/** Where Show annotations and Minimize unread are kept, in this browser. The auto modes aren't kept. */
const storageKeyOf = (setting: Setting) =>
  setting === ANNOTATIONS_SETTING || setting === MINIMIZE_SETTING ? `debate-docs-${setting}` : null
/** The per-kind switches Show annotations replaced; stored choices under these keys are migrated and removed. */
const LEGACY_STORAGE_KEYS = SHOW_SETTINGS.map((setting) => `debate-docs-${setting}`)
const attributeOf = (setting: Setting | ShowSetting) => `data-debate-${setting}`
/** Show annotations starts on, the auto modes and Minimize unread off. */
const defaultOn = (setting: Setting) => !setting.startsWith("auto-") && setting !== MINIMIZE_SETTING

/** The stored per-kind choices as one: off only when all five were "off", otherwise on; null when none were stored. */
function legacyAnnotations(read: (key: string) => string | null): boolean | null {
  const stored = LEGACY_STORAGE_KEYS.map(read)
  if (stored.every((value) => value === null)) return null
  return !stored.every((value) => value === "off")
}

/** Moves stored per-kind choices into the single Show annotations key and drops the old ones. */
function migrateLegacyStorage() {
  try {
    const annotations = legacyAnnotations((key) => localStorage.getItem(key))
    if (annotations === null) return
    const key = storageKeyOf(ANNOTATIONS_SETTING)!
    if (localStorage.getItem(key) === null) localStorage.setItem(key, annotations ? "on" : "off")
    for (const legacy of LEGACY_STORAGE_KEYS) localStorage.removeItem(legacy)
  } catch {
    // Blocked storage: nothing was kept anyway.
  }
}

/** Sets a setting's attribute on `<html>`; Show annotations also sets every per-kind one. */
function applyAttributes(setting: Setting, on: boolean) {
  const value = on ? "on" : "off"
  const html = document.documentElement
  html.setAttribute(attributeOf(setting), value)
  if (setting === ANNOTATIONS_SETTING) for (const kind of SHOW_SETTINGS) html.setAttribute(attributeOf(kind), value)
}

/** How each kind reads in the auto section of the menu, in its order: underlining, long and short highlighting, emphasis. */
const KIND_LABEL: Record<MarkKind, { auto: string; icon: LucideIcon; nested?: boolean }> = {
  underline: { auto: "Underline", icon: Underline },
  highlight: { auto: "Highlight", icon: Highlighter },
  "short-highlight": { auto: "Lowlight", icon: Highlighter, nested: true },
  emphasis: { auto: "Emphasize words", icon: Bold, nested: true },
}
/** Long and short auto highlighting are either-or: turning one on turns the other off. */
const EXCLUSIVE: Partial<Record<MarkKind, MarkKind>> = { highlight: "short-highlight", "short-highlight": "highlight" }

/**
 * Inline script for the docs layout: restores a stored "off" (Minimize unread:
 * "on") before paint.
 *
 * Wrapped in an IIFE so its `var a`/`var h`/`var s` stay off the page's global
 * scope. A bare `var a` here used to collide with vinext's later inline
 * `const a='data-vinext-streamed-icon'`, which threw
 * `Uncaught SyntaxError: Identifier 'a' has already been declared` on every
 * /docs and /journal load. That aborted vinext's icon-move script and left
 * the DOM out of sync with React hydrate/commit, which then threw
 * `Failed to execute 'insertBefore' on 'Node'` into `app/error.tsx`.
 */
export const HIGHLIGHT_INIT_SCRIPT = `(function(){try{var h=document.documentElement,s=localStorage,a=s.getItem(${JSON.stringify(storageKeyOf(ANNOTATIONS_SETTING))});if(a===null){var l=${JSON.stringify(LEGACY_STORAGE_KEYS)}.map(function(k){return s.getItem(k)});if(l.length&&l.every(function(v){return v==="off"}))a="off"}if(a==="off"){${JSON.stringify(([ANNOTATIONS_SETTING, ...SHOW_SETTINGS] as const).map((setting) => attributeOf(setting)))}.forEach(function(n){h.setAttribute(n,"off")})}if(s.getItem(${JSON.stringify(storageKeyOf(MINIMIZE_SETTING))})==="on")h.setAttribute(${JSON.stringify(attributeOf(MINIMIZE_SETTING))},"on")}catch(e){}})();`

function readSetting(setting: Setting): boolean {
  const attribute = document.documentElement.getAttribute(attributeOf(setting))
  if (attribute) return attribute === "on"
  const key = storageKeyOf(setting)
  if (!key) return defaultOn(setting)
  try {
    const stored = localStorage.getItem(key)
    if (stored === "on" || stored === "off") return stored === "on"
    if (setting === ANNOTATIONS_SETTING) return legacyAnnotations((legacy) => localStorage.getItem(legacy)) ?? defaultOn(setting)
    return defaultOn(setting)
  } catch {
    return defaultOn(setting)
  }
}

function writeSetting(setting: Setting, on: boolean) {
  applyAttributes(setting, on)
  const key = storageKeyOf(setting)
  if (key) {
    try {
      localStorage.setItem(key, on ? "on" : "off")
    } catch {
      // Private mode or blocked storage: the choice lasts for this page only.
    }
  }
  window.dispatchEvent(new Event(CHANGE_EVENT))
}

/** Whether there is a mark change to undo or redo, kept up to date. */
function useMarkHistoryState() {
  const read = () => ({ canUndo: canUndoMark(), canRedo: canRedoMark() })
  const [state, setState] = useState({ canUndo: false, canRedo: false })
  useEffect(() => {
    const onChange = () => setState(read())
    onChange()
    window.addEventListener(HISTORY_EVENT, onChange)
    return () => window.removeEventListener(HISTORY_EVENT, onChange)
  }, [])
  return state
}

/** Every setting, kept in step with every other copy of the controls. */
function useSettings(): Record<Setting, boolean> {
  const all: Setting[] = [ANNOTATIONS_SETTING, MINIMIZE_SETTING, ...MARK_KINDS.map(AUTO_SETTING), SUMMARY_MODE]
  const read = () => Object.fromEntries(all.map((setting) => [setting, readSetting(setting)])) as Record<Setting, boolean>
  const [values, setValues] = useState(
    () => Object.fromEntries(all.map((setting) => [setting, defaultOn(setting)])) as Record<Setting, boolean>,
  )
  useEffect(() => {
    migrateLegacyStorage()
    const current = read()
    setValues(current)
    // Hydrating <html> can drop the attribute HIGHLIGHT_INIT_SCRIPT set, which
    // left the menu saying "off" over a page still showing highlights.
    for (const setting of all) applyAttributes(setting, current[setting])
    const onChange = () => setValues(read())
    window.addEventListener(CHANGE_EVENT, onChange)
    return () => window.removeEventListener(CHANGE_EVENT, onChange)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return values
}

/** Turns an auto mode on or off; on also shows annotations (marks you can't see are no use). */
function setAutoMode(kind: MarkKind, on: boolean) {
  const hadPen = autoCursorFor((k) => readSetting(AUTO_SETTING(k))) === "pen"
  if (on) {
    const other = EXCLUSIVE[kind]
    if (other && readSetting(AUTO_SETTING(other))) writeSetting(AUTO_SETTING(other), false)
    // Selecting would otherwise both mark the text and open the summary card.
    if (readSetting(SUMMARY_MODE)) writeSetting(SUMMARY_MODE, false)
    writeSetting(ANNOTATIONS_SETTING, true)
  }
  writeSetting(AUTO_SETTING(kind), on)
  // The swoosh goes with the pen appearing, not with every toggle: switching
  // between long and short highlighting keeps the pen, and so stays quiet.
  if (on && !hadPen && autoCursorFor((k) => readSetting(AUTO_SETTING(k))) === "pen") playAutoHighlightSwoosh()
}

/** Turns the Summary tag mode on or off; on shows annotations and puts the other auto modes away. */
function setSummaryMode(on: boolean) {
  if (on) {
    for (const kind of MARK_KINDS) if (readSetting(AUTO_SETTING(kind))) writeSetting(AUTO_SETTING(kind), false)
    writeSetting(ANNOTATIONS_SETTING, true)
  }
  writeSetting(SUMMARY_MODE, on)
}

/** Whether an auto mode or the Summary tag mode is on, so a finished selection marks text or opens a summary. */
export function autoMarkingActive(): boolean {
  return readSetting(SUMMARY_MODE) || MARK_KINDS.some((kind) => readSetting(AUTO_SETTING(kind)))
}

/** Whether a finished selection may be acted on: inside the doc text, away from controls and hover cards. */
function selectionRoot(range: Range): HTMLElement | null {
  const container = range.commonAncestorContainer
  const element = container.nodeType === Node.ELEMENT_NODE ? (container as Element) : container.parentElement
  const root = element?.closest<HTMLElement>(CONTENT_SELECTOR)
  if (!element || !root) return null
  if (element.closest("input, textarea, select, button, [contenteditable], .citation-card")) return null
  return root
}

/** A click on a tagged highlight opens its summary to edit or delete (not while text is selected). */
function onSummaryClick(event: MouseEvent) {
  if (!readSetting(ANNOTATIONS_SETTING) || !(event.target instanceof Node)) return
  const selection = window.getSelection()
  if (selection && !selection.isCollapsed) return
  const start = event.target.nodeType === Node.ELEMENT_NODE ? (event.target as Element) : event.target.parentElement
  if (!start || start.closest("input, textarea, select, button, a, [contenteditable], .citation-card")) return
  const root = start.closest<HTMLElement>(CONTENT_SELECTOR)
  if (!root) return
  const elements = summaryTargetsAt(event.target, root)
  if (elements.length === 0) return
  const rect = elements[elements.length - 1].getBoundingClientRect()
  openSummaryTag({ root, elements, anchor: rect })
}

/** Toggles the finished selection when an auto mode is on; with Summary tag on, opens the summary card for the highlights in it. */
function onSelectionEnd() {
  // Underline first: a highlight then sits inside it, as on a cut card.
  const kinds = MARK_KINDS.filter((kind) => readSetting(AUTO_SETTING(kind)))
  const summary = readSetting(SUMMARY_MODE)
  if (kinds.length === 0 && !summary) return
  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return
  const range = selection.getRangeAt(0)
  const root = selectionRoot(range)
  if (!root) return
  if (summary) {
    openSummaryTag({ root, elements: summaryTargets(range, root), anchor: range.getBoundingClientRect?.() ?? null })
    return
  }
  const results = recordMarkChange(root, () => toggleMarks(range, root, kinds))
  if (results.some(Boolean)) {
    selection.removeAllRanges()
    window.dispatchEvent(new Event(CHANGE_EVENT))
  }
}

/** The selection listener is shared by every copy of the menu: installed once, removed with the last. */
let listeners = 0
const deferredSelectionEnd = () => setTimeout(onSelectionEnd, 0)
const onKeyUp = (event: KeyboardEvent) => {
  if (event.key === "Shift" || (event.shiftKey && event.key.startsWith("Arrow"))) deferredSelectionEnd()
}
/** Cmd/Ctrl+Z undoes the latest mark change, Cmd/Ctrl+Shift+Z or Ctrl+Y redoes it (`mark-history.ts`). */
const onHistoryKey = (event: KeyboardEvent) => {
  if (handleMarkHistoryKey(event)) window.dispatchEvent(new Event(CHANGE_EVENT))
}

/**
 * Marks reading-tool shortcuts (`reading-tool-hotkeys.ts`): toggles run here;
 * menu / AI / reset / remove are handed to `MarksMenu` via {@link MARKS_HOTKEY_EVENT}.
 */
const onMarksHotkey = (event: KeyboardEvent) => {
  const id = matchReadingHotkey(event)
  if (!id) return
  if (id === "show-annotations") {
    event.preventDefault()
    writeSetting(ANNOTATIONS_SETTING, !readSetting(ANNOTATIONS_SETTING))
    return
  }
  if (id === "minimize-unread") {
    event.preventDefault()
    writeSetting(MINIMIZE_SETTING, !readSetting(MINIMIZE_SETTING))
    return
  }
  const kind = AUTO_HOTKEY[id]
  if (kind) {
    event.preventDefault()
    setAutoMode(kind, !readSetting(AUTO_SETTING(kind)))
    return
  }
  if (MARKS_MENU_HOTKEYS.has(id)) {
    event.preventDefault()
    window.dispatchEvent(new CustomEvent(MARKS_HOTKEY_EVENT, { detail: id }))
  }
}

function useAutoMarkListener() {
  useEffect(() => {
    if (listeners++ === 0) {
      document.addEventListener("mouseup", deferredSelectionEnd)
      document.addEventListener("touchend", deferredSelectionEnd)
      document.addEventListener("keyup", onKeyUp)
      document.addEventListener("keydown", onHistoryKey)
      document.addEventListener("keydown", onMarksHotkey)
      document.addEventListener("click", onSummaryClick)
    }
    return () => {
      if (--listeners === 0) {
        document.removeEventListener("mouseup", deferredSelectionEnd)
        document.removeEventListener("touchend", deferredSelectionEnd)
        document.removeEventListener("keyup", onKeyUp)
        document.removeEventListener("keydown", onHistoryKey)
        document.removeEventListener("keydown", onMarksHotkey)
        document.removeEventListener("click", onSummaryClick)
      }
    }
  }, [])
}

/**
 * The animated cursors of the auto modes (frames in `styles/docs.css`): a pen
 * for auto highlight and auto short highlight, a pencil for auto underline,
 * which wins when both are on. Each lists how long its frames last, in
 * jiffies (1/60s), as the .ani files give them.
 */
export const AUTO_CURSORS = {
  pen: [4, 4, 4, 4],
  pencil: [3, 3, 3, 3, 3, 3, 3, 3, 3, 6, 6, 6],
} as const
export type AutoCursor = keyof typeof AUTO_CURSORS
export const JIFFY_MS = 1000 / 60
export const AUTO_CURSOR_ATTRIBUTE = "data-debate-auto-cursor"
export const AUTO_CURSOR_FRAME_ATTRIBUTE = "data-debate-auto-frame"

/** The cursor for the auto modes that are on, or null for none (auto emphasize has its own selection tint only). */
export function autoCursorFor(on: (kind: MarkKind) => boolean): AutoCursor | null {
  if (on("underline")) return "pencil"
  return on("highlight") || on("short-highlight") ? "pen" : null
}

/** Every copy of the menu shares one cursor timer, started by the first and stopped with the last. */
let menus = 0
let shownCursor: AutoCursor | null = null
let cursorTimer: ReturnType<typeof setTimeout> | undefined
function syncAutoCursor() {
  const html = document.documentElement
  const cursor = menus > 0 ? autoCursorFor((kind) => readSetting(AUTO_SETTING(kind))) : null
  if (cursor === shownCursor) return
  clearTimeout(cursorTimer)
  shownCursor = cursor
  if (!cursor) {
    html.removeAttribute(AUTO_CURSOR_ATTRIBUTE)
    html.removeAttribute(AUTO_CURSOR_FRAME_ATTRIBUTE)
    return
  }
  html.setAttribute(AUTO_CURSOR_ATTRIBUTE, cursor)
  html.setAttribute(AUTO_CURSOR_FRAME_ATTRIBUTE, "0")
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return
  const rates = AUTO_CURSORS[cursor]
  let frame = 0
  const next = () => {
    cursorTimer = setTimeout(() => {
      frame = (frame + 1) % rates.length
      html.setAttribute(AUTO_CURSOR_FRAME_ATTRIBUTE, String(frame))
      next()
    }, rates[frame] * JIFFY_MS)
  }
  next()
}
function useAutoCursor(activeKinds: string) {
  useEffect(() => {
    menus++
    return () => {
      menus--
      syncAutoCursor()
    }
  }, [])
  useEffect(syncAutoCursor, [activeKinds])
}

const toolButton = (active: boolean) =>
  cn(
    buttonVariants({ size: "sm", className: "gap-2 [&_svg]:size-3.5 [&_svg]:text-fd-muted-foreground" }),
    active && "bg-fd-accent text-fd-accent-foreground hover:bg-fd-accent/80",
  )

/** The AI's cut of `root`, chunk by chunk; reports progress as [done, total]. */
async function aiCut(root: HTMLElement, signal: AbortSignal, progress: (done: number, total: number) => void) {
  const chunks = chunkPassages(readableText(root))
  let marked = 0
  const group = `ai-${Date.now()}`
  progress(0, chunks.length)
  for (let i = 0; i < chunks.length; i++) {
    if (signal.aborted) return marked
    const answer = await generateWithSite({
      system: AUTO_CUT_SYSTEM_PROMPT,
      prompt: autoCutPrompt(chunks[i]),
      maxTokens: 2000,
      signal,
    })
    const cut = parseAutoCut(answer)
    // Underline first: the highlighting sits inside it.
    // One undo takes back the whole AI cut, chunk after chunk.
    recordMarkChange(
      root,
      () => {
        for (const phrase of cut.underline) if (markPhrase(root, phrase, "underline")) marked++
        for (const phrase of cut.highlight) if (markPhrase(root, phrase, "highlight")) marked++
      },
      group,
    )
    window.dispatchEvent(new Event(CHANGE_EVENT))
    progress(i + 1, chunks.length)
  }
  return marked
}

export interface MarksMenuProps {
  /**
   * Nest page tools (Edit, Flow chart) under Marks. Pass ready-made controls
   * so this module stays free of `@debate-ai/editor` / videos imports.
   */
  pageTools?: ReactNode
}

/**
 * The Marks tools sidebar: Edit / Flow, show or hide annotations, auto modes,
 * AI cut, reset, or remove every mark. Opens under the topbar button grid
 * instead of a floating dropdown.
 */
export function MarksMenu({ pageTools }: MarksMenuProps = {}) {
  useAutoMarkListener()
  const getRoot = () => document.querySelector<HTMLElement>(CONTENT_SELECTOR)
  const [open, setOpen] = useState(false)
  useExclusiveDocsToolsPanel("marks", open, setOpen)
  const settings = useSettings()
  const history = useMarkHistoryState()
  const [status, setStatus] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const wrapperRef = useRef<HTMLDivElement | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => () => abortRef.current?.abort(), [])

  useEffect(() => {
    if (!open) return
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node
      if (wrapperRef.current?.contains(target)) return
      if ((target as Element).closest?.("[data-docs-tools-sidebar-panel='Marks']")) return
      setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault()
        setOpen(false)
      }
    }
    document.addEventListener("pointerdown", onPointer)
    document.addEventListener("keydown", onKey, true)
    return () => {
      document.removeEventListener("pointerdown", onPointer)
      document.removeEventListener("keydown", onKey, true)
    }
  }, [open])

  useEffect(() => {
    if (!status || busy) return
    const timer = setTimeout(() => setStatus(null), 4000)
    return () => clearTimeout(timer)
  }, [status, busy])

  const runAi = async () => {
    setOpen(false)
    const root = getRoot()
    if (!root) return setStatus("Nothing to mark yet")
    writeSetting(ANNOTATIONS_SETTING, true)
    const controller = new AbortController()
    abortRef.current = controller
    setBusy(true)
    try {
      const marked = await aiCut(root, controller.signal, (done, total) =>
        setStatus(total > 1 ? `AI marking ${done}/${total}` : "AI marking…"),
      )
      setStatus(marked > 0 ? "AI marks added" : "The AI found nothing to mark")
    } catch (error) {
      if (controller.signal.aborted) return
      console.warn("[docs marks] AI marking failed", error)
      setStatus(error instanceof Error && error.name === "SignInRequiredError" ? "Sign in to use AI marks" : "AI marking failed")
    } finally {
      setBusy(false)
    }
  }

  const reset = () => {
    setOpen(false)
    const root = getRoot()
    if (root) recordMarkChange(root, () => clearMarks(root))
    if (!settings[ANNOTATIONS_SETTING]) writeSetting(ANNOTATIONS_SETTING, true)
    if (settings[MINIMIZE_SETTING]) writeSetting(MINIMIZE_SETTING, false)
    window.dispatchEvent(new Event(CHANGE_EVENT))
    setStatus("Default highlighting")
  }

  const undo = () => {
    setOpen(false)
    setStatus(undoMark() ? "Mark undone" : "Nothing to undo")
    window.dispatchEvent(new Event(CHANGE_EVENT))
  }

  const redo = () => {
    setOpen(false)
    setStatus(redoMark() ? "Mark redone" : "Nothing to redo")
    window.dispatchEvent(new Event(CHANGE_EVENT))
  }

  const removeAll = () => {
    setOpen(false)
    const root = getRoot()
    if (root) recordMarkChange(root, () => removeAllMarks(root))
    if (settings[MINIMIZE_SETTING]) writeSetting(MINIMIZE_SETTING, false)
    window.dispatchEvent(new Event(CHANGE_EVENT))
    setStatus("All marks removed")
  }

  // Menu-bound shortcuts (open Marks, AI cut, reset, remove all) arrive from
  // the shared listener as {@link MARKS_HOTKEY_EVENT}.
  const busyRef = useRef(busy)
  busyRef.current = busy
  useEffect(() => {
    const onHotkey = (event: Event) => {
      const id = (event as CustomEvent<ReadingHotkeyId>).detail
      if (id === "marks-menu") {
        setOpen((value) => !value)
        return
      }
      if (id === "ai-marks") {
        if (!busyRef.current) void runAi()
        return
      }
      if (id === "reset-marks") {
        setOpen(false)
        const root = getRoot()
        if (root) recordMarkChange(root, () => clearMarks(root))
        if (!readSetting(ANNOTATIONS_SETTING)) writeSetting(ANNOTATIONS_SETTING, true)
        if (readSetting(MINIMIZE_SETTING)) writeSetting(MINIMIZE_SETTING, false)
        window.dispatchEvent(new Event(CHANGE_EVENT))
        setStatus("Default highlighting")
        return
      }
      if (id === "remove-all-marks") {
        setOpen(false)
        const root = getRoot()
        if (root) recordMarkChange(root, () => removeAllMarks(root))
        if (readSetting(MINIMIZE_SETTING)) writeSetting(MINIMIZE_SETTING, false)
        window.dispatchEvent(new Event(CHANGE_EVENT))
        setStatus("All marks removed")
      }
    }
    window.addEventListener(MARKS_HOTKEY_EVENT, onHotkey)
    return () => window.removeEventListener(MARKS_HOTKEY_EVENT, onHotkey)
    // runAi is stable enough via busyRef; reset/remove read live settings.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // The button names the auto mode that is on, so it's clear why selecting marks text.
  const activeAuto = MARK_KINDS.filter((kind) => settings[AUTO_SETTING(kind)])
  useAutoCursor(activeAuto.join())
  const summaryMode = settings[SUMMARY_MODE]
  const annotations = settings[ANNOTATIONS_SETTING]
  const ButtonIcon = summaryMode ? Tag : activeAuto.length ? KIND_LABEL[activeAuto[activeAuto.length - 1]].icon : Underline
  const buttonLabel =
    status ??
    (summaryMode
      ? "Summary tag"
      : activeAuto.length === 1
        ? KIND_LABEL[activeAuto[0]].auto
        : activeAuto.length
          ? "Auto marking"
          : "Marks")

  const itemClass =
    "flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left hover:bg-fd-accent hover:text-fd-accent-foreground disabled:opacity-50"
  const groupLabel = "px-2 pb-0.5 pt-1.5 text-xs font-medium text-fd-muted-foreground"

  const autoHotkeyId = (kind: MarkKind): ReadingHotkeyId =>
    kind === "underline"
      ? "auto-underline"
      : kind === "highlight"
        ? "auto-highlight"
        : kind === "short-highlight"
          ? "auto-short-highlight"
          : "auto-emphasize"

  return (
    <div ref={wrapperRef} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        title={`Marks: edit, flow chart, show or hide annotations, auto-mark what you select, or have the AI mark the text (${readingHotkeyLabel("marks-menu")})`}
        className={toolButton(activeAuto.length > 0 || summaryMode)}
        onClick={() => setOpen((value) => !value)}
      >
        {busy ? <Loader2 className="animate-spin" /> : status ? <Check /> : <ButtonIcon />}
        <span>{buttonLabel}</span>
        <ChevronDown />
      </button>
      <DocsToolsSidebarPanel open={open} label="Marks" role="menu">
        {pageTools && (
          <>
            <div className={groupLabel}>Page</div>
            {pageTools}
            <div role="separator" className="my-1 border-t" />
          </>
        )}
        <div className={groupLabel}>Show</div>
        <button
          type="button"
          role="menuitemcheckbox"
          aria-checked={annotations}
          title="The summary tags on highlighted text: a tag icon in the paragraph's left gutter, the summary on hover over the text, click the text to edit"
          className={itemClass}
          onClick={() => writeSetting(ANNOTATIONS_SETTING, !annotations)}
        >
          <Eye className="size-4 text-fd-muted-foreground" />
          <span className="flex-1">Show annotations</span>
          <kbd className="text-xs text-fd-muted-foreground">{readingHotkeyLabel("show-annotations")}</kbd>
          <span className="text-xs text-fd-muted-foreground">{annotations ? "On" : "Off"}</span>
          {annotations && <Check className="size-4" />}
        </button>
        <div role="separator" className="my-1 border-t" />
        <div className={groupLabel}>Select text to mark it, select marked text to unmark it</div>
        {MARK_KINDS.map((kind) => {
          const { auto, icon: Icon, nested } = KIND_LABEL[kind]
          const on = settings[AUTO_SETTING(kind)]
          return (
            <button
              key={kind}
              type="button"
              role="menuitemcheckbox"
              aria-checked={on}
              title={
                kind === "highlight"
                  ? "Long highlighting, the default, in the same colour and style as the page's highlighting."
                  : kind === "short-highlight"
                    ? "A secondary, minimal highlight: the few words you'd read in a short version."
                    : kind === "emphasis"
                      ? "Emphasize words: boxes the phrase, bolds it, tints it and underlines it."
                      : undefined
              }
              className={cn(itemClass, nested && "pl-7")}
              onClick={() => setAutoMode(kind, !on)}
            >
              <Icon className={cn("text-fd-muted-foreground", nested ? "size-3.5" : "size-4")} />
              <span className="flex-1">{auto}</span>
              {kind === "highlight" && <span className="text-xs text-fd-muted-foreground">Long</span>}
              <kbd className="text-xs text-fd-muted-foreground">{readingHotkeyLabel(autoHotkeyId(kind))}</kbd>
              {on && <Check className="size-4" />}
            </button>
          )
        })}
        <button
          type="button"
          role="menuitemcheckbox"
          aria-checked={summaryMode}
          title="Select highlighted text (long or short) to have the AI suggest a summary tag for it, then edit and save it. Click a tagged highlight to edit or delete its tag."
          className={itemClass}
          onClick={() => setSummaryMode(!summaryMode)}
        >
          <Tag className="size-4 text-fd-muted-foreground" />
          <span className="flex-1">Summary tag</span>
          <span className="text-xs text-fd-muted-foreground">AI</span>
          {summaryMode && <Check className="size-4" />}
        </button>
        <div role="separator" className="my-1 border-t" />
        <button
          type="button"
          role="menuitem"
          disabled={!history.canUndo}
          title="Take back the latest mark you added or removed (the last 50 changes are kept)"
          className={itemClass}
          onClick={undo}
        >
          <Undo2 className="size-4 text-fd-muted-foreground" />
          <span className="flex-1">Undo mark</span>
          <kbd className="text-xs text-fd-muted-foreground">Ctrl/⌘ Z</kbd>
        </button>
        <button
          type="button"
          role="menuitem"
          disabled={!history.canRedo}
          title="Put back the mark change you just undid"
          className={itemClass}
          onClick={redo}
        >
          <Redo2 className="size-4 text-fd-muted-foreground" />
          <span className="flex-1">Redo mark</span>
          <kbd className="text-xs text-fd-muted-foreground">Ctrl/⌘ Shift Z</kbd>
        </button>
        <div role="separator" className="my-1 border-t" />
        <button
          type="button"
          role="menuitemcheckbox"
          aria-checked={settings[MINIMIZE_SETTING]}
          title="Shrink the text that is not underlined, highlighted or emphasized to 8pt, so only what was marked reads at full size"
          className={itemClass}
          onClick={() => writeSetting(MINIMIZE_SETTING, !settings[MINIMIZE_SETTING])}
        >
          <Minimize2 className="size-4 text-fd-muted-foreground" />
          <span className="flex-1">Minimize unread</span>
          <kbd className="text-xs text-fd-muted-foreground">{readingHotkeyLabel("minimize-unread")}</kbd>
          <span className="text-xs text-fd-muted-foreground">{settings[MINIMIZE_SETTING] ? "On" : "Off"}</span>
          {settings[MINIMIZE_SETTING] && <Check className="size-4" />}
        </button>
        <div role="separator" className="my-1 border-t" />
        <button type="button" role="menuitem" disabled={busy} className={itemClass} onClick={runAi}>
          <Sparkles className="size-4 text-fd-muted-foreground" />
          <span className="flex-1">AI highlight &amp; underline</span>
          <kbd className="text-xs text-fd-muted-foreground">{readingHotkeyLabel("ai-marks")}</kbd>
        </button>
        <button type="button" role="menuitem" className={itemClass} onClick={reset}>
          <RotateCcw className="size-4 text-fd-muted-foreground" />
          <span className="flex-1">Reset to default highlighting</span>
          <kbd className="text-xs text-fd-muted-foreground">{readingHotkeyLabel("reset-marks")}</kbd>
        </button>
        <button type="button" role="menuitem" className={itemClass} onClick={removeAll}>
          <Eraser className="size-4 text-fd-muted-foreground" />
          <span className="flex-1">Remove all marks</span>
          <kbd className="text-xs text-fd-muted-foreground">{readingHotkeyLabel("remove-all-marks")}</kbd>
        </button>
      </DocsToolsSidebarPanel>
      <SummaryTagCard
        getRoot={getRoot}
        onChanged={() => {
          writeSetting(ANNOTATIONS_SETTING, true)
          window.dispatchEvent(new Event(CHANGE_EVENT))
        }}
      />
    </div>
  )
}
