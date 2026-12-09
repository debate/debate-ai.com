"use client"

/**
 * @fileoverview The combined resolutions list on the Topics page (`/topics`):
 * 700 philosophical value resolutions, critique belief resolutions, public
 * policy resolutions, and topic-area (policy, PF, LD and NDT) resolutions
 * under research domains.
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
  CRITIQUE_SECTIONS,
  countCritiqueResolutions,
  groupCritiqueResolutions,
  searchCritiqueResolutions,
  type CritiqueResolution,
} from "../../lib/critique-resolutions/critique-resolutions"
import {
  POLICY_AREAS,
  POLICY_RESOLUTIONS,
  countPolicyResolutions,
  groupPolicyResolutions,
  searchPolicyResolutions,
  type PolicyResolution,
} from "../../lib/policy-resolutions/policy-resolutions"
import {
  TOPIC_AREAS,
  TOPIC_FORMAT_LABELS,
  TOPIC_RESOLUTIONS,
  countByArea,
  groupTopicResolutions,
  searchTopicResolutions,
  type TopicResolution,
} from "../../lib/topic-areas/topic-areas"
import {
  VALUE_CATEGORIES,
  VALUE_RESOLUTIONS,
  countValueResolutions,
  groupValueResolutions,
  resolutionPrefix,
  searchValueResolutions,
  type ValueResolution,
} from "../../lib/value-resolutions/value-resolutions"

/** How many resolutions of each kind render before "Show more". */
export const PAGE_SIZE = 60

type View = "cards" | "list"

