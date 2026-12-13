"use client"
/**
 * @file shared-cites-page-tools.tsx
 * @description The exact MDX docs page-tool menus (Navigation, Ask AI, Marks
 * [with Edit + Flow chart nested], Voice, References, Info, Appearance)
 * composed for Shared Cites, plus the fumadocs MDX card body viewer. Registered
 * into `@debate-ai/research-evidence` by the web app so the card Actions rail
 * and center pane reuse these components rather than a parallel copy.
 *
 * Types mirror `SharedCitesPageToolsModule` in research-evidence (structural)
 * so this package does not depend on research-evidence (cycle / heavy graph).
 */
import { useMemo, type ComponentType, type ReactNode } from "react"
import { PageFlowChartButton } from "@debate-ai/videos/page-flow-chart"
import { DOCS_AI_PROVIDERS } from "../../lib/fumadocs/ask-ai-providers"
import { pageStats } from "../../lib/fumadocs/page-stats"
import { DocsToolsSidebarHost } from "../fumadocs/layout/docs-tools-sidebar"
import { ThemesToolbarButton, ToolbarItem } from "../fumadocs/layout/header-toolbar"
import { PageNavigationMenu } from "../fumadocs/layout/page-navigation-menu"
import { MarksMenu } from "./highlight-toggle"
import { PageAskAI } from "./page-ask-ai"
import { PageInfoButton } from "./page-info"
import { ReferencesPanelButton } from "./references-panel"
import {
  SuggestEditsControl,
  SuggestEditsRoot,
  SuggestEditsSurface,
} from "./suggest-edits"
import { VoiceReadButton } from "./voice-read-button"
import {
  SharedCitesMdxViewer,
  type SharedCitesMdxContentMode,
  type SharedCitesOutlineItem,
} from "./shared-cites-mdx-viewer"

/** Card fields Shared Cites passes into the docs menus. */
export interface SharedCitesActionsCard {
  id: number
  tag: string
  cite: string
  cite_short: string
  html: string
  summary: string
  word_count: number
  textLength: number
  highlightLength: number
  category: string
  researchField: string
  argBlock: string
  year: string
  sourceUrl?: string
}

/** Context the Actions rail builds for these menus. */
export interface SharedCitesActionsContext {
  card: SharedCitesActionsCard | null
  pageKey: string
  markdownUrl: string | null
  neighbours: {
    previous?: { name: string; url: string }
    next?: { name: string; url: string }
  }
  breadcrumbs: Array<{
    name: string
    url?: string
    siblings: Array<{ name: string; url: string; current: boolean }>
  }>
  /** Fumadocs TOC for Navigation → On this page (from the MDX viewer). */
  outline: SharedCitesOutlineItem[]
}

/** Root + Surface + Toolbar + Viewer registered into research-evidence. */
export interface SharedCitesPageToolsModule {
  Root: ComponentType<{ context: SharedCitesActionsContext; children: ReactNode }>
  Surface: ComponentType<{ children: ReactNode }>
  Toolbar: ComponentType<{ context: SharedCitesActionsContext }>
  /** Fumadocs MDX article body for the selected card. */
  Viewer: ComponentType<{
    markdown: string
    contentMode?: SharedCitesMdxContentMode
    onOutlineChange?: (outline: SharedCitesOutlineItem[]) => void
    fallback?: ReactNode
  }>
}

function SharedCitesActionsRoot({
  context,
  children,
}: {
  context: SharedCitesActionsContext
  children: ReactNode
}) {
  const title = context.card?.tag?.trim() || "Shared cite"
  const markdownUrl = context.markdownUrl || "about:blank"
  return (
    <SuggestEditsRoot page={context.pageKey} title={title} markdownUrl={markdownUrl}>
      {children}
    </SuggestEditsRoot>
  )
}

function SharedCitesActionsSurface({ children }: { children: ReactNode }) {
  return <SuggestEditsSurface>{children}</SuggestEditsSurface>
}

function SharedCitesActionsToolbar({ context }: { context: SharedCitesActionsContext }) {
  const title = context.card?.tag?.trim() || "Shared cite"
  const markdownUrl = context.markdownUrl
  const card = context.card
  const stats = useMemo(
    () => (card && markdownUrl ? pageStatsFromCard(card) : emptyStats()),
    [card, markdownUrl],
  )

  if (!context.card || !markdownUrl) {
    return (
      <div
        className="docs-header-toolbar flex flex-col gap-1.5"
        data-testid="card-action-tools"
        role="toolbar"
        aria-label="Page tools"
      >
        <p className="px-1 text-xs text-muted-foreground">Select a card to use page tools.</p>
      </div>
    )
  }

  return (
    <div
      className="docs-page-tools-stack flex flex-col gap-1.5"
      data-testid="card-action-tools"
    >
      <div className="docs-header-toolbar flex flex-col gap-1.5" role="toolbar" aria-label="Page tools">
        <PageNavigationMenu
          breadcrumbs={context.breadcrumbs}
          outline={context.outline}
          neighbours={context.neighbours}
        />
        <PageAskAI
          key={context.pageKey}
          markdownUrl={markdownUrl}
          title={title}
          providers={DOCS_AI_PROVIDERS}
          questions
          exports
        />
        <ToolbarItem label="Marks">
          <MarksMenu
            pageTools={
              <>
                <SuggestEditsControl
                  role="menuitem"
                  className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left hover:bg-fd-accent hover:text-fd-accent-foreground disabled:opacity-50"
                />
                <PageFlowChartButton
                  pageKey={context.pageKey}
                  title={title}
                  markdownUrl={markdownUrl}
                  className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left hover:bg-fd-accent hover:text-fd-accent-foreground disabled:opacity-50"
                />
              </>
            }
          />
        </ToolbarItem>
        <ToolbarItem label="Voice">
          <VoiceReadButton />
        </ToolbarItem>
        <ToolbarItem label="References">
          <ReferencesPanelButton />
        </ToolbarItem>
        <ToolbarItem label="Info">
          <PageInfoButton stats={stats} showHighlights />
        </ToolbarItem>
        <ThemesToolbarButton />
      </div>
      <DocsToolsSidebarHost />
    </div>
  )
}

function emptyStats() {
  return pageStats("")
}

/** Doc Metrics for the selected card, rebuilt from card fields (no blob re-fetch). */
function pageStatsFromCard(card: SharedCitesActionsCard) {
  const tag = card.tag.trim()
  const cite = (card.cite || card.cite_short).trim()
  const body = card.html
    ? card.html
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<\/(p|div|h[1-6]|li)>/gi, "\n\n")
        .replace(/<mark\b[^>]*>([\s\S]*?)<\/mark>/gi, "==$1==")
        .replace(/<[^>]+>/g, "")
        .replace(/\n{3,}/g, "\n\n")
        .trim()
    : card.summary
  const markdown = [`# ${tag}`, cite, "", body].filter((line) => line !== undefined).join("\n")
  return pageStats(markdown)
}

/** Module registered into research-evidence for Shared Cites Actions + MDX body. */
export const sharedCitesPageTools: SharedCitesPageToolsModule = {
  Root: SharedCitesActionsRoot,
  Surface: SharedCitesActionsSurface,
  Toolbar: SharedCitesActionsToolbar,
  Viewer: SharedCitesMdxViewer,
}
