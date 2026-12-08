/**
 * @fileoverview Fumadocs-style action rail for a selected Shared Cites card.
 *
 * Parks the eight card tools in a sticky sidebar (Embiggen, Copy, stars,
 * Open page, Full article, Open in LLM, AI Generate, collapse) and keeps the
 * AI prompt / result panel under those tools — the DocsPage toolbar pattern
 * for `/research/cards`, without pulling fumadocs into this package.
 */

"use client"

import { useMemo } from "react"
import { Eye, ExternalLink, FileText, X } from "lucide-react"
import { playUISoundEffect } from "@debate-ai/timer"

import { Button } from "../../ui/primitives/button"
import { Textarea } from "../../ui/primitives/textarea"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../../ui/primitives/dropdown-menu"
import { renderCardAiAnalysisHtml } from "../../lib/card-ai-analysis-markdown"
import { findCardSourceUrl } from "../../lib/card-source-url"
import { describeSourceUrlStatus, type SourceUrlCheck } from "../../lib/source-url-status"
import { CardCopyMenu } from "./CardCopyMenu"
import { CardStarRating } from "./CardStarRating"
import { SourceUrlStatusIcon } from "./SourceUrlStatusIcon"

type SearchResult = {
  id: number
  category: string
  researchField: string
  argBlock: string
  summary: string
  cite_short: string
  cite: string
  readCount: number
  highlightLength: number
  textLength: number
  word_count: number
  html: string
  tag: string
  year: string
  page: string
  sourceUrl?: string
  urlCheck?: SourceUrlCheck
}

export interface CardActionsSidebarProps {
  selectedResult: SearchResult | null
  viewMode: "read" | "highlight" | "underline"
  setViewMode: (mode: "read" | "highlight" | "underline") => void
  /** Source URL whose full-article panel is open, if any. */
  articleUrl: string | null
  onArticleUrlChange: (url: string | null) => void
  customPrompt: string
  setCustomPrompt: (prompt: string) => void
  aiResult: string
  generating: boolean
  handleGenerate: () => void
  onClose?: () => void
  onCollapse?: () => void
}

/**
 * Eight action tools + AI panel for every selected card. `CardCopyMenu` is the
 * Copy control (formats from PR #2650); the old plain clipboard Copy is gone.
 */
