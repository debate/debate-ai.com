// @vitest-environment jsdom
/**
 * Docs suggest-edit surface: reason-editor embed, Approve/Cancel at the
 * bottom, and Edit outline opening the DnD file-tree modal.
 *
 * NovelEditor's first paint (with `immediatelyRender={false}`) exposes
 * `editor: null`. Toolbar / BubbleMenus must wait for a live editor — they
 * call `editor.on(...)` without a null guard inside react-reason-editor.
 */
import { act, useEffect, useState } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { SuggestEditsRoot } from "../components/guides/suggest-edits-context"
import { SuggestEditsEditor } from "../components/guides/suggest-edits-editor"

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/**
 * When set, mock NovelEditor stays at `editor: null` until this resolve is
 * called — mirrors `immediatelyRender={false}` before the shell builds.
 */
let releaseEditor: (() => void) | null = null
let holdEditorNull = false

vi.mock("react-reason-editor/editor-kit", () => ({
  NovelEditor: ({
    initialContent,
    children,
  }: {
    initialContent?: string
    children: (api: {
      editor: { getHTML(): string } | null
      EditorSurface: (props: { className?: string }) => unknown
    }) => unknown
  }) => {
    const [editor, setEditor] = useState<{ getHTML(): string } | null>(() =>
      holdEditorNull ? null : { getHTML: () => String(initialContent ?? "") },
    )
    useEffect(() => {
      if (!holdEditorNull) return
      releaseEditor = () => setEditor({ getHTML: () => String(initialContent ?? "") })
      return () => {
        releaseEditor = null
      }
    }, [initialContent])
    return (
      <div data-testid="reason-editor">
        {children({
          editor,
          EditorSurface: ({ className }: { className?: string }) => (
            <div data-testid="editor-surface" className={className} />
          ),
        }) as never}
      </div>
    )
  },
  RichTextToolbar: () => <div data-testid="rich-text-toolbar" />,
  BubbleMenus: () => <div data-testid="bubble-menus" />,
  buildExtensions: () => [],
  createDefaultConfig: () => ({}),
}))

vi.mock("react-reason-editor/style.css", () => ({}))
vi.mock("react-reason-editor-sidebar/style.css", () => ({}))

vi.mock("react-reason-editor-sidebar", () => ({
  FileTree: ({ documents }: { documents: { id: string; title: string }[] }) => (
    <ul data-testid="outline-file-tree">
      {documents.map((doc) => (
        <li key={doc.id}>{doc.title}</li>
      ))}
    </ul>
  ),
}))

vi.mock("../components/guides/answer-markdown", () => ({
  renderAnswerMarkdown: (markdown: string) => `<h1>Title</h1><p>${markdown}</p>`,
}))

vi.mock("@debate-ai/reading-mode/export", () => ({
  htmlToMarkdown: () => "# Title\n\nEdited",
}))

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  holdEditorNull = false
  releaseEditor = null
  container = document.createElement("div")
  document.body.append(container)
  root = createRoot(container)
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      ok: true,
      text: async () => "# Title\n\nHello",
      json: async () => ({}),
    })),
  )
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  holdEditorNull = false
  releaseEditor = null
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

async function mountEditor() {
  await act(async () => {
    root.render(
      <SuggestEditsRoot page="/docs/features/videos" title="Videos" markdownUrl="/docs/features/videos.mdx">
        <SuggestEditsEditor />
      </SuggestEditsRoot>,
    )
  })
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })
}

describe("SuggestEditsEditor", () => {
  it("mounts react-reason-editor for the page body", async () => {
    await mountEditor()
    expect(container.querySelector("[data-testid='reason-editor']")).toBeTruthy()
    expect(container.querySelector("[data-docs-suggest-edits]")).toBeTruthy()
  })

  it("keeps Approve and Cancel at the bottom of the form", async () => {
    await mountEditor()
    const form = container.querySelector("[data-docs-suggest-edits]")!
    const actionRow = form.querySelector(".border-t")
    expect(actionRow?.textContent).toMatch(/Cancel/)
    expect(actionRow?.textContent).toMatch(/Approve/)
    const editor = form.querySelector("[data-testid='reason-editor']")!
    expect(
      Boolean(editor.compareDocumentPosition(actionRow!) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true)
  })

  it("opens the outline modal with a file tree", async () => {
    await mountEditor()
    await act(async () => {
      container.querySelector<HTMLButtonElement>("[data-docs-edit-outline]")!.click()
    })
    // DialogContent portals to document.body, not the React root container.
    expect(document.querySelector("[data-docs-outline-modal]")).toBeTruthy()
    expect(document.querySelector("[data-testid='outline-file-tree']")).toBeTruthy()
    expect(document.querySelector("[data-testid='outline-file-tree']")!.textContent).toMatch(/Title/)
  })

  it("defers toolbar and bubble menus until NovelEditor's editor is live", async () => {
    holdEditorNull = true
    await mountEditor()
    expect(container.querySelector("[data-testid='editor-surface']")).toBeTruthy()
    expect(container.querySelector("[data-testid='rich-text-toolbar']")).toBeNull()
    expect(container.querySelector("[data-testid='bubble-menus']")).toBeNull()

    await act(async () => {
      releaseEditor?.()
    })
    expect(container.querySelector("[data-testid='rich-text-toolbar']")).toBeTruthy()
    expect(container.querySelector("[data-testid='bubble-menus']")).toBeTruthy()
  })
})
