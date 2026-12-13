/**
 * @fileoverview Registration seam for the MDX docs page-tool menus and fumadocs
 * MDX card body on Shared Cites. `debate-research-evidence` cannot import
 * `@debate-ai/help-docs` (help-docs → webview/videos/editor → research-evidence),
 * so the app binds the real menus + viewer once at startup.
 * {@link DesktopLayout} / {@link CardContentViewer} then render those
 * components instead of a card-result UI or parallel Actions copy.
 */

import type { ComponentType, ReactNode } from "react"

/** Card fields the docs page tools need from a Shared Cites result. */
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

/** One Previous / Next neighbour, as {@link PageNavigationMenu} expects. */
export interface SharedCitesActionsNeighbour {
  name: string
  url: string
}

/** Breadcrumb crumb compatible with help-docs `PageBreadcrumb`. */
export interface SharedCitesActionsBreadcrumb {
  name: string
  url?: string
  siblings: Array<{ name: string; url: string; current: boolean }>
}

/** One heading of the compiled card MDX outline. */
export interface SharedCitesOutlineItem {
  title: ReactNode
  url: string
  depth: number
}

/** Context passed into the registered Shared Cites page-tools module. */
export interface SharedCitesActionsContext {
  card: SharedCitesActionsCard | null
  /** Stable key for Flow chart / Edit drafts (cite path or card id). */
  pageKey: string
  /** Object URL of the card's Markdown (revoked by the host when the card changes). */
  markdownUrl: string | null
  neighbours: {
    previous?: SharedCitesActionsNeighbour
    next?: SharedCitesActionsNeighbour
  }
  breadcrumbs: SharedCitesActionsBreadcrumb[]
  /** Fumadocs TOC from the MDX viewer (Navigation → On this page). */
  outline: SharedCitesOutlineItem[]
}

/** Embiggen CSS mode for the fumadocs MDX body. */
export type SharedCitesMdxContentMode = "show-all" | "highlighted" | "underlined"

/** What the host registers: Suggest-edits shell + docs toolbar + MDX viewer. */
export interface SharedCitesPageToolsModule {
  /** Wraps the card page + actions rail so Edit mode can replace the body. */
  Root: ComponentType<{ context: SharedCitesActionsContext; children: ReactNode }>
  /** Swaps the card article for reason-editor while Edit mode is on. */
  Surface: ComponentType<{ children: ReactNode }>
  /** Docs page header + horizontal page-tool toolbar (Navigation … Appearance). */
  Toolbar: ComponentType<{ context: SharedCitesActionsContext }>
  /** Fumadocs MDX article body for the selected card. */
  Viewer: ComponentType<{
    markdown: string
    contentMode?: SharedCitesMdxContentMode
    onOutlineChange?: (outline: SharedCitesOutlineItem[]) => void
    fallback?: ReactNode
  }>
}

let registered: SharedCitesPageToolsModule | null = null

/** Called once by the web app with the help-docs menu composition. */
export function registerSharedCitesPageTools(module: SharedCitesPageToolsModule): void {
  registered = module
}

/** Clears the registration (tests / hot reload). */
export function clearSharedCitesPageTools(): void {
  registered = null
}

/** The bound menus, or null when the host has not registered them yet. */
export function getSharedCitesPageTools(): SharedCitesPageToolsModule | null {
  return registered
}
