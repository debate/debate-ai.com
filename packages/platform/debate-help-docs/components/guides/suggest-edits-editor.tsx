"use client"
/**
 * @file suggest-edits-editor.tsx
 * @description Suggest-edit page body: qwksearch `react-reason-editor`
 * (`NovelEditor` + toolbar), bottom Approve / Cancel, and an "Edit outline"
 * modal with `react-reason-editor-sidebar`'s DnD `FileTree`. Loaded lazily
 * from `suggest-edits.tsx` so the Edit control stays light.
 */
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react"
import {
  BubbleMenus,
  NovelEditor,
  RichTextToolbar,
  buildExtensions,
  createDefaultConfig,
} from "react-reason-editor/editor-kit"
import { FileTree } from "react-reason-editor-sidebar"
import type { OutlineDocument } from "../../lib/docs-edit-outline"
import { htmlToMarkdown } from "@debate-ai/reading-mode/export"
import { ListTree, Loader2, Send, X } from "lucide-react"
import {
  DOCS_EDIT_SUBMITTED_STORAGE_KEY,
  MAX_DOCS_EDIT_NOTE_LENGTH,
  MAX_DOCS_EDIT_TEXT_LENGTH,
  MAX_LOCAL_SUBMITTED_SUGGESTIONS,
  docsEditDraftStorageKey,
  type LocalSubmittedDocsEdit,
} from "../../lib/docs-edit-suggestions"
import {
  htmlToOutlineDocuments,
  moveOutlineDocument,
  outlineDocumentsToHtml,
} from "../../lib/docs-edit-outline"
import { renderAnswerMarkdown } from "./answer-markdown"
import { buttonVariants } from "../ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog"
import { Textarea } from "../ui/textarea"
import { useSuggestEdits } from "./suggest-edits-context"

/** Same endpoint as `DOCS_EDIT_SUGGESTIONS_ENDPOINT` in `suggest-edits.tsx`. */
const DOCS_EDIT_SUGGESTIONS_ENDPOINT = "/api/docs-edit-suggestions"

import "react-reason-editor/style.css"
import "react-reason-editor-sidebar/style.css"

/** Minimal editor surface used for getHTML on submit. */
type EditorHtmlHandle = { getHTML(): string }

type SubmitState =
  | { kind: "idle" }
  | { kind: "sending" }
  | { kind: "sent" }
  | { kind: "error"; message: string }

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

/** Replace the text of the first heading in a section's HTML. */
function renameHeadingInSection(sectionHtml: string, newTitle: string): string {
  if (typeof DOMParser === "undefined") return sectionHtml
  const doc = new DOMParser().parseFromString(`<div id="root">${sectionHtml}</div>`, "text/html")
  const root = doc.getElementById("root")
  if (!root) return sectionHtml
  const heading = root.querySelector("h1,h2,h3,h4,h5,h6")
  if (!heading) return sectionHtml
  heading.textContent = newTitle
  return root.innerHTML
}

