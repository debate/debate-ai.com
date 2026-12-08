/**
 * @fileoverview Compatibility export for the selected-card actions rail.
 *
 * Prefer {@link CardActionsSidebar}: it hosts the MDX-reader Actions set
 * (Navigation, Ask AI, Edit, Marks, Voice, References, Info, Flow chart) plus
 * the AI prompt / result panel. This wrapper keeps the historical
 * `AiAnalysisSidebar` name for public imports.
 */

"use client"

import { useState } from "react"
import type { SourceUrlCheck } from "../../lib/source-url-status"
import { CardActionsSidebar } from "./CardActionsSidebar"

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

interface AiAnalysisSidebarProps {
  selectedResult: SearchResult | null
  customPrompt: string
  setCustomPrompt: (prompt: string) => void
  aiResult: string
  generating: boolean
  handleGenerate: () => void
  /** @deprecated Formats live in {@link CardCopyMenu} inside the actions rail. */
  handleCopy?: () => void
  onClose?: () => void
  onCollapse?: () => void
  viewMode?: "read" | "highlight" | "underline"
  setViewMode?: (mode: "read" | "highlight" | "underline") => void
}

/**
 * @deprecated Use {@link CardActionsSidebar}. Kept so existing imports keep working.
 */
export function AiAnalysisSidebar({
  selectedResult,
  customPrompt,
  setCustomPrompt,
  aiResult,
  generating,
  handleGenerate,
  onClose,
  onCollapse,
  viewMode = "read",
  setViewMode = () => {},
}: AiAnalysisSidebarProps) {
  const [articleUrl, setArticleUrl] = useState<string | null>(null)

  return (
    <CardActionsSidebar
      selectedResult={selectedResult}
      viewMode={viewMode}
      setViewMode={setViewMode}
      articleUrl={articleUrl}
      onArticleUrlChange={setArticleUrl}
      customPrompt={customPrompt}
      setCustomPrompt={setCustomPrompt}
      aiResult={aiResult}
      generating={generating}
      handleGenerate={handleGenerate}
      onClose={onClose}
      onCollapse={onCollapse}
    />
  )
}
