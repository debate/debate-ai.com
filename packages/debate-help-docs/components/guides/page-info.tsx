"use client"
/**
 * @file page-info.tsx
 * @description The "Info" button at the end of every docs page's toolbar. It
 * opens a small two-column panel of stats about the page: words, reading time,
 * sections, paragraphs, sentences, links, figures, citations, difficulty (100 minus the Flesch
 * Reading Ease score, out of 100, and its label), highlighted words and their
 * read time where shown, and, where known, when it was last updated, each with
 * an icon. Numeric rows include a short bar whose length is relative to the
 * site-wide average (full at the average): grey when small, green or orange
 * when large. Words and characters are shown in kilo units. The counts and
 * score are worked out on the server (`lib/fumadocs/page-stats.ts`,
 * `lib/fumadocs/readability.ts`) from the page's processed Markdown, so the
 * button costs no work in the browser.
 */
import { useEffect, useRef, useState } from "react"
import {
  DocsToolsSidebarPanel,
  useExclusiveDocsToolsPanel,
} from "../fumadocs/layout/docs-tools-sidebar"
import {
  AlignLeft,
  BookOpen,
  CaseSensitive,
  Clock,
  Code,
  Heading,
  History,
  Highlighter,
  Image,
  Info,
  Layers,
  Link,
  Pilcrow,
  Quote,
  Table,
  Timer,
  Type,
  type LucideIcon,
} from "lucide-react"
import { cn } from "../../lib/utils"
import {
  DOC_METRIC_AVERAGES,
  metricBarRatio,
  metricBarTone,
  type PageMetricAverages,
} from "../../lib/fumadocs/page-metric-averages"
import { WORDS_PER_MINUTE, type PageStats } from "../../lib/fumadocs/page-stats"
import { difficultyBand } from "../../lib/fumadocs/readability"
import { buttonVariants } from "../ui/button"
import { matchReadingHotkey, readingHotkeyLabel } from "./reading-tool-hotkeys"

export interface PageInfoButtonProps {
  stats: PageStats
  /** When the page was last edited, if known. */
  lastUpdated?: Date | string
  /** Show the highlighted-word count (only the Synergy Slayer papers render highlights). */
  showHighlights?: boolean
  /** Overrides the site-wide averages used as each bar's full length. */
  averages?: PageMetricAverages
}

const number = new Intl.NumberFormat("en-US")

const DASH = "\u2014"

/** Words / characters as kilo units, e.g. `2.5k`. */
export function formatKilo(count: number): string {
  return `${(count / 1000).toFixed(1)}k`
}

/** Format a reading-time estimate from a word count (same rate as full-page reading time). */
export function formatReadingMinutes(words: number): string {
  if (words < 1) return "under a minute"
  const minutes = Math.max(1, Math.round(words / WORDS_PER_MINUTE))
  return `${minutes} min`
}

export type PageInfoRow = {
  label: string
  value: string
  /** When set, the panel draws a bar relative to this amount vs {@link average}. */
  amount?: number
  average?: number
}

/** The rows the panel shows, skipping counts that are zero (except words and reading time). */
export function pageInfoRows({
  stats,
  lastUpdated,
  showHighlights,
  averages = DOC_METRIC_AVERAGES,
}: PageInfoButtonProps): PageInfoRow[] {
  const rows: PageInfoRow[] = [
    { label: "Words", value: formatKilo(stats.words), amount: stats.words, average: averages.words },
    {
      label: "Reading time",
      value: stats.readingMinutes < 1 ? "under a minute" : `${stats.readingMinutes} min`,
      amount: stats.readingMinutes,
      average: averages.readingMinutes,
    },
    {
      label: "Characters",
      value: formatKilo(stats.characters),
      amount: stats.characters,
      average: averages.characters,
    },
    {
      label: "Difficulty",
      value:
        stats.readability.difficulty == null
          ? DASH
          : `${stats.readability.difficulty}% ${difficultyBand(stats.readability.difficulty)}`,
      amount: stats.readability.difficulty ?? undefined,
      average: averages.difficulty,
    },
  ]
  const optional: [string, number, number][] = [
    ["Sections", stats.sections, averages.sections],
    ["Headings", stats.headings, averages.headings],
    ["Paragraphs", stats.paragraphs, averages.paragraphs],
    ["Sentences", stats.sentences, averages.sentences],
    ["Links", stats.links, averages.links],
    ["Figures", stats.images, averages.images],
    ["Tables", stats.tables, averages.tables],
    ["Code blocks", stats.codeBlocks, averages.codeBlocks],
    ["Citations", stats.citations, averages.citations],
  ]
  if (showHighlights) optional.push(["Words highlighted", stats.highlightedWords, averages.highlightedWords])
  for (const [label, value, average] of optional) {
    if (value > 0) rows.push({ label, value: number.format(value), amount: value, average })
  }
  if (showHighlights && stats.highlightedWords > 0) {
    const minutes = Math.max(1, Math.round(stats.highlightedWords / WORDS_PER_MINUTE))
    rows.push({
      label: "Highlighted read time",
      value: formatReadingMinutes(stats.highlightedWords),
      amount: minutes,
      average: averages.readingMinutes,
    })
  }
  if (lastUpdated) {
    const date = new Date(lastUpdated)
    if (!Number.isNaN(date.getTime())) {
      rows.push({
        label: "Last updated",
        value: date.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" }),
      })
    }
  }
  return rows
}

