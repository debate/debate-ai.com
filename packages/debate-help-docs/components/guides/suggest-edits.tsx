"use client"
/**
 * @file suggest-edits.tsx
 * @description Docs toolbar **Edit** control: toggles a mode that replaces the
 * page body with Debate Editor (`EditorWithToolbar`) seeded from the page's
 * processed Markdown (`markdownUrl`). Submits to
 * `POST /api/docs-edit-suggestions` (admin Docs edits queue + admin email),
 * and keeps a local draft / submitted copy in `localStorage`.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react"
import { EditorWithToolbar, type LexicalEditorHandle } from "@debate-ai/editor"
import { htmlToMarkdown } from "@debate-ai/reading-mode/export"
import { FilePenLine, Loader2, Send, X } from "lucide-react"
import {
  DOCS_EDIT_SUBMITTED_STORAGE_KEY,
  MAX_DOCS_EDIT_NOTE_LENGTH,
  MAX_DOCS_EDIT_TEXT_LENGTH,
  MAX_LOCAL_SUBMITTED_SUGGESTIONS,
  docsEditDraftStorageKey,
  type LocalSubmittedDocsEdit,
} from "../../lib/docs-edit-suggestions"
import { cn } from "../../lib/utils"
import { renderAnswerMarkdown } from "./answer-markdown"
import { buttonVariants } from "../ui/button"
import { ToolbarItem } from "../fumadocs/layout/header-toolbar"
import { Textarea } from "../ui/textarea"

/** Where suggestions are posted. */
export const DOCS_EDIT_SUGGESTIONS_ENDPOINT = "/api/docs-edit-suggestions"

type SubmitState =
  | { kind: "idle" }
  | { kind: "sending" }
  | { kind: "sent" }
  | { kind: "error"; message: string }

interface SuggestEditsContextValue {
  page: string
  title: string
  markdownUrl: string
  editing: boolean
  enterEdit: () => void
  exitEdit: () => void
}

const SuggestEditsContext = createContext<SuggestEditsContextValue | null>(null)

function useSuggestEdits(): SuggestEditsContextValue {
  const ctx = useContext(SuggestEditsContext)
  if (!ctx) throw new Error("SuggestEdits components must sit inside SuggestEditsRoot")
  return ctx
}

function readDraft(page: string): { html: string; note: string; original: string } | null {
  try {
    const raw = localStorage.getItem(docsEditDraftStorageKey(page))
    if (!raw) return null
    const parsed = JSON.parse(raw) as { html?: unknown; note?: unknown; original?: unknown }
    if (typeof parsed.html !== "string" || typeof parsed.original !== "string") return null
    return {
      html: parsed.html,
      original: parsed.original,
      note: typeof parsed.note === "string" ? parsed.note : "",
    }
  } catch {
    return null
  }
}

function writeDraft(page: string, draft: { html: string; note: string; original: string }): void {
  try {
    localStorage.setItem(docsEditDraftStorageKey(page), JSON.stringify(draft))
  } catch {
    // Quota or private mode — editing still works without a draft.
  }
}

function clearDraft(page: string): void {
  try {
    localStorage.removeItem(docsEditDraftStorageKey(page))
  } catch {
    // ignore
  }
}

function rememberSubmitted(entry: LocalSubmittedDocsEdit): void {
  try {
    const raw = localStorage.getItem(DOCS_EDIT_SUBMITTED_STORAGE_KEY)
    const list: LocalSubmittedDocsEdit[] = raw ? (JSON.parse(raw) as LocalSubmittedDocsEdit[]) : []
    const next = [entry, ...(Array.isArray(list) ? list : [])].slice(0, MAX_LOCAL_SUBMITTED_SUGGESTIONS)
    localStorage.setItem(DOCS_EDIT_SUBMITTED_STORAGE_KEY, JSON.stringify(next))
  } catch {
    // ignore
  }
}

function proposedMarkdownFromHtml(html: string): string {
  // No title arg: the page Markdown from `markdownUrl` already starts with `# …`.
  const root = document.createElement("div")
  root.innerHTML = html
  return htmlToMarkdown(root).trim()
}

export interface SuggestEditsRootProps {
  page: string
  title: string
  markdownUrl: string
  children: ReactNode
}

/** Provides suggest-edit mode to the toolbar button and the page body swap. */
export function SuggestEditsRoot({ page, title, markdownUrl, children }: SuggestEditsRootProps) {
  const [editing, setEditing] = useState(false)
  const value = useMemo<SuggestEditsContextValue>(
    () => ({
      page,
      title,
      markdownUrl,
      editing,
      enterEdit: () => setEditing(true),
      exitEdit: () => setEditing(false),
    }),
    [page, title, markdownUrl, editing],
  )
  return <SuggestEditsContext.Provider value={value}>{children}</SuggestEditsContext.Provider>
}

