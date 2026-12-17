/**
 * @fileoverview Shared page chrome for the standalone tool routes.
 *
 * Every training, practice, and research-collaboration page used to open
 * with a large header block (icon, guide eyebrow, title, description, and a
 * "What this tool does" disclosure) plus a controls row. `ToolPage` +
 * `ToolPageHeader` now keep only the controls:
 *
 * - a back link that names where it goes,
 * - a single icon-only "Docs" link into the Fumadocs site
 *   (`lib/docs-links.ts`) — the tool's feature page, falling back to its
 *   task guide's page when the tool has no feature doc of its own,
 * - a "Download" link to what the tool saved to the account, signed in, for
 *   tools one export file fully covers (`ToolDataDownloadLink`,
 *   `lib/tools/tool-data-export`),
 * - the same favorite-star toggle as the `/tools` grid, and
 * - an optional row of related-tool links (`RoundToolsCrossLinks`).
 *
 * Catalog copy (`title` / `description` / `icon` / `highlights`) is still
 * accepted so pages and the coverage test can resolve a label for Docs and
 * download tooling; it is no longer rendered as page filler.
 *
 * A cataloged tool's header also mounts `RecordToolVisit`, so opening the
 * page by any route counts as a visit in the command palette's "Recent"
 * group.
 *
 * Both components are server-renderable; the only client pieces are
 * `FavoriteToolButton`, `RecordToolVisit` and `ToolDataDownloadLink`, which mark themselves
 * `"use client"`.
 *
 * @module components/tools/ToolPageHeader
 */

import type { ReactNode } from "react"
import Link from "next/link"
import { ArrowLeft, BookOpen, type LucideIcon } from "lucide-react"
import { ALL_TOOLS } from "../../routes/tools/tool-groups"
import {
  featureDocsUrlForRoute,
  guideDocsUrl,
  type DocsGuide,
} from "../../lib/docs-links"
import { cn } from "../../ui/lib/utils"
import { FavoriteToolButton } from "./favorites/FavoriteToolButton"
import { RecordToolVisit } from "./favorites/RecordToolVisit"
import { ToolDataDownloadLink } from "./ToolDataDownloadLink"
import { toolDataExportHref } from "../../lib/tools/tool-data-export"

/** Props for {@link ToolPage}. */
export interface ToolPageProps {
  /** Page content — usually a {@link ToolPageHeader} followed by the tool's panel(s). */
  children: ReactNode
  /** Extra classes for the centered content column. */
  className?: string
}

/**
 * Full-height page shell with the app's standard padding and a centered,
 * width-capped content column.
 *
 * @param props - See {@link ToolPageProps}.
 */
export function ToolPage({ children, className }: ToolPageProps) {
  return (
    <div className="min-h-screen bg-background p-3 pb-24 sm:p-6 sm:pb-24">
      <div className={cn("mx-auto flex max-w-7xl flex-col gap-4", className)}>{children}</div>
    </div>
  )
}

/** Props for {@link ToolPageHeader}. */
export interface ToolPageHeaderProps {
  /** The page's own route (e.g. `"/practice/drills"`); used to look up catalog copy, the feature doc, and favorite state. */
  href: string
  /** Where the back link goes. */
  backHref: string
  /** Where the back link goes, in words (e.g. `"round workspace"`). */
  backLabel: string
  /**
   * Label used for Docs/download tooling; defaults to the `/tools` catalog
   * label for `href`. Not rendered as a page heading.
   */
  title?: string
  /** Unused visually; retained so callers can keep passing catalog copy. */
  description?: string
  /** Unused visually; retained so callers can keep passing catalog icons. */
  icon?: LucideIcon
  /** Unused visually; retained so callers can keep passing catalog highlights. */
  highlights?: string[]
  /** Which task guide this tool belongs to; its guide page is the "Docs" link when the tool has no feature doc. */
  guide?: DocsGuide
  /** Extra controls rendered next to the docs links (right side of the top row). */
  actions?: ReactNode
  /** Rendered under the controls row — typically a related-tools link row. */
  children?: ReactNode
}

/**
 * Standard header for a standalone tool page: controls only.
 *
 * @param props - See {@link ToolPageHeaderProps}.
 */
export function ToolPageHeader({
  href,
  backHref,
  backLabel,
  title,
  guide,
  actions,
  children,
}: ToolPageHeaderProps) {
  const tool = ALL_TOOLS.find((entry) => entry.href === href)
  const resolvedTitle = title ?? tool?.label ?? href
  const docsUrl = featureDocsUrlForRoute(href) ?? (guide ? guideDocsUrl(guide) : undefined)
  const exportHref = toolDataExportHref(href, resolvedTitle)

  return (
    <header className="flex flex-col gap-4">
      {tool ? <RecordToolVisit href={tool.href} /> : null}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href={backHref}
          className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-sm font-medium text-foreground transition-colors hover:bg-accent"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>
            Back <span className="hidden text-muted-foreground sm:inline">to {backLabel}</span>
          </span>
        </Link>

        <div className="flex flex-wrap items-center gap-1.5">
          {actions}
          {exportHref ? <ToolDataDownloadLink href={exportHref} label={resolvedTitle} /> : null}
          {docsUrl ? (
            <HeaderIconLink
              href={docsUrl}
              icon={BookOpen}
              label="Docs"
              title={`Read the ${resolvedTitle} documentation`}
            />
          ) : null}
          {tool ? (
            <FavoriteToolButton
              href={tool.href}
              label={tool.label}
              className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-border bg-background p-0"
            />
          ) : null}
        </div>
      </div>

      {children ? <div className="rounded-lg border border-border bg-muted/40 px-3 py-2">{children}</div> : null}
    </header>
  )
}

function HeaderIconLink({
  href,
  icon: Icon,
  label,
  title,
}: {
  href: string
  icon: LucideIcon
  label: string
  title: string
}) {
  const external = /^https?:\/\//.test(href)
  return (
    <a
      href={href}
      title={title}
      aria-label={label}
      target={external ? "_blank" : undefined}
      rel={external ? "noopener noreferrer" : undefined}
      className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-border bg-background p-0 text-foreground transition-colors hover:bg-accent"
    >
      <Icon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
    </a>
  )
}
