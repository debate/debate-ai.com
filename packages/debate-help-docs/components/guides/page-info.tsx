"use client"
/**
 * @file page-info.tsx
 * @description The "Info" button at the end of every docs page's toolbar. It
 * opens a small two-column panel of stats about the page: words, reading time,
 * sections, paragraphs, sentences, links, figures, citations, difficulty (100 minus the Flesch
 * Reading Ease score, out of 100, and its label), highlighted words and their
 * read time where shown, and, where known, when it was last updated, each with
 * an icon. The counts and score are worked out on the server
 * (`lib/fumadocs/page-stats.ts`, `lib/fumadocs/readability.ts`) from the page's
 * processed Markdown, so the button costs no work in the browser.
 */
import { useEffect, useRef, useState } from "react"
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
}

const number = new Intl.NumberFormat("en-US")

const DASH = "\u2014"

/** Format a reading-time estimate from a word count (same rate as full-page reading time). */
export function formatReadingMinutes(words: number): string {
  if (words < 1) return "under a minute"
  const minutes = Math.max(1, Math.round(words / WORDS_PER_MINUTE))
  return `${minutes} min`
}

/** The rows the panel shows, skipping counts that are zero (except words and reading time). */
export function pageInfoRows({ stats, lastUpdated, showHighlights }: PageInfoButtonProps): [string, string][] {
  const rows: [string, string][] = [
    ["Words", number.format(stats.words)],
    ["Reading time", stats.readingMinutes < 1 ? "under a minute" : `${stats.readingMinutes} min`],
    ["Characters", number.format(stats.characters)],
    ["Difficulty", stats.readability.difficulty == null ? DASH : `${stats.readability.difficulty}% ${difficultyBand(stats.readability.difficulty)}`],
  ]
  const optional: [string, number][] = [
    ["Sections", stats.sections],
    ["Headings", stats.headings],
    ["Paragraphs", stats.paragraphs],
    ["Sentences", stats.sentences],
    ["Links", stats.links],
    ["Figures", stats.images],
    ["Tables", stats.tables],
    ["Code blocks", stats.codeBlocks],
    ["Citations", stats.citations],
  ]
  if (showHighlights) optional.push(["Words highlighted", stats.highlightedWords])
  for (const [label, value] of optional) if (value > 0) rows.push([label, number.format(value)])
  if (showHighlights && stats.highlightedWords > 0) {
    rows.push(["Highlighted read time", formatReadingMinutes(stats.highlightedWords)])
  }
  if (lastUpdated) {
    const date = new Date(lastUpdated)
    if (!Number.isNaN(date.getTime())) {
      rows.push(["Last updated", date.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" })])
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

/** The stats panel's contents (the popover body of {@link PageInfoButton}). */
export function PageInfoPanel(props: PageInfoButtonProps) {
  const rows = pageInfoRows(props)
  return (
    <>
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-fd-muted-foreground">Doc Metrics</p>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
        {rows.map(([label, value]) => {
          const Icon = ROW_ICONS[label]
          return (
            <div key={label} className="min-w-0">
              <dt className="flex min-w-0 items-center gap-1.5 truncate text-xs text-fd-muted-foreground">
                {Icon && <Icon aria-hidden="true" className="size-3.5 shrink-0" />}
                {label}
              </dt>
              <dd className="mt-0.5 pl-5 font-medium tabular-nums">{value}</dd>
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
  const wrapperRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (event: MouseEvent) => {
      if (!wrapperRef.current?.contains(event.target as Node)) setOpen(false)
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
      {open && (
        <div
          role="dialog"
          aria-label="Doc Metrics"
          className="absolute right-0 top-full z-50 mt-1 w-80 rounded-lg border bg-fd-popover p-3 text-sm text-fd-popover-foreground shadow-lg"
        >
          <PageInfoPanel {...props} />
        </div>
      )}
    </div>
  )
}