/** Prefix of each philosophical category ("Nuke" for Nuclear Ethics…). */
const CATEGORY_PREFIX: Record<string, string> = Object.fromEntries(
  VALUE_RESOLUTIONS.map((r) => [r.category, resolutionPrefix(r)]),
)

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
  const [category, setCategory] = useState("all")
  const [critiqueSection, setCritiqueSection] = useState("all")
  const [policyArea, setPolicyArea] = useState("all")
  const [area, setArea] = useState("all")
  const [view, setView] = useState<View>("cards")
  const [limit, setLimit] = useState(PAGE_SIZE)

  const counts = useMemo(() => countValueResolutions(), [])
  const critiqueCounts = useMemo(() => countCritiqueResolutions(), [])
  const policyCounts = useMemo(() => countPolicyResolutions(), [])
  const areaCounts = useMemo(
    () => Object.fromEntries(countByArea(TOPIC_RESOLUTIONS).map((a) => [a.name, a.count])),
    [],
  )

  const results = useMemo(
    () =>
      critiqueSection === "all" && policyArea === "all" && area === "all"
        ? searchValueResolutions(query, category)
        : [],
    [query, category, critiqueSection, policyArea, area],
  )
  const critiqueResults = useMemo(
    () =>
      category === "all" && policyArea === "all" && area === "all"
        ? searchCritiqueResolutions(query, critiqueSection)
        : [],
    [query, category, critiqueSection, policyArea, area],
  )
  const policyResults = useMemo(
    () =>
      category === "all" && critiqueSection === "all" && area === "all"
        ? searchPolicyResolutions(query, policyArea)
        : [],
    [query, category, critiqueSection, policyArea, area],
  )
  const topicResults = useMemo(
    () =>
      category === "all" && critiqueSection === "all" && policyArea === "all"
        ? searchTopicResolutions(query, area)
        : [],
    [query, category, critiqueSection, policyArea, area],
  )

  const shown = results.slice(0, limit)
  const groups = useMemo(() => groupValueResolutions(shown), [shown])
  const shownCritique = critiqueResults.slice(0, limit)
  const critiqueGroups = useMemo(() => groupCritiqueResolutions(shownCritique), [shownCritique])
  const shownPolicy = policyResults.slice(0, limit)
  const policyGroups = useMemo(() => groupPolicyResolutions(shownPolicy), [shownPolicy])
  const orderedTopicResults = useMemo(
    () => groupTopicResolutions(topicResults).flatMap((g) => g.resolutions),
    [topicResults],
  )
  const shownTopics = orderedTopicResults.slice(0, limit)
  const topicGroups = useMemo(() => groupTopicResolutions(shownTopics), [shownTopics])

  const matched = results.length + critiqueResults.length + policyResults.length + topicResults.length
  const total =
    VALUE_RESOLUTIONS.length +
    CRITIQUE_RESOLUTIONS.length +
    POLICY_RESOLUTIONS.length +
    TOPIC_RESOLUTIONS.length
  const remaining =
    matched - shown.length - shownCritique.length - shownPolicy.length - shownTopics.length

  const resetPaging = () => setLimit(PAGE_SIZE)
  const clearOtherFilters = () => {
    setCategory("all")
    setCritiqueSection("all")
    setPolicyArea("all")
    setArea("all")
  }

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
          active={category === "all" && critiqueSection === "all" && policyArea === "all" && area === "all"}
          onClick={() => {
            clearOtherFilters()
            resetPaging()
          }}
        />
      </div>

      <div className="flex flex-col gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Philosophical categories
        </h3>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Category">
          {VALUE_CATEGORIES.map((c) => (
            <ThemeChip
              key={c}
              label={CATEGORY_PREFIX[c]}
              title={c}
              count={counts[c] ?? 0}
              active={category === c}
              onClick={() => {
                clearOtherFilters()
                setCategory(c)
                resetPaging()
              }}
            />
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Critique questions
        </h3>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Critique section">
          {CRITIQUE_SECTIONS.map((section) => (
            <ThemeChip
              key={section}
              label={section}
              count={critiqueCounts[section] ?? 0}
              active={critiqueSection === section}
              onClick={() => {
                clearOtherFilters()
                setCritiqueSection(section)
                resetPaging()
              }}
            />
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Public policy
        </h3>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Policy area">
          {POLICY_AREAS.map((a) => (
            <ThemeChip
              key={a}
              label={a}
              count={policyCounts[a] ?? 0}
              active={policyArea === a}
              onClick={() => {
                clearOtherFilters()
                setPolicyArea(a)
                resetPaging()
              }}
            />
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Research domains</h3>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Research domain">
          {TOPIC_AREAS.filter((a) => areaCounts[a.name]).map((a) => (
            <ThemeChip
              key={a.name}
              label={`${a.emoji} ${a.name}`}
              count={areaCounts[a.name]}
              active={area === a.name}
              onClick={() => {
                clearOtherFilters()
                setArea(a.name)
                resetPaging()
              }}
            />
          ))}
        </div>
      </div>

      <p className="text-sm text-muted-foreground" aria-live="polite">
        {category !== "all" ? <span className="font-medium text-foreground">{category} · </span> : null}
        {critiqueSection !== "all" ? (
          <span className="font-medium text-foreground">{critiqueSection} · </span>
        ) : null}
        {policyArea !== "all" ? <span className="font-medium text-foreground">{policyArea} · </span> : null}
        {area !== "all" ? <span className="font-medium text-foreground">{area} · </span> : null}
        {matched === total
          ? `${VALUE_RESOLUTIONS.length} philosophical, ${CRITIQUE_RESOLUTIONS.length} critique, ${POLICY_RESOLUTIONS.length} policy and ${TOPIC_RESOLUTIONS.length} topic-area resolutions`
          : `${matched} of ${total} resolutions match`}
      </p>

      {matched === 0 ? (
        <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          No resolutions match. Try fewer words or another category.
        </p>
      ) : view === "cards" ? (
        <div className="flex flex-col gap-6">
          {groups.map((g) => (
            <section key={g.category} className="flex flex-col gap-3">
              <h3 className="text-base font-semibold text-foreground">
                {g.category}{" "}
                <span className="text-sm font-normal text-muted-foreground">
                  ({CATEGORY_PREFIX[g.category]} · {counts[g.category] ?? 0})
                </span>
              </h3>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {g.resolutions.map((r) => (
                  <ResolutionCard key={r.id} resolution={r} />
                ))}
              </div>
            </section>
          ))}
          {critiqueGroups.map((g) => (
            <section key={g.section} className="flex flex-col gap-3">
              <h3 className="text-base font-semibold text-foreground">
                {g.section}{" "}
                <span className="text-sm font-normal text-muted-foreground">
                  (critique · {critiqueCounts[g.section] ?? 0})
                </span>
              </h3>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {g.resolutions.map((r) => (
                  <CritiqueCard key={r.id} resolution={r} />
                ))}
              </div>
            </section>
          ))}
          {policyGroups.map((g) => (
            <section key={g.area} className="flex flex-col gap-3">
              <h3 className="text-base font-semibold text-foreground">
                {g.area}{" "}
                <span className="text-sm font-normal text-muted-foreground">
                  (policy · {policyCounts[g.area] ?? 0})
                </span>
              </h3>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {g.resolutions.map((r) => (
                  <PolicyCard key={r.id} resolution={r} />
                ))}
              </div>
            </section>
          ))}
          {topicGroups.map((g) => (
            <section key={g.area.name} className="flex flex-col gap-3">
              <TopicAreaHeading name={g.area.name} emoji={g.area.emoji} count={areaCounts[g.area.name] ?? 0} />
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {g.resolutions.map((r) => (
                  <TopicResolutionCard key={topicResolutionKey(r)} resolution={r} />
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          {shown.length > 0 ? (
            <ul className="divide-y divide-border rounded-xl border border-border">
              {shown.map((r) => (
                <ResolutionRow key={r.id} resolution={r} />
              ))}
            </ul>
          ) : null}
          {critiqueGroups.map((g) => (
            <section key={g.section} className="flex flex-col gap-3">
              <h3 className="text-base font-semibold text-foreground">
                {g.section}{" "}
                <span className="text-sm font-normal text-muted-foreground">
                  (critique · {critiqueCounts[g.section] ?? 0})
                </span>
              </h3>
              <ul className="divide-y divide-border rounded-xl border border-border">
                {g.resolutions.map((r) => (
                  <CritiqueRow key={r.id} resolution={r} />
                ))}
              </ul>
            </section>
          ))}
          {policyGroups.map((g) => (
            <section key={g.area} className="flex flex-col gap-3">
              <h3 className="text-base font-semibold text-foreground">
                {g.area}{" "}
                <span className="text-sm font-normal text-muted-foreground">
                  (policy · {policyCounts[g.area] ?? 0})
                </span>
              </h3>
              <ul className="divide-y divide-border rounded-xl border border-border">
                {g.resolutions.map((r) => (
                  <PolicyRow key={r.id} resolution={r} />
                ))}
              </ul>
            </section>
          ))}
          {topicGroups.map((g) => (
            <section key={g.area.name} className="flex flex-col gap-3">
              <TopicAreaHeading name={g.area.name} emoji={g.area.emoji} count={areaCounts[g.area.name] ?? 0} />
              <ul className="divide-y divide-border rounded-xl border border-border">
                {g.resolutions.map((r) => (
                  <TopicResolutionRow key={topicResolutionKey(r)} resolution={r} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      {remaining > 0 ? (
        <button
          type="button"
          onClick={() => setLimit((l) => l + PAGE_SIZE)}
          className="self-center rounded-md border border-border bg-background px-4 py-2 text-sm font-medium text-foreground hover:bg-accent"
        >
          Show more ({remaining} left)
        </button>
      ) : null}

      <p className="text-xs text-muted-foreground">
        Topic assignments are heuristic research categories, not official NSDA or NDT classifications. Critique and
        public-policy sets follow the help-docs topic pages.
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
