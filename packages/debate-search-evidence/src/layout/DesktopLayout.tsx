/**
 * @fileoverview Desktop layout for the CARD search interface.
 *
 * Renders a horizontal {@link ResizablePanelGroup} with:
 * - **Left panel**: Search sidebar with filters and result list
 * - **Center panel**: fumadocs MDX card article (`layout="page"`)
 * - **Right panel** (collapsible): MDX docs page-tool Actions rail
 *
 * Each panel is separated by a draggable {@link ResizableHandle}.
 * Hidden on mobile (`hidden md:block`).
 *
 * @module components/debate/DebateCardSearch/layout/DesktopLayout
 */

"use client"

import { useEffect, useMemo, useState } from "react"
import { ResizablePanelGroup, ResizablePanel, ResizableHandle } from "../ui/primitives/resizable"
import { ResearchSearchSidebar, type SearchFilters } from "../components/search/ResearchSearchSidebar"
import { CardContentViewer } from "../components/card-viewer/CardContentViewer"
import { CardActionsSidebar } from "../components/card-viewer/CardActionsSidebar"
import {
  getSharedCitesPageTools,
  type SharedCitesOutlineItem,
} from "../components/card-viewer/shared-cites-page-tools"
import {
  buildSharedCitesActionsContext,
  sharedCitesCardMarkdown,
} from "../lib/shared-cites-actions-context"
import type { SearchResult } from "../types"
import type { SetSearchTermOptions } from "../hooks/useSearchState"

/**
 * Panel sizes as percentages of the group, with floors that keep each pane
 * readable. Strings on purpose: react-resizable-panels v4 treats a bare number
 * as pixels, which once opened the page with 20px panes.
 */
export const DESKTOP_PANEL_SIZES = {
  results: { defaultSize: "25%", minSize: "15%", maxSize: "50%" },
  card: { defaultSize: "50%", collapsedDefaultSize: "75%", minSize: "25%", maxSize: "80%" },
  ai: { defaultSize: "25%", minSize: "15%", maxSize: "50%" },
} as const

/** Props for the {@link DesktopLayout} component. */
interface DesktopLayoutProps {
  /** Current search term. */
  searchTerm: string
  /** Sets the term; `{ immediate: true }` searches without waiting out the debounce. */
  setSearchTerm: (term: string, options?: SetSearchTermOptions) => void
  /** Current sort field and direction (e.g. `"_text_match:desc"`). */
  sortBy: string
  /** Setter for the sort order. */
  setSortBy: (sort: string) => void
  /** Active search filters. */
  filters: SearchFilters
  /** Setter for search filters. */
  setFilters: (filters: SearchFilters) => void
  /** Array of search results returned from the API. */
  searchResults: SearchResult[]
  /** Total number of matching results (may exceed the returned page). */
  totalResults: number
  /** Index of the currently selected result in {@link searchResults}. */
  selectedIndex: number
  /** Callback to select a result by reference and index. */
  selectResult: (result: SearchResult, index: number) => void
  /** Whether search results are currently loading. */
  isLoading: boolean
  /** The most recent request's failure, shown when it returned nothing. */
  searchError?: string | null
  /** The currently selected search result (or null). */
  selectedResult: SearchResult | null
  /** Card content view mode. */
  viewMode: "read" | "highlight" | "underline"
  /** Setter for the card view mode. */
  setViewMode: (mode: "read" | "highlight" | "underline") => void
  /** Whether the AI / actions sidebar is collapsed. */
  isAiAnalysisSidebarCollapsed: boolean
  /** Callback to collapse the AI sidebar. */
  onCollapseAi: () => void
  /** Callback to close the AI sidebar overlay on mobile. */
  onCloseAi: () => void
  /** Custom AI prompt text. */
  customPrompt: string
  /** Setter for the AI prompt. */
  setCustomPrompt: (prompt: string) => void
  /** AI-generated analysis text. */
  aiResult: string
  /** Whether the AI is currently generating. */
  generating: boolean
  /** Trigger AI generation. */
  handleGenerate: () => void
  /** @deprecated Legacy plain Copy; formats live in the MDX Edit menu now. */
  handleCopy: () => void
}

/**
 * Desktop-only resizable three-panel layout.
 *
 * Hidden on screens smaller than `md`. Panel sizes are expressed as
 * percentages of the total group width.
 *
 * @param props - See {@link DesktopLayoutProps}.
 */
export function DesktopLayout(props: DesktopLayoutProps) {
  const {
    searchTerm, setSearchTerm, sortBy, setSortBy,
    filters, setFilters, searchResults, totalResults,
    selectedIndex, selectResult, isLoading, searchError,
    selectedResult, viewMode, setViewMode,
    isAiAnalysisSidebarCollapsed, onCollapseAi, onCloseAi,
  } = props

  const [articleUrl, setArticleUrl] = useState<string | null>(null)
  const [markdownUrl, setMarkdownUrl] = useState<string | null>(null)
  const [outline, setOutline] = useState<SharedCitesOutlineItem[]>([])
  const tools = getSharedCitesPageTools()

  useEffect(() => {
    setArticleUrl(null)
    setOutline([])
  }, [selectedResult?.id])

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
        outline,
      }),
    [selectedResult, searchResults, selectedIndex, markdownUrl, outline],
  )

  const cardPane = (
    <CardContentViewer
      layout="page"
      selectedResult={selectedResult}
      viewMode={viewMode}
      setViewMode={setViewMode}
      wordCount={selectedResult?.word_count || 0}
      articleUrl={articleUrl}
      onArticleUrlChange={setArticleUrl}
      onOutlineChange={setOutline}
    />
  )

  const panels = (
    <div className="flex-1 min-h-0 hidden md:block overflow-hidden">
      <ResizablePanelGroup orientation="horizontal" className="h-full">
        <ResizablePanel {...DESKTOP_PANEL_SIZES.results}>
          <ResearchSearchSidebar
            searchTerm={searchTerm}
            setSearchTerm={setSearchTerm}
            sortBy={sortBy}
            setSortBy={setSortBy}
            filters={filters}
            setFilters={setFilters}
            searchResults={searchResults}
            totalResults={totalResults}
            selectedIndex={selectedIndex}
            selectResult={selectResult}
            isLoading={isLoading}
            searchError={searchError}
          />
        </ResizablePanel>

        <ResizableHandle withHandle />

        <ResizablePanel
          minSize={DESKTOP_PANEL_SIZES.card.minSize}
          maxSize={DESKTOP_PANEL_SIZES.card.maxSize}
          defaultSize={
            isAiAnalysisSidebarCollapsed
              ? DESKTOP_PANEL_SIZES.card.collapsedDefaultSize
              : DESKTOP_PANEL_SIZES.card.defaultSize
          }
        >
          {tools ? <tools.Surface>{cardPane}</tools.Surface> : cardPane}
        </ResizablePanel>

        {!isAiAnalysisSidebarCollapsed && (
          <>
            <ResizableHandle withHandle />
            <ResizablePanel {...DESKTOP_PANEL_SIZES.ai}>
              <CardActionsSidebar
                toolsContext={toolsContext}
                onClose={onCloseAi}
                onCollapse={onCollapseAi}
              />
            </ResizablePanel>
          </>
        )}
      </ResizablePanelGroup>
    </div>
  )

  if (tools) {
    return <tools.Root context={toolsContext}>{panels}</tools.Root>
  }
  return panels
}
