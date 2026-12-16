"use client"
/**
 * @file suggest-edits.tsx
 * @description Docs toolbar **Edit** control and the page-body swap into
 * suggest-edit mode. The reason-editor surface lives in
 * `suggest-edits-editor.tsx` and is loaded only after edit mode is entered,
 * so the toolbar / Marks control stay free of that bundle.
 *
 * The server never renders the editor (edit mode starts false; users enter it
 * with a click), so the server build swaps the loader for a stub. Same pattern
 * as `ResearchAgentEmbed`: `import.meta.env.SSR` is a literal `true` there,
 * which drops the `import()` of `suggest-edits-editor` (and with it
 * react-reason-editor + html-to-docx, ~4.5 MiB) from the Worker. With
 * `no_bundle`, every SSR `.js` counts against Cloudflare's 63.9 MiB upload
 * cap whether a request ever imports it.
 */
import { lazy, Suspense, type ReactElement, type ReactNode } from "react"
import { FilePenLine, Loader2 } from "lucide-react"
import { cn } from "../../lib/utils"
import { buttonVariants } from "../ui/button"
import { ToolbarItem } from "../fumadocs/layout/header-toolbar"
import { useSuggestEdits } from "./suggest-edits-context"

export {
  SuggestEditsRoot,
  useSuggestEditsOptional,
  type SuggestEditsRootProps,
} from "./suggest-edits-context"

/** Where suggestions are posted. */
export const DOCS_EDIT_SUGGESTIONS_ENDPOINT = "/api/docs-edit-suggestions"

const loadSuggestEditsEditor = async () => {
  const mod = await import("./suggest-edits-editor")
  return { default: mod.SuggestEditsEditor }
}

/** Empty shell so the SSR graph never pulls react-reason-editor into the Worker. */
const stubSuggestEditsEditor = async () => ({
  default: function SuggestEditsEditorStub(): ReactElement {
    return <></>
  },
})

const SuggestEditsEditor = lazy(
  import.meta.env.SSR ? stubSuggestEditsEditor : loadSuggestEditsEditor,
)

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
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[40vh] items-center justify-center gap-2 text-fd-muted-foreground" role="status">
          <Loader2 className="size-4 animate-spin" aria-hidden />
          Loading editor…
        </div>
      }
    >
      <SuggestEditsEditor />
    </Suspense>
  )
}