export function CardActionsSidebar({
  selectedResult,
  viewMode,
  setViewMode,
  articleUrl,
  onArticleUrlChange,
  customPrompt,
  setCustomPrompt,
  aiResult,
  generating,
  handleGenerate,
  onClose,
  onCollapse,
}: CardActionsSidebarProps) {
  const embiggen = viewMode !== "read"
  const sourceUrl = selectedResult ? findCardSourceUrl(selectedResult) : null
  const showArticle = sourceUrl !== null && articleUrl === sourceUrl

  const handleOpenInLLM = (platform: string) => {
    if (!selectedResult) return

    const htmlContent = selectedResult.html || ""
    const tempDiv = document.createElement("div")
    tempDiv.innerHTML = htmlContent
    const textContent = tempDiv.textContent || tempDiv.innerText || ""
    const fullContent = `${customPrompt}\n\n${selectedResult.tag}\n${selectedResult.cite}\n${selectedResult.summary}\n\n${textContent}`

    void navigator.clipboard.writeText(fullContent)

    const urls: Record<string, string> = {
      perplexity: "https://www.perplexity.ai/?q=",
      chatgpt: "https://chat.openai.com/?q=",
      claude: "https://claude.ai/new?q=",
      gemini: "https://gemini.google.com/?q=",
      qwksearch: "https://qwksearch.com/?q=",
    }
    const url = urls[platform]
    if (url) {
      window.open(`${url}${encodeURIComponent(fullContent)}`, "_blank")
    }
  }

  const aiResultHtml = useMemo(
    () => (aiResult ? renderCardAiAnalysisHtml(aiResult) : ""),
    [aiResult],
  )

  const toolClass = "w-full justify-start"

  return (
    <aside
      className="flex h-full min-h-0 flex-col overflow-hidden border-l bg-background"
      aria-label="Card actions"
      data-testid="card-actions-sidebar"
    >
      <div className="flex items-center justify-between gap-2 border-b px-3 py-2">
        <h3 className="text-sm font-semibold">Actions</h3>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Collapse card actions"
          onClick={() => {
            onClose?.()
            onCollapse?.()
          }}
        >
          <X className="h-5 w-5" />
        </Button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-3">
        <div className="flex flex-col gap-1.5" data-testid="card-action-tools" role="toolbar" aria-label="Card tools">
          <Button
            variant={embiggen ? "secondary" : "outline"}
            size="sm"
            role="switch"
            aria-checked={embiggen}
            className={toolClass}
            disabled={!selectedResult}
            title={embiggen ? "Embiggen on: only the highlighting is shown" : "Embiggen off: the whole card is shown"}
            onClick={() => {
              playUISoundEffect("shutter")
              setViewMode(embiggen ? "read" : "highlight")
            }}
          >
            <Eye className="mr-2 h-4 w-4" />
            Embiggen {embiggen ? "on" : "off"}
          </Button>

          {selectedResult ? (
            <CardCopyMenu
              className={toolClass}
              card={{
                tag: selectedResult.tag,
                cite: selectedResult.cite,
                cite_short: selectedResult.cite_short,
                html: selectedResult.html,
                summary: selectedResult.summary,
              }}
            />
          ) : (
            <Button variant="outline" size="sm" className={toolClass} disabled>
              Copy
            </Button>
          )}

          {selectedResult ? (
            <div className="rounded-md border px-2 py-1.5" data-testid="card-actions-stars">
              <CardStarRating cardId={selectedResult.id} />
            </div>
          ) : (
            <Button variant="outline" size="sm" className={toolClass} disabled>
              Rate
            </Button>
          )}

          {sourceUrl ? (
            <Button
              variant="outline"
              size="sm"
              asChild
              className={toolClass}
              title={`${sourceUrl}\n${describeSourceUrlStatus(selectedResult?.urlCheck).description}`}
            >
              <a href={sourceUrl} target="_blank" rel="noopener noreferrer">
                <SourceUrlStatusIcon check={selectedResult?.urlCheck} />
                Open page
                <ExternalLink className="ml-auto h-3 w-3 opacity-60" />
              </a>
            </Button>
          ) : (
            <Button variant="outline" size="sm" className={toolClass} disabled title="This card has no source URL">
              <ExternalLink className="mr-2 h-4 w-4" />
              Open page
            </Button>
          )}

          <Button
            variant={showArticle ? "secondary" : "outline"}
            size="sm"
            className={toolClass}
            disabled={!sourceUrl}
            aria-pressed={showArticle}
            title="Extract the full article and citation with qwksearch and show it beside this card"
            onClick={() => {
              if (!sourceUrl) return
              onArticleUrlChange(showArticle ? null : sourceUrl)
            }}
          >
            <FileText className="mr-2 h-4 w-4" />
            Full article
          </Button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" className={toolClass} disabled={!selectedResult}>
                <ExternalLink className="mr-2 h-4 w-4" />
                Open in LLM
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => handleOpenInLLM("perplexity")}>Perplexity</DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleOpenInLLM("chatgpt")}>ChatGPT</DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleOpenInLLM("claude")}>Claude</DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleOpenInLLM("gemini")}>Gemini</DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleOpenInLLM("qwksearch")}>qwksearch.com</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <Button
            onClick={handleGenerate}
            disabled={!selectedResult || generating}
            size="sm"
            className={toolClass}
          >
            {generating ? "Analyzing..." : "AI Generate"}
          </Button>
        </div>

        <Textarea
          placeholder="Enter custom prompt..."
          value={customPrompt}
          onChange={(e) => setCustomPrompt(e.target.value)}
          className="min-h-[100px] max-h-[200px] flex-none overflow-y-auto text-sm"
          aria-label="AI analysis prompt"
        />

        {aiResult && (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <div
              className="prose prose-sm dark:prose-invert max-w-none text-xs [&_h1]:text-sm [&_h2]:text-sm [&_h3]:text-sm [&_h4]:text-xs [&_ul]:my-1.5 [&_ol]:my-1.5 [&_p]:my-1.5 [&_li]:my-0.5"
              dangerouslySetInnerHTML={{ __html: aiResultHtml }}
            />
          </div>
        )}
      </div>
    </aside>
  )
}