/** Button that enters or leaves suggest-edit mode (Marks sidebar row or toolbar). */
export function SuggestEditsControl({
  className,
  role,
}: {
  className?: string
  /** `menuitem` when nested under the Marks tools sidebar. */
  role?: "menuitem"
}) {
  const { editing, enterEdit, exitEdit } = useSuggestEdits()
  const menuItem = role === "menuitem"
  return (
    <button
      type="button"
      role={role}
      aria-pressed={editing}
      title={editing ? "Leave edit mode" : "Edit this page"}
      className={
        className ??
        buttonVariants({
          size: "sm",
          className: cn(
            "gap-2 [&_svg]:size-3.5 [&_svg]:text-fd-muted-foreground",
            editing && "bg-fd-accent text-fd-accent-foreground",
          ),
        })
      }
      onClick={() => (editing ? exitEdit() : enterEdit())}
    >
      <FilePenLine
        aria-hidden
        className={menuItem ? "size-4 text-fd-muted-foreground" : undefined}
      />
      <span className={menuItem ? "flex-1 text-left" : undefined}>Edit</span>
      {menuItem && editing ? <span className="text-xs text-fd-muted-foreground">On</span> : null}
    </button>
  )
}

/** @deprecated Prefer nesting {@link SuggestEditsControl} under Marks; kept for callers that still want a top-level toolbar chip. */
export function SuggestEditsToolbarItem() {
  const { editing } = useSuggestEdits()
  return (
    <ToolbarItem label="Edit" tip={editing ? "Leave edit mode" : "Edit this page"}>
      <SuggestEditsControl />
    </ToolbarItem>
  )
}

/**
 * When suggest-edit mode is on, replaces `children` (the MDX page) with the
 * reason-editor shell seeded from this page's Markdown.
 */
export function SuggestEditsSurface({ children }: { children: ReactNode }) {
  const { editing } = useSuggestEdits()
  if (!editing) return <>{children}</>
  return <SuggestEditsEditor />
}

