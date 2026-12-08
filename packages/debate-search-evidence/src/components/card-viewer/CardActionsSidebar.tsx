/**
 * @fileoverview Fumadocs-style Actions rail for Shared Cites / `/cite/…`.
 *
 * Ports the docs MDX reader toolbar set of eight tools into a sticky sidebar
 * (Navigation, Ask AI, Edit, Marks, Voice, References, Info, Flow chart),
 * adapted for a selected evidence card rather than an MDX page. Collapse stays
 * in the header. Does not import `@debate-ai/help-docs` (dependency cycle).
 */

"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import {
  Compass,
  ExternalLink,
  Eye,
  FileText,
  Highlighter,
  Info,
  MessageCircleQuestion,
  Network,
  Pencil,
  Volume2,
  VolumeX,
  X,
} from "lucide-react"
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
import { cardVoiceTexts } from "../../lib/card-voice-text"
import { CardCopyMenu } from "./CardCopyMenu"
import { CardStarRating } from "./CardStarRating"
import { SourceUrlStatusIcon } from "./SourceUrlStatusIcon"
import type { SearchResult as LayoutSearchResult } from "../../types"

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
  /** Result list for Navigation (previous / next card). */
  searchResults?: ReadonlyArray<LayoutSearchResult | SearchResult>
  selectedIndex?: number
  selectResult?: (result: LayoutSearchResult | SearchResult, index: number) => void
}

const TOOL =
  "w-full justify-start gap-2 [&_svg]:size-3.5 [&_svg]:text-muted-foreground"

/** Speaks card Voice texts with the browser speech API (docs Voice analogue). */
function speakCardVoice(texts: string[], signal: AbortSignal): Promise<void> {
  if (typeof window === "undefined" || !window.speechSynthesis) {
    return Promise.reject(new Error("Speech synthesis unavailable"))
  }
  window.speechSynthesis.cancel()
  return new Promise((resolve, reject) => {
    let i = 0
    const next = () => {
      if (signal.aborted) {
        window.speechSynthesis.cancel()
        reject(new DOMException("Aborted", "AbortError"))
        return
      }
      if (i >= texts.length) {
        resolve()
        return
      }
      const utter = new SpeechSynthesisUtterance(texts[i]!)
      i += 1
      utter.onend = () => next()
      utter.onerror = () => next()
      window.speechSynthesis.speak(utter)
    }
    signal.addEventListener("abort", () => {
      window.speechSynthesis.cancel()
      reject(new DOMException("Aborted", "AbortError"))
    }, { once: true })
    next()
  })
}

