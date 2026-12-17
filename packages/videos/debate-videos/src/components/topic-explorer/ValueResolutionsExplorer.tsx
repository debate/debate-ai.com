"use client"

/**
 * @fileoverview The combined resolutions list on the Topics page (`/topics`):
 * 700 philosophical value resolutions, critique belief resolutions, public
 * policy resolutions, and topic-area (policy, PF, LD and NDT) resolutions —
 * all filtered and grouped under research domains only.
 *
 * Listings show id/title, resolved text and a Debate this topic link — not
 * Pro/Con or Affirmative/Negative body text.
 *
 * @module components/topic-explorer/ValueResolutionsExplorer
 */

import { useMemo, useState, type ReactNode } from "react"
import Link from "next/link"
import { LayoutGrid, List, Search, Users } from "lucide-react"

import { cn } from "../../ui/lib/utils"
import { topicSignupHref } from "@debate-ai/rankings/src/topics/topic-signup-link"
import {
  CRITIQUE_RESOLUTIONS,
  searchCritiqueResolutions,
  type CritiqueResolution,
} from "../../lib/critique-resolutions/critique-resolutions"
import {
  POLICY_RESOLUTIONS,
  searchPolicyResolutions,
  type PolicyResolution,
} from "../../lib/policy-resolutions/policy-resolutions"
import {
  TOPIC_FORMAT_LABELS,
  TOPIC_RESOLUTIONS,
  groupTopicResolutions,
  searchTopicResolutions,
  type TopicArea,
  type TopicResolution,
} from "../../lib/topic-areas/topic-areas"
import {
  countResolutionsByResearchDomain,
  researchDomainForCritique,
  researchDomainForPolicy,
  researchDomainForValue,
  researchDomainsWithResolutions,
} from "../../lib/topic-areas/research-domain-map"
import {
  VALUE_RESOLUTIONS,
  searchValueResolutions,
  type ValueResolution,
} from "../../lib/value-resolutions/value-resolutions"

/** How many research-domain sections render before "Show more". */
export const PAGE_SIZE = 4

type View = "cards" | "list"

/** The Practice Debates sign-up link for one philosophical resolution. */
export function valueResolutionSignupHref(resolution: ValueResolution): string {
  return topicSignupHref({
    text: resolution.resolution,
    format: "Value",
    source: `Value resolution ${resolution.id}`,
  })
}

export function critiqueResolutionSignupHref(resolution: CritiqueResolution): string {
  return topicSignupHref({
    text: resolution.resolution,
    format: "Value",
    source: `Critique resolution ${resolution.id}`,
  })
}

export function policyResolutionSignupHref(resolution: PolicyResolution): string {
  return topicSignupHref({
    text: resolution.resolution,
    format: "Policy",
    source: `Policy resolution ${resolution.id}`,
  })
}

