/**
 * @file debate-rules.tsx
 * @description Layout blocks for the Formats & Rules guide: a responsive card
 * grid, format and rule cards, a per-format rules panel, and the NSDA
 * rulebook source card. Registered in `mdx-components.tsx` so the MDX page
 * can use them directly.
 */
import { ExternalLink, FileText } from "lucide-react"
import type { ReactNode } from "react"

import { cn } from "../../lib/utils"

/** The NSDA's official High School Unified Manual, as a live Google Doc. */
export const NSDA_RULES_DOC_URL =
  "https://docs.google.com/document/d/1hq7-DE6ls2ryVtOttxR4BNpRdP7xUbBr0M3SMYefek8/edit?tab=t.0"

/** The 2026–27 edition of the same manual as a PDF, posted on Tabroom. */
export const NSDA_RULES_PDF_URL =
  "https://s3.amazonaws.com/tabroom-files/tourns/40557/postings/71429/HighSchoolUnifiedManual202627.pdf"

/** Responsive grid of `FormatCard`s or `RuleCard`s. */
export function RuleGrid({
  children,
  className,
  cols = 3,
}: {
  children: ReactNode
  className?: string
  /** Max columns from `sm` up (`lg` uses the same count when 2). Default 3. */
  cols?: 2 | 3
}) {
  return (
    <div
      className={cn(
        "not-prose my-4 grid grid-cols-1 gap-4 sm:grid-cols-2",
        cols === 3 ? "lg:grid-cols-3" : "lg:grid-cols-2",
        className,
      )}
    >
      {children}
    </div>
  )
}

function CardShell({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-xl border border-border bg-card p-5 text-sm text-card-foreground shadow-sm [&_li]:my-1.5 [&_strong]:text-foreground [&_ul]:mt-2 [&_ul]:list-disc [&_ul]:pl-5">
      {children}
    </div>
  )
}

/** One debate format: who competes, a one-line summary, and its key sections. */
export function FormatCard({
  eyebrow,
  title,
  summary,
  children,
}: {
  eyebrow: string
  title: string
  summary: string
  children?: ReactNode
}) {
  return (
    <CardShell>
      <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-primary">{eyebrow}</p>
      <h3 className="mb-1.5 text-base font-semibold">{title}</h3>
      <p className="text-muted-foreground">{summary}</p>
      {children}
    </CardShell>
  )
}

/** A titled rule or checklist block. */
export function RuleCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <CardShell>
      <h3 className="mb-1.5 text-base font-semibold">{title}</h3>
      <div className="text-muted-foreground">{children}</div>
    </CardShell>
  )
}

/**
 * A format's rules panel: heading, audience badge, summary, then caller-supplied
 * cards (typically a `RuleGrid` of `RuleCard`s). Optional `id` for in-page
 * anchors such as World Schools and Parliamentary.
 */
export function FormatRules({
  title,
  badge,
  summary,
  id,
  children,
}: {
  title: string
  badge: string
  summary: string
  id?: string
  children: ReactNode
}) {
  return (
    <section
      id={id}
      className="not-prose my-6 scroll-mt-4 rounded-2xl border border-border bg-card p-5 sm:p-6"
    >
      <div className="mb-2 flex flex-wrap items-baseline gap-3">
        <h3 className="text-xl font-semibold text-foreground">{title}</h3>
        <span className="rounded-full border border-border px-2.5 py-0.5 text-xs text-muted-foreground">
          {badge}
        </span>
      </div>
      <p className="mb-4 text-sm text-muted-foreground">{summary}</p>
      {children}
    </section>
  )
}

/**
 * The official source behind the Formats & Rules guide: what the NSDA High
 * School Unified Manual covers, with links to the live Google Doc and the
 * 2026–27 PDF edition.
 */
export function NsdaRulebookCard() {
  const linkClass =
    "inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-sm font-medium text-foreground transition-colors hover:bg-accent"
  return (
    <article className="not-prose my-4 rounded-xl border border-border bg-card p-5 shadow-sm">
      <p className="mb-1.5 text-xs font-bold uppercase tracking-wider text-primary">Official source</p>
      <h3 className="text-base font-semibold text-foreground">NSDA High School Unified Manual</h3>
      <p className="mt-1.5 text-sm text-muted-foreground">
        The National Speech &amp; Debate Association publishes its rules for every event in a single High School
        Unified Manual, updated each season. It sets the official speech times and prep time for Policy,
        Lincoln-Douglas, Public Forum, World Schools and Congress, the evidence rules (what a citation must include,
        how to produce original sources when asked, and what counts as distortion or fabrication), the policies on
        electronic devices and internet use in rounds, and the procedures for protests, judging and disqualification
        at NSDA districts and Nationals. This guide summarizes those rules; when a detail matters, check the manual
        itself, and remember that a tournament&apos;s own invitation can still override it.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <a
          href={NSDA_RULES_DOC_URL}
          target="_blank"
          rel="noopener noreferrer"
          title="Open the NSDA rulebook as a Google Doc (opens in a new tab)"
          className={linkClass}
        >
          <ExternalLink className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          Google Doc
        </a>
        <a
          href={NSDA_RULES_PDF_URL}
          target="_blank"
          rel="noopener noreferrer"
          title="Open the 2026–27 NSDA High School Unified Manual PDF (opens in a new tab)"
          className={linkClass}
        >
          <FileText className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          2026–27 PDF
        </a>
      </div>
    </article>
  )
}