/**
 * Eight MDX-reader tools + AI panel for every selected card. Edit remounts
 * {@link CardCopyMenu}; Marks is Embiggen; Flow chart runs AI Generate.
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
  searchResults = [],
  selectedIndex = -1,
  selectResult,
}: CardActionsSidebarProps) {
  const marksOn = viewMode !== "read"
  const sourceUrl = selectedResult ? findCardSourceUrl(selectedResult) : null
  const showArticle = sourceUrl !== null && articleUrl === sourceUrl
  const [infoOpen, setInfoOpen] = useState(false)
  const [reading, setReading] = useState(false)
  const voiceAbort = useRef<AbortController | null>(null)
  const infoRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    return () => {
      voiceAbort.current?.abort()
      voiceAbort.current = null
    }
  }, [])

  useEffect(() => {
    voiceAbort.current?.abort()
    voiceAbort.current = null
    setReading(false)
  }, [selectedResult?.id])

  useEffect(() => {
    if (!infoOpen) return
    const onDown = (event: MouseEvent) => {
      if (!infoRef.current?.contains(event.target as Node)) setInfoOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setInfoOpen(false)
    }
    document.addEventListener("mousedown", onDown)
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("mousedown", onDown)
      document.removeEventListener("keydown", onKey)
    }
  }, [infoOpen])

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

  const canGoPrev = Boolean(selectResult && selectedIndex > 0 && searchResults[selectedIndex - 1])
  const canGoNext = Boolean(
    selectResult && selectedIndex >= 0 && selectedIndex < searchResults.length - 1 && searchResults[selectedIndex + 1],
  )

  const toggleVoice = () => {
    if (!selectedResult) return
    if (reading) {
      voiceAbort.current?.abort()
      voiceAbort.current = null
      setReading(false)
      return
    }
    const spoken = selectedResult.cite_short || selectedResult.cite
    const texts = cardVoiceTexts(spoken, selectedResult.html)
    if (texts.length === 0) return
    const ctrl = new AbortController()
    voiceAbort.current = ctrl
    setReading(true)
    void speakCardVoice(texts, ctrl.signal)
      .catch((err: unknown) => {
        // Abort when the user stops or switches cards is expected.
        if (err instanceof DOMException && err.name === "AbortError") return
        throw err
      })
      .finally(() => {
        if (voiceAbort.current === ctrl) {
          voiceAbort.current = null
          setReading(false)
        }
      })
  }

  const copyable = selectedResult
    ? {
        tag: selectedResult.tag,
        cite: selectedResult.cite,
        cite_short: selectedResult.cite_short,
        html: selectedResult.html,
        summary: selectedResult.summary,
      }
    : null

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
        <div
          className="flex flex-col gap-1.5"
          data-testid="card-action-tools"
          role="toolbar"
          aria-label="Page tools"
        >
          {/* 1. Navigation — previous / next card in the result list */}
          <div className="grid grid-cols-2 gap-1.5" data-testid="card-actions-navigation">
            <Button
              variant="outline"
              size="sm"
              className={TOOL}
              disabled={!canGoPrev}
              title="Previous card in results"
              onClick={() => {
                if (!selectResult || selectedIndex <= 0) return
                const prev = searchResults[selectedIndex - 1]
                if (prev) selectResult(prev, selectedIndex - 1)
              }}
            >
              <Compass className="mr-2 h-4 w-4" />
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              className={TOOL}
              disabled={!canGoNext}
              title="Next card in results"
              onClick={() => {
                if (!selectResult || selectedIndex < 0) return
                const next = searchResults[selectedIndex + 1]
                if (next) selectResult(next, selectedIndex + 1)
              }}
            >
              <Compass className="mr-2 h-4 w-4" />
              Next
            </Button>
          </div>

          {/* 2. Ask AI — open the card in an LLM chat (docs Ask AI analogue) */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                className={TOOL}
                disabled={!selectedResult}
                title="Ask AI about this card"
                data-testid="card-actions-ask-ai"
              >
                <MessageCircleQuestion className="mr-2 h-4 w-4" />
                Ask AI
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

          {/* 3. Edit — copy formats for Debate Editor (docs Suggest edits analogue) */}
          {copyable ? (
            <CardCopyMenu
              className={TOOL}
              card={copyable}
              label="Edit"
              title="Copy card text for Debate Editor"
              icon={Pencil}
              testId="card-actions-edit"
            />
          ) : (
            <Button variant="outline" size="sm" className={TOOL} disabled data-testid="card-actions-edit">
              <Pencil className="mr-2 h-4 w-4" />
              Edit
            </Button>
          )}

          {/* 4. Marks — Embiggen / highlight-only (docs Marks analogue) */}
          <Button
            variant={marksOn ? "secondary" : "outline"}
            size="sm"
            role="switch"
            aria-checked={marksOn}
            aria-label={marksOn ? "Marks on" : "Marks off"}
            className={TOOL}
            disabled={!selectedResult}
            title={
              marksOn
                ? "Marks on: only the highlighting is shown"
                : "Marks off: the whole card is shown"
            }
            data-testid="card-actions-marks"
            onClick={() => {
              playUISoundEffect("shutter")
              setViewMode(marksOn ? "read" : "highlight")
            }}
          >
            <Highlighter className="mr-2 h-4 w-4" />
            Marks {marksOn ? "on" : "off"}
            <Eye className="ml-auto h-3.5 w-3.5 opacity-60" />
          </Button>

          {/* 5. Voice — read aloud tag + underlined/highlighted text */}
          <Button
            variant={reading ? "secondary" : "outline"}
            size="sm"
            className={TOOL}
            disabled={!selectedResult}
            title={reading ? "Stop reading aloud" : "Read aloud: cite, then highlighted text"}
            data-testid="card-actions-voice"
            aria-pressed={reading}
            onClick={toggleVoice}
          >
            {reading ? <VolumeX className="mr-2 h-4 w-4" /> : <Volume2 className="mr-2 h-4 w-4" />}
            {reading ? "Stop" : "Voice"}
          </Button>

          {/* 6. References — source page + full article extract */}
          <div className="flex flex-col gap-1.5" data-testid="card-actions-references">
            {sourceUrl ? (
              <Button
                variant="outline"
                size="sm"
                asChild
                className={TOOL}
                title={`${sourceUrl}\n${describeSourceUrlStatus(selectedResult?.urlCheck).description}`}
              >
                <a href={sourceUrl} target="_blank" rel="noopener noreferrer">
                  <SourceUrlStatusIcon check={selectedResult?.urlCheck} />
                  References
                  <ExternalLink className="ml-auto h-3 w-3 opacity-60" />
                </a>
              </Button>
            ) : (
              <Button
                variant="outline"
                size="sm"
                className={TOOL}
                disabled
                title="This card has no source URL"
              >
                <ExternalLink className="mr-2 h-4 w-4" />
                References
              </Button>
            )}
            <Button
              variant={showArticle ? "secondary" : "outline"}
              size="sm"
              className={TOOL}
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
          </div>

          {/* 7. Info — card metrics */}
          <div ref={infoRef} className="relative" data-testid="card-actions-info">
            <Button
              variant={infoOpen ? "secondary" : "outline"}
              size="sm"
              className={TOOL}
              disabled={!selectedResult}
              aria-haspopup="dialog"
              aria-expanded={infoOpen}
              title="Stats for this card: words, year, reads, and rating"
              onClick={() => setInfoOpen((v) => !v)}
            >
              <Info className="mr-2 h-4 w-4" />
              Info
            </Button>
            {infoOpen && selectedResult && (
              <div
                role="dialog"
                aria-label="Card metrics"
                className="absolute start-0 z-20 mt-1 w-full rounded-lg border bg-popover p-3 text-popover-foreground shadow-lg"
              >
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Card metrics
                </p>
                <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
                  <div>
                    <dt className="text-xs text-muted-foreground">Words</dt>
                    <dd className="font-medium tabular-nums">{selectedResult.word_count || "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Year</dt>
                    <dd className="font-medium">{selectedResult.year || "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Reads</dt>
                    <dd className="font-medium tabular-nums">{selectedResult.readCount}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Category</dt>
                    <dd className="truncate font-medium">{selectedResult.category || "—"}</dd>
                  </div>
                </dl>
                <div className="mt-3 border-t pt-2" data-testid="card-actions-stars">
                  <CardStarRating cardId={selectedResult.id} />
                </div>
              </div>
            )}
          </div>

          {/* 8. Flow chart — AI argument analysis (docs Flow chart analogue) */}
          <Button
            onClick={handleGenerate}
            disabled={!selectedResult || generating}
            size="sm"
            className={TOOL}
            title="Generate an AI argument flow analysis of this card"
            data-testid="card-actions-flow-chart"
          >
            <Network className="mr-2 h-4 w-4" />
            {generating ? "Analyzing..." : "Flow chart"}
          </Button>
        </div>

        <Textarea
          placeholder="Enter custom Ask AI / Flow chart prompt..."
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