export function ValueResolutionsExplorer() {
  const [query, setQuery] = useState("")
  const [area, setArea] = useState("all")
  const [view, setView] = useState<View>("cards")
  const [limit, setLimit] = useState(PAGE_SIZE)

  const domainCounts = useMemo(() => countResolutionsByResearchDomain(), [])
  const domains = useMemo(() => researchDomainsWithResolutions(), [])

  const results = useMemo(() => {
    const hits = searchValueResolutions(query)
    return area === "all" ? hits : hits.filter((r) => researchDomainForValue(r) === area)
  }, [query, area])
  const critiqueResults = useMemo(() => {
    const hits = searchCritiqueResolutions(query)
    return area === "all" ? hits : hits.filter((r) => researchDomainForCritique(r) === area)
  }, [query, area])
  const policyResults = useMemo(() => {
    const hits = searchPolicyResolutions(query)
    return area === "all" ? hits : hits.filter((r) => researchDomainForPolicy(r) === area)
  }, [query, area])
  const topicResults = useMemo(() => searchTopicResolutions(query, area), [query, area])

  const ordered = useMemo(() => {
    const byDomain = new Map<string, {
      area: TopicArea
      values: ValueResolution[]
      critiques: CritiqueResolution[]
      policies: PolicyResolution[]
      topics: TopicResolution[]
    }>()
    for (const domain of domains) {
      byDomain.set(domain.name, { area: domain, values: [], critiques: [], policies: [], topics: [] })
    }
    for (const r of results) {
      const name = researchDomainForValue(r)
      byDomain.get(name)?.values.push(r)
    }
    for (const r of critiqueResults) {
      const name = researchDomainForCritique(r)
      byDomain.get(name)?.critiques.push(r)
    }
    for (const r of policyResults) {
      const name = researchDomainForPolicy(r)
      byDomain.get(name)?.policies.push(r)
    }
    for (const g of groupTopicResolutions(topicResults)) {
      const bucket = byDomain.get(g.area.name)
      if (bucket) bucket.topics = g.resolutions
    }
    return [...byDomain.values()].filter(
      (g) => g.values.length + g.critiques.length + g.policies.length + g.topics.length > 0,
    )
  }, [domains, results, critiqueResults, policyResults, topicResults])

  const shownByDomain = ordered.slice(0, limit)
  const matched = results.length + critiqueResults.length + policyResults.length + topicResults.length
  const total =
    VALUE_RESOLUTIONS.length +
    CRITIQUE_RESOLUTIONS.length +
    POLICY_RESOLUTIONS.length +
    TOPIC_RESOLUTIONS.length
  const remainingDomains = ordered.length - shownByDomain.length
  const remaining = ordered
    .slice(limit)
    .reduce((n, g) => n + g.values.length + g.critiques.length + g.policies.length + g.topics.length, 0)

  const resetPaging = () => setLimit(PAGE_SIZE)

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <label className="relative flex-1">
          <span className="sr-only">Search resolutions</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              resetPaging()
            }}
            placeholder="Search resolutions, ids and arguments…"
            className="h-10 w-full rounded-md border border-border bg-background pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </label>
        <div className="inline-flex rounded-md border border-border p-0.5" role="group" aria-label="Layout">
          <ViewButton active={view === "cards"} onClick={() => setView("cards")} label="Cards">
            <LayoutGrid className="h-4 w-4" />
          </ViewButton>
          <ViewButton active={view === "list"} onClick={() => setView("list")} label="List">
            <List className="h-4 w-4" />
          </ViewButton>
        </div>
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="All resolutions">
        <ThemeChip
          label="All"
          count={total}
          active={area === "all"}
          onClick={() => {
            setArea("all")
            resetPaging()
          }}
        />
      </div>

      <div className="flex flex-col gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Research domains</h3>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Research domain">
          {domains.map((a) => (
            <ThemeChip
              key={a.name}
              label={`${a.emoji} ${a.name}`}
              count={domainCounts[a.name] ?? 0}
              active={area === a.name}
              onClick={() => {
                setArea(a.name)
                resetPaging()
              }}
            />
          ))}
        </div>
      </div>

      <p className="text-sm text-muted-foreground" aria-live="polite">
        {area !== "all" ? <span className="font-medium text-foreground">{area} · </span> : null}
        {matched === total
          ? `${total} resolutions across ${domains.length} research domains`
          : `${matched} of ${total} resolutions match`}
      </p>

      {matched === 0 ? (
        <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          No resolutions match. Try fewer words or another domain.
        </p>
      ) : view === "cards" ? (
        <div className="flex flex-col gap-6">
          {shownByDomain.map((g) => (
            <section key={g.area.name} className="flex flex-col gap-3">
              <TopicAreaHeading
                name={g.area.name}
                emoji={g.area.emoji}
                count={domainCounts[g.area.name] ?? 0}
              />
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {g.values.map((r) => (
                  <ResolutionCard key={r.id} resolution={r} />
                ))}
                {g.critiques.map((r) => (
                  <CritiqueCard key={r.id} resolution={r} />
                ))}
                {g.policies.map((r) => (
                  <PolicyCard key={r.id} resolution={r} />
                ))}
                {g.topics.map((r) => (
                  <TopicResolutionCard key={topicResolutionKey(r)} resolution={r} />
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          {shownByDomain.map((g) => (
            <section key={g.area.name} className="flex flex-col gap-3">
              <TopicAreaHeading
                name={g.area.name}
                emoji={g.area.emoji}
                count={domainCounts[g.area.name] ?? 0}
              />
              <ul className="divide-y divide-border rounded-xl border border-border">
                {g.values.map((r) => (
                  <ResolutionRow key={r.id} resolution={r} />
                ))}
                {g.critiques.map((r) => (
                  <CritiqueRow key={r.id} resolution={r} />
                ))}
                {g.policies.map((r) => (
                  <PolicyRow key={r.id} resolution={r} />
                ))}
                {g.topics.map((r) => (
                  <TopicResolutionRow key={topicResolutionKey(r)} resolution={r} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      {remainingDomains > 0 ? (
        <button
          type="button"
          onClick={() => setLimit((l) => l + PAGE_SIZE)}
          className="self-center rounded-md border border-border bg-background px-4 py-2 text-sm font-medium text-foreground hover:bg-accent"
        >
          Show more ({remaining} left across {remainingDomains} domains)
        </button>
      ) : null}

      <p className="text-xs text-muted-foreground">
        Topic assignments are heuristic research categories, not official NSDA or NDT classifications. Philosophical,
        critique and public-policy resolutions are filed under the same research domains as historical topics.
      </p>
    </div>
  )
}

function ResolutionCard({ resolution }: { resolution: ValueResolution }) {
  return (
    <article className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4">
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="rounded-full bg-muted px-2 py-0.5 font-semibold tabular-nums">{resolution.id}</span>
        <span className="truncate">{resolution.title}</span>
      </div>
      <Link
        href={valueResolutionSignupHref(resolution)}
        title="Sign up to debate this resolution"
        className="text-sm font-semibold leading-snug text-foreground hover:underline"
      >
        Resolved: {resolution.resolution}
      </Link>
      <SignupLink href={valueResolutionSignupHref(resolution)} />
    </article>
  )
}

function ResolutionRow({ resolution }: { resolution: ValueResolution }) {
  return (
    <li className="flex flex-col gap-1 p-3 sm:flex-row sm:gap-4">
      <div className="flex shrink-0 items-start gap-2 text-xs text-muted-foreground sm:w-40">
        <span className="w-16 font-semibold tabular-nums">{resolution.id}</span>
        <span className="font-medium">{resolution.title}</span>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <Link
          href={valueResolutionSignupHref(resolution)}
          title="Sign up to debate this resolution"
          className="text-sm font-medium text-foreground hover:underline"
        >
          Resolved: {resolution.resolution}
        </Link>
        <SignupLink href={valueResolutionSignupHref(resolution)} />
      </div>
    </li>
  )
}

function CritiqueCard({ resolution }: { resolution: CritiqueResolution }) {
  return (
    <article className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4">
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="rounded-full bg-muted px-2 py-0.5 font-semibold tabular-nums">{resolution.id}</span>
        <span className="truncate">{resolution.title}</span>
      </div>
      <Link
        href={critiqueResolutionSignupHref(resolution)}
        title="Sign up to debate this resolution"
        className="text-sm font-semibold leading-snug text-foreground hover:underline"
      >
        Resolved: {resolution.resolution}
      </Link>
      <SignupLink href={critiqueResolutionSignupHref(resolution)} />
    </article>
  )
}

function CritiqueRow({ resolution }: { resolution: CritiqueResolution }) {
  return (
    <li className="flex flex-col gap-1 p-3 sm:flex-row sm:gap-4">
      <div className="flex shrink-0 items-start gap-2 text-xs text-muted-foreground sm:w-40">
        <span className="w-16 font-semibold tabular-nums">{resolution.id}</span>
        <span className="font-medium">{resolution.title}</span>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <Link
          href={critiqueResolutionSignupHref(resolution)}
          title="Sign up to debate this resolution"
          className="text-sm font-medium text-foreground hover:underline"
        >
          Resolved: {resolution.resolution}
        </Link>
        <SignupLink href={critiqueResolutionSignupHref(resolution)} />
      </div>
    </li>
  )
}

function PolicyCard({ resolution }: { resolution: PolicyResolution }) {
  return (
    <article className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4">
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="rounded-full bg-muted px-2 py-0.5 font-semibold tabular-nums">{resolution.id}</span>
        <span className="truncate">{resolution.title}</span>
      </div>
      <Link
        href={policyResolutionSignupHref(resolution)}
        title="Sign up to debate this resolution"
        className="text-sm font-semibold leading-snug text-foreground hover:underline"
      >
        Resolved: {resolution.resolution}
      </Link>
      <SignupLink href={policyResolutionSignupHref(resolution)} />
    </article>
  )
}

function PolicyRow({ resolution }: { resolution: PolicyResolution }) {
  return (
    <li className="flex flex-col gap-1 p-3 sm:flex-row sm:gap-4">
      <div className="flex shrink-0 items-start gap-2 text-xs text-muted-foreground sm:w-40">
        <span className="w-16 font-semibold tabular-nums">{resolution.id}</span>
        <span className="font-medium">{resolution.title}</span>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <Link
          href={policyResolutionSignupHref(resolution)}
          title="Sign up to debate this resolution"
          className="text-sm font-medium text-foreground hover:underline"
        >
          Resolved: {resolution.resolution}
        </Link>
        <SignupLink href={policyResolutionSignupHref(resolution)} />
      </div>
    </li>
  )
}

function topicResolutionKey(r: TopicResolution): string {
  return `${r.year}-${r.format}-${r.topic}`
}

function topicResolutionSignupHref(r: TopicResolution): string {
  return topicSignupHref({
    text: r.topic,
    format: TOPIC_FORMAT_LABELS[r.format],
    source: `${r.year} ${TOPIC_FORMAT_LABELS[r.format]}`,
  })
}

function TopicAreaHeading({ name, emoji, count }: { name: string; emoji: string; count: number }) {
  return (
    <h3 className="text-base font-semibold text-foreground">
      <span aria-hidden="true" className="mr-1.5">
        {emoji}
      </span>
      {name}{" "}
      <span className="text-sm font-normal text-muted-foreground">(research domain · {count})</span>
    </h3>
  )
}

function TopicResolutionCard({ resolution }: { resolution: TopicResolution }) {
  return (
    <article className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <span className="rounded-full bg-muted px-2 py-0.5 font-semibold tabular-nums">{resolution.year}</span>
        <span className="rounded-full border border-border px-2 py-0.5 font-semibold text-foreground/80">
          {TOPIC_FORMAT_LABELS[resolution.format]}
        </span>
      </div>
      <Link
        href={topicResolutionSignupHref(resolution)}
        title="Sign up to debate this resolution, find partners or a research squad"
        className="text-sm font-semibold leading-snug text-foreground hover:underline"
      >
        {resolution.topic}
      </Link>
      <SignupLink href={topicResolutionSignupHref(resolution)} />
    </article>
  )
}

function TopicResolutionRow({ resolution }: { resolution: TopicResolution }) {
  return (
    <li className="flex flex-col gap-1 p-3 sm:flex-row sm:gap-4">
      <div className="flex shrink-0 items-start gap-2 text-xs text-muted-foreground sm:w-40">
        <span className="w-16 font-semibold tabular-nums">{resolution.year}</span>
        <span className="font-medium">{TOPIC_FORMAT_LABELS[resolution.format]}</span>
      </div>
      <Link
        href={topicResolutionSignupHref(resolution)}
        title="Sign up to debate this resolution, find partners or a research squad"
        className="min-w-0 flex-1 text-sm font-medium text-foreground hover:underline"
      >
        {resolution.topic}
      </Link>
    </li>
  )
}

function SignupLink({ href }: { href: string }) {
  return (
    <Link
      href={href}
      className="mt-auto inline-flex items-center gap-1 self-start text-xs font-medium text-primary hover:underline"
    >
      <Users className="h-3 w-3" /> Debate this topic
    </Link>
  )
}

function ThemeChip({
  label,
  title,
  count,
  active,
  onClick,
}: {
  label: string
  title?: string
  count: number
  active: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      title={title}
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
        active
          ? "border-primary bg-primary text-primary-foreground"
          : "border-border bg-background text-foreground hover:bg-accent",
      )}
    >
      {label} <span className={active ? "opacity-80" : "text-muted-foreground"}>{count}</span>
    </button>
  )
}

function ViewButton({
  active,
  onClick,
  label,
  children,
}: {
  active: boolean
  onClick: () => void
  label: string
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "inline-flex h-8 items-center gap-1.5 rounded px-3 text-sm",
        active ? "bg-accent font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
      {label}
    </button>
  )
}