function SuggestEditsEditor() {
  const { page, title, markdownUrl, exitEdit } = useSuggestEdits()
  const editorRef = useRef<LexicalEditorHandle>(null)
  const fieldId = useId()
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [originalMarkdown, setOriginalMarkdown] = useState("")
  const [html, setHtml] = useState("")
  const [contentKey, setContentKey] = useState(`suggest-${page}`)
  const [note, setNote] = useState("")
  const [website, setWebsite] = useState("")
  const [state, setState] = useState<SubmitState>({ kind: "idle" })
  const draftTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      setLoading(true)
      setLoadError(null)
      setState({ kind: "idle" })
      try {
        const draft = readDraft(page)
        if (draft?.html) {
          if (cancelled) return
          setOriginalMarkdown(draft.original)
          setHtml(draft.html)
          setNote(draft.note)
          setContentKey(`suggest-${page}-draft-${Date.now()}`)
          setLoading(false)
          return
        }
        const res = await fetch(markdownUrl)
        if (!res.ok) throw new Error("Could not load this page's text.")
        const markdown = (await res.text()).trim()
        if (cancelled) return
        const rendered = renderAnswerMarkdown(markdown)
        setOriginalMarkdown(markdown)
        setHtml(rendered)
        setNote("")
        setContentKey(`suggest-${page}-${Date.now()}`)
      } catch (error) {
        if (!cancelled) {
          setLoadError(error instanceof Error ? error.message : "Could not load this page's text.")
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [page, markdownUrl])

  const persistDraft = useCallback(
    (nextHtml: string, nextNote: string, original: string) => {
      if (draftTimer.current) clearTimeout(draftTimer.current)
      draftTimer.current = setTimeout(() => {
        writeDraft(page, { html: nextHtml, note: nextNote, original })
      }, 400)
    },
    [page],
  )

  useEffect(() => {
    return () => {
      if (draftTimer.current) clearTimeout(draftTimer.current)
    }
  }, [])

  const onChange = useCallback(
    (nextHtml: string) => {
      setHtml(nextHtml)
      persistDraft(nextHtml, note, originalMarkdown)
    },
    [note, originalMarkdown, persistDraft],
  )

  const onNoteChange = (nextNote: string) => {
    setNote(nextNote)
    persistDraft(html, nextNote, originalMarkdown)
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (state.kind === "sending" || loading || loadError) return
    const currentHtml = editorRef.current?.getHTML() ?? html
    const proposed = proposedMarkdownFromHtml(currentHtml)
    if (!proposed || proposed === originalMarkdown.trim()) {
      setState({ kind: "error", message: "Change something in the page text before submitting." })
      return
    }
    if (proposed.length > MAX_DOCS_EDIT_TEXT_LENGTH) {
      setState({
        kind: "error",
        message: `The text is limited to ${MAX_DOCS_EDIT_TEXT_LENGTH.toLocaleString("en-US")} characters.`,
      })
      return
    }

    setState({ kind: "sending" })
    try {
      const res = await fetch(DOCS_EDIT_SUGGESTIONS_ENDPOINT, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          page,
          title,
          original: originalMarkdown,
          proposed,
          note,
          website,
        }),
      })
      const data = (await res.json().catch(() => ({}))) as { error?: string; id?: string }
      if (!res.ok) throw new Error(data.error || "Could not send your suggestion. Try again in a moment.")
      rememberSubmitted({
        id: data.id || crypto.randomUUID(),
        page,
        title,
        proposed,
        note,
        submittedAt: new Date().toISOString(),
      })
      clearDraft(page)
      setState({ kind: "sent" })
    } catch (error) {
      setState({
        kind: "error",
        message: error instanceof Error ? error.message : "Could not send your suggestion.",
      })
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center gap-2 text-fd-muted-foreground" role="status">
        <Loader2 className="size-4 animate-spin" aria-hidden />
        Loading page text…
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="space-y-3 rounded-lg border border-fd-border p-4" role="alert">
        <p className="text-sm text-destructive">{loadError}</p>
        <button type="button" className={buttonVariants({ size: "sm" })} onClick={exitEdit}>
          Back to page
        </button>
      </div>
    )
  }

  if (state.kind === "sent") {
    return (
      <div className="space-y-4 rounded-lg border border-fd-border p-6">
        <h2 className="text-lg font-semibold">Thank you</h2>
        <p className="text-sm text-fd-muted-foreground">
          Your suggested edits were sent for review. An admin was notified by email. A copy stays in this
          browser until you clear site data.
        </p>
        <button type="button" className={buttonVariants({ size: "sm" })} onClick={exitEdit}>
          Back to page
        </button>
      </div>
    )
  }

  const sending = state.kind === "sending"

  return (
    <form onSubmit={submit} className="flex min-h-[60vh] flex-col gap-3" noValidate data-docs-suggest-edits>
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-fd-border bg-fd-secondary/40 px-3 py-2">
        <div className="min-w-0">
          <p className="text-sm font-medium">Suggesting edits</p>
          <p className="text-xs text-fd-muted-foreground truncate">
            Edit the page below, then submit. No account needed.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={buttonVariants({ size: "sm", variant: "outline", className: "gap-1.5" })}
            onClick={exitEdit}
            disabled={sending}
          >
            <X className="size-3.5" aria-hidden />
            Cancel
          </button>
          <button
            type="submit"
            className={buttonVariants({ size: "sm", className: "gap-1.5" })}
            disabled={sending}
          >
            {sending ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Send className="size-3.5" aria-hidden />}
            {sending ? "Sending…" : "Submit suggestion"}
          </button>
        </div>
      </div>

      <div className="min-h-[50vh] overflow-hidden rounded-lg border border-fd-border">
        <EditorWithToolbar
          ref={editorRef}
          content={html}
          contentKey={contentKey}
          title={title}
          onChange={onChange}
          showCardTools={false}
          showAiTools={false}
          defaultNavPaneHidden
          className="min-h-[50vh]"
        />
      </div>

      <div className="grid gap-1.5">
        <label htmlFor={`${fieldId}-note`} className="text-sm font-medium">
          Note for reviewers (optional)
        </label>
        <Textarea
          id={`${fieldId}-note`}
          value={note}
          onChange={(event) => onNoteChange(event.target.value)}
          maxLength={MAX_DOCS_EDIT_NOTE_LENGTH}
          rows={2}
          disabled={sending}
          placeholder="What should change, and why?"
        />
      </div>

      {/* Honeypot — leave empty */}
      <div className="absolute -left-[9999px] top-auto h-0 w-0 overflow-hidden" aria-hidden>
        <label htmlFor={`${fieldId}-website`}>Website</label>
        <input
          id={`${fieldId}-website`}
          tabIndex={-1}
          autoComplete="off"
          value={website}
          onChange={(event) => setWebsite(event.target.value)}
        />
      </div>

      {state.kind === "error" && (
        <p role="alert" className="text-sm text-destructive">
          {state.message}
        </p>
      )}
    </form>
  )
}
