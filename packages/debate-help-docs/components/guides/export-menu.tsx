"use client"
/**
 * @file export-menu.tsx
 * @description Export actions for Synergy Slayer pages: saves what the reader
 * sees (the page) as a PDF, a Word `.docx`, Markdown, or a Google Doc.
 *
 * Shown as Lucide icon-only buttons in the Ask AI dropdown (after Copy page),
 * not as a standalone toolbar Export menu.
 *
 * - **PDF** prints a clean copy of the text from a hidden frame; the browser's
 *   print dialog saves it ("Save as PDF").
 * - **Word (.docx)** runs the text through Debate Editor's own `.docx` writer
 *   (`@debate-ai/editor`, loaded on click), so the file opens in Verbatim
 *   with underlining and highlights. If the editor can't read the HTML, a
 *   Word-readable `.doc` of the same HTML is saved instead.
 * - **Markdown (.md)** converts the rendered text (`htmlToMarkdown`), keeping
 *   `==highlights==` and `<u>underlining</u>`.
 * - **Google Doc** copies the formatted text and opens a new Google Doc
 *   (docs.new) to paste it into: there's no Google sign-in on the docs site.
 *
 * The conversions live in `@debate-ai/reading-mode/export`.
 */
import { useEffect, useState } from "react"
import { FileDown, FileText, FileType, Printer } from "lucide-react"
import {
  exportFileName,
  exportableHtml,
  htmlToMarkdown,
  standaloneHtmlDocument,
} from "@debate-ai/reading-mode/export"
import { cn } from "../../lib/utils"
import { Tooltip, TooltipContent, TooltipTrigger } from "../ui/tooltip"

type ExportKind = "pdf" | "docx" | "md" | "gdoc"

function download(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Prints `documentHtml` from a hidden frame, so the site's chrome stays out of the PDF. */
function printDocument(documentHtml: string) {
  const frame = document.createElement("iframe")
  frame.setAttribute("aria-hidden", "true")
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;"
  document.body.appendChild(frame)
  const remove = () => setTimeout(() => frame.remove(), 1000)
  frame.onload = () => {
    const win = frame.contentWindow
    if (!win) return remove()
    win.addEventListener("afterprint", remove)
    win.focus()
    win.print()
  }
  frame.srcdoc = documentHtml
}

/** A `.docx` from Debate Editor's writer, or null when it couldn't read the HTML. */
async function docxBlob(html: string): Promise<Blob | null> {
  try {
    const [{ parseHtml }, { exportDocxBlob }] = await Promise.all([
      import("@debate-ai/editor/html-bridge"),
      import("@debate-ai/editor/engine"),
    ])
    const parsed = parseHtml(html)
    if (!parsed.ok) return null
    return await exportDocxBlob(parsed.doc)
  } catch (error) {
    console.warn("[docs export] .docx writer failed, saving a Word HTML file instead", error)
    return null
  }
}

async function copyRichText(html: string, text: string) {
  if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
    await navigator.clipboard.write([
      new ClipboardItem({
        "text/html": new Blob([html], { type: "text/html" }),
        "text/plain": new Blob([text], { type: "text/plain" }),
      }),
    ])
  } else {
    await navigator.clipboard.writeText(text)
  }
}

const ITEMS: { kind: ExportKind; label: string; tip: string; icon: typeof FileText }[] = [
  {
    kind: "pdf",
    label: "Export as PDF",
    tip: "Print a clean copy of this page and choose Save as PDF in the print dialog.",
    icon: Printer,
  },
  {
    kind: "docx",
    label: "Export as Word (.docx)",
    tip: "Download a .docx that opens in Word or Verbatim with underlining and highlights.",
    icon: FileType,
  },
  {
    kind: "md",
    label: "Export as Markdown (.md)",
    tip: "Download Markdown that keeps ==highlights== and <u>underlining</u>.",
    icon: FileText,
  },
  {
    kind: "gdoc",
    label: "Export as Google Doc",
    tip: "Copy the formatted page and open a new Google Doc to paste it into.",
    icon: FileDown,
  },
]

/**
 * Icon-only export actions. `getRoot` returns the element holding the text to
 * export (looked up on click, so it can be content loaded later).
 */
export function ExportActions({
  title,
  getRoot,
  className,
}: {
  title: string
  getRoot: () => Element | null
  className?: string
}) {
  const [busy, setBusy] = useState<ExportKind | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), 4000)
    return () => clearTimeout(timer)
  }, [notice])

  const run = async (kind: ExportKind) => {
    const root = getRoot()
    if (!root) {
      setNotice("Nothing to export yet")
      return
    }
    setBusy(kind)
    try {
      const html = exportableHtml(root)
      if (kind === "pdf") {
        printDocument(standaloneHtmlDocument(title, html))
        setNotice("Choose “Save as PDF” in the print dialog")
      } else if (kind === "md") {
        download(new Blob([htmlToMarkdown(root, title)], { type: "text/markdown;charset=utf-8" }), exportFileName(title, "md"))
      } else if (kind === "docx") {
        const blob = await docxBlob(`<h1>${title.replace(/</g, "&lt;")}</h1>${html}`)
        if (blob) download(blob, exportFileName(title, "docx"))
        else download(new Blob([standaloneHtmlDocument(title, html)], { type: "application/msword" }), exportFileName(title, "doc"))
      } else {
        // Copy while this page still has focus (the clipboard needs it), then open the doc.
        await copyRichText(standaloneHtmlDocument(title, html), htmlToMarkdown(root, title))
        const tab = window.open("https://docs.new", "_blank")
        if (tab) tab.opener = null
        setNotice(tab === null ? "Copied. Open docs.new and paste (Ctrl+V)" : "Copied. Paste it into the new Google Doc (Ctrl+V)")
      }
    } catch (error) {
      console.warn("[docs export] failed", error)
      setNotice("Export failed")
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className={cn("page-ask-ai-exports", className)} role="group" aria-label="Export page">
      {ITEMS.map(({ kind, label, tip, icon: Icon }) => (
        <Tooltip key={kind} delayDuration={200}>
          <TooltipTrigger asChild>
            <button
              type="button"
              className="page-ask-ai-export"
              aria-label={label}
              disabled={busy !== null}
              aria-busy={busy === kind}
              onClick={() => void run(kind)}
            >
              <Icon aria-hidden />
            </button>
          </TooltipTrigger>
          <TooltipContent side="top" className="z-[75] max-w-64">
            <span className="block font-semibold">{label}</span>
            <span className="block whitespace-pre-line text-slate-300">{tip}</span>
          </TooltipContent>
        </Tooltip>
      ))}
      {notice ? (
        <span className="page-ask-ai-export-notice" role="status">
          {notice}
        </span>
      ) : null}
    </div>
  )
}

/** Synergy Slayer page export actions: exports this page's text (`.synergy-slayer-doc`). */
export function PageExportActions({ title, className }: { title: string; className?: string }) {
  return <ExportActions title={title} getRoot={() => document.querySelector(".synergy-slayer-doc")} className={className} />
}
