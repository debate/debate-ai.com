/**
 * @fileoverview Compatibility export for the selected-card actions rail.
 *
 * Prefer {@link CardActionsSidebar}: it hosts the MDX-reader Actions menus
 * registered from help-docs. This wrapper keeps the historical
 * `AiAnalysisSidebar` name for public imports.
 */

"use client"

import { useEffect, useMemo, useState } from "react"
import type { SourceUrlCheck } from "../../lib/source-url-status"
import {
  buildSharedCitesActionsContext,
  sharedCitesCardMarkdown,
} from "../../lib/shared-cites-actions-context"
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
  /** @deprecated Formats live in the registered MDX Edit menu. */
  handleCopy?: () => void
  onClose?: () => void
  onCollapse?: () => void
  viewMode?: "read" | "highlight" | "underline"
  setViewMode?: (mode: "read" | "highlight" | "underline") => void
  searchResults?: ReadonlyArray<SearchResult>
  selectedIndex?: number
}

/**
 * @deprecated Use {@link CardActionsSidebar}. Kept so existing imports keep working.
 */
export function AiAnalysisSidebar({
  selectedResult,
  onClose,
  onCollapse,
  searchResults = [],
  selectedIndex = -1,
}: AiAnalysisSidebarProps) {
  const [markdownUrl, setMarkdownUrl] = useState<string | null>(null)

  const markdown = useMemo(
    () => (selectedResult ? sharedCitesCardMarkdown(selectedResult) : ""),
    [selectedResult],
  )

  useEffect(() => {
    if (!markdown) {
      setMarkdownUrl(null)
      return
    }
    const url = URL.createObjectURL(new Blob([markdown], { type: "text/markdown;charset=utf-8" }))
    setMarkdownUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [markdown])

  const toolsContext = useMemo(
    () =>
      buildSharedCitesActionsContext({
        selectedResult,
        searchResults,
        selectedIndex,
        markdownUrl,
      }),
    [selectedResult, searchResults, selectedIndex, markdownUrl],
  )

  return (
    <CardActionsSidebar
      toolsContext={toolsContext}
      onClose={onClose}
      onCollapse={onCollapse}
    />
  )
}