const ROW_ICONS: Record<string, LucideIcon> = {
  Words: Type,
  "Reading time": Clock,
  Characters: CaseSensitive,
  Difficulty: BookOpen,
  Sections: Layers,
  Headings: Heading,
  Paragraphs: Pilcrow,
  Sentences: AlignLeft,
  Links: Link,
  Figures: Image,
  Tables: Table,
  "Code blocks": Code,
  Citations: Quote,
  "Words highlighted": Highlighter,
  "Highlighted read time": Timer,
  "Last updated": History,
}

const BAR_TONE_CLASS = {
  small: "bg-fd-muted-foreground/35",
  "large-green": "bg-emerald-500",
  "large-orange": "bg-orange-500",
} as const

/** Comparison bar: full at the site average; grey when short, green/orange when long. */
export function MetricAverageBar({ amount, average }: { amount: number; average: number }) {
  const ratio = metricBarRatio(amount, average)
  const tone = metricBarTone(ratio)
  return (
    <div
      aria-hidden="true"
      data-metric-bar=""
      data-tone={tone}
      className="mt-1 h-1 w-full overflow-hidden rounded-full bg-fd-muted"
    >
      <div className={cn("h-full rounded-full", BAR_TONE_CLASS[tone])} style={{ width: `${ratio * 100}%` }} />
    </div>
  )
}

/** The stats panel's contents (the popover body of {@link PageInfoButton}). */
export function PageInfoPanel(props: PageInfoButtonProps) {
  const rows = pageInfoRows(props)
  return (
    <>
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-fd-muted-foreground">Doc Metrics</p>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
        {rows.map((row) => {
          const Icon = ROW_ICONS[row.label]
          return (
            <div key={row.label} className="min-w-0">
              <dt className="flex min-w-0 items-center gap-1.5 truncate text-xs text-fd-muted-foreground">
                {Icon && <Icon aria-hidden="true" className="size-3.5 shrink-0" />}
                {row.label}
              </dt>
              <dd className="mt-0.5 pl-5 font-medium tabular-nums">
                {row.value}
                {row.amount != null && row.average != null ? (
                  <MetricAverageBar amount={row.amount} average={row.average} />
                ) : null}
              </dd>
            </div>
          )
        })}
      </dl>
    </>
  )
}

/** The toolbar's Info button and its stats panel. */
export function PageInfoButton(props: PageInfoButtonProps) {
  const [open, setOpen] = useState(false)
  useExclusiveDocsToolsPanel("info", open, setOpen)
  const wrapperRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node
      if (wrapperRef.current?.contains(target)) return
      if ((target as Element).closest?.("[data-docs-tools-sidebar-panel='Doc Metrics']")) return
      setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false)
    }
    document.addEventListener("mousedown", onDown)
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("mousedown", onDown)
      document.removeEventListener("keydown", onKey)
    }
  }, [open])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (matchReadingHotkey(event) !== "info") return
      event.preventDefault()
      setOpen((value) => !value)
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [])

  return (
    <div ref={wrapperRef} className="relative">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        title={`Stats for this page: words, reading time, sections, links and more (${readingHotkeyLabel("info")})`}
        className={cn(buttonVariants({ size: "sm", className: "gap-2 [&_svg]:size-3.5 [&_svg]:text-fd-muted-foreground" }))}
        onClick={() => setOpen((value) => !value)}
      >
        <Info aria-hidden="true" />
        <span>Info</span>
      </button>
      <DocsToolsSidebarPanel open={open} label="Doc Metrics" className="p-3">
        <PageInfoPanel {...props} />
      </DocsToolsSidebarPanel>
    </div>
  )
}