export function SuggestEditsEditor() {
  const { page, title, markdownUrl, exitEdit } = useSuggestEdits()
  const editorRef = useRef<EditorHtmlHandle | null>(null)
  const fieldId = useId()
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [originalMarkdown, setOriginalMarkdown] = useState("")
  const [html, setHtml] = useState("")
  const [contentKey, setContentKey] = useState(`suggest-${page}`)
  const [note, setNote] = useState("")
  const [website, setWebsite] = useState("")
  const [state, setState] = useState<SubmitState>({ kind: "idle" })
  const [outlineOpen, setOutlineOpen] = useState(false)
  const [theme, setTheme] = useState("light")
  const draftTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const editorExtensions = useMemo(() => buildExtensions(createDefaultConfig()), [])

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

  const applyOutlineHtml = useCallback(
    (nextHtml: string) => {
      setHtml(nextHtml)
      setContentKey(`suggest-${page}-outline-${Date.now()}`)
      persistDraft(nextHtml, note, originalMarkdown)
    },
    [note, originalMarkdown, page, persistDraft],
  )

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
            Edit the page below, then approve at the bottom. No account needed.
          </p>
        </div>
        <button
          type="button"
          className={buttonVariants({ size: "sm", variant: "outline", className: "gap-1.5" })}
          onClick={() => setOutlineOpen(true)}
          disabled={sending}
          data-docs-edit-outline
        >
          <ListTree className="size-3.5" aria-hidden />
          Edit outline
        </button>
      </div>

      <div className="min-h-[50vh] overflow-hidden rounded-lg border border-fd-border bg-background">
        <NovelEditor
          key={contentKey}
          extensions={editorExtensions}
          initialContent={html}
          rebuildKey={contentKey}
          // SSR-safe: NovelEditor's first paint has `editor: null` until the
          // shell builds. BubbleMenus / RichTextToolbar subscribe with
          // `editor.on(...)` (and DragHandle reads `editor.isDestroyed`) with
          // no null guard — mount them only once the render-prop editor is live.
          immediatelyRender={false}
          className="min-h-[50vh]"
          onEditor={(editor) => {
            editorRef.current = editor
          }}
          onUpdate={({ editor }) => onChange(editor.getHTML())}
        >
          {({ EditorSurface, editor }) => (
            <div className="flex min-h-[50vh] flex-col">
              {editor ? (
                <div className="border-b border-fd-border px-1 py-1">
                  <RichTextToolbar theme={theme} setTheme={setTheme} />
                </div>
              ) : null}
              <EditorSurface className="min-h-[46vh] px-3 py-2" />
              {editor ? <BubbleMenus /> : null}
            </div>
          )}
        </NovelEditor>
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

      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-fd-border pt-3">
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
          {sending ? "Sending…" : "Approve"}
        </button>
      </div>

      <OutlineEditDialog
        open={outlineOpen}
        onOpenChange={setOutlineOpen}
        html={editorRef.current?.getHTML() ?? html}
        onApply={applyOutlineHtml}
      />
    </form>
  )
}

function OutlineEditDialog({
  open,
  onOpenChange,
  html,
  onApply,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  html: string
  onApply: (nextHtml: string) => void
}) {
  const [preface, setPreface] = useState("")
  const [documents, setDocuments] = useState<OutlineDocument[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    const parsed = htmlToOutlineDocuments(html)
    setPreface(parsed.preface)
    setDocuments(parsed.documents)
    setActiveId(parsed.documents[0]?.id ?? null)
  }, [open, html])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg" data-docs-outline-modal>
        <DialogHeader>
          <DialogTitle>Edit outline</DialogTitle>
          <DialogDescription>
            Drag sections to reorder this page&apos;s headings. Nested headings stay under their parent.
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-[50vh] min-h-[12rem] overflow-auto rounded-md border border-fd-border bg-fd-background p-2">
          {documents.length === 0 ? (
            <p className="px-2 py-6 text-center text-sm text-fd-muted-foreground">
              No headings in this page yet. Add headings in the editor first.
            </p>
          ) : (
            <FileTree
              documents={documents}
              activeId={activeId}
              onSelect={setActiveId}
              onMove={(draggedId, targetId, position) => {
                setDocuments((current) => moveOutlineDocument(current, draggedId, targetId, position))
              }}
              onRename={(id, newTitle) => {
                setDocuments((current) =>
                  current.map((doc) => {
                    if (doc.id !== id) return doc
                    return {
                      ...doc,
                      title: newTitle,
                      content: renameHeadingInSection(doc.content, newTitle),
                    }
                  }),
                )
              }}
            />
          )}
        </div>
        <DialogFooter>
          <button
            type="button"
            className={buttonVariants({ size: "sm", variant: "outline" })}
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </button>
          <button
            type="button"
            className={buttonVariants({ size: "sm" })}
            disabled={documents.length === 0}
            onClick={() => {
              onApply(outlineDocumentsToHtml(preface, documents))
              onOpenChange(false)
            }}
          >
            Apply outline
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
