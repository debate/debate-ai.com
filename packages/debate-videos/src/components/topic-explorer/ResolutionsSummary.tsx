/**
 * @fileoverview The one summary shared by the combined resolutions section of
 * the Topics page (`/topics`): philosophical, critique, public-policy and
 * research-domain counts above the searchable list.
 *
 * @module components/topic-explorer/ResolutionsSummary
 */

import type { ReactNode } from "react"

import { CRITIQUE_RESOLUTIONS, CRITIQUE_SECTIONS } from "../../lib/critique-resolutions/critique-resolutions"
import { POLICY_AREAS, POLICY_RESOLUTIONS } from "../../lib/policy-resolutions/policy-resolutions"
import { TOPIC_AREAS, TOPIC_FORMAT_FILTERS, TOPIC_RESOLUTIONS } from "../../lib/topic-areas/topic-areas"
import { VALUE_CATEGORIES, VALUE_RESOLUTIONS } from "../../lib/value-resolutions/value-resolutions"

export function ResolutionsSummary() {
  return (
    <div className="flex flex-col gap-4">
      <p className="max-w-3xl text-sm text-muted-foreground">
        <strong className="text-foreground">Value resolutions</strong> about what we ought to believe, value or regard as
        legitimate; <strong className="text-foreground">critique questions</strong> framed as belief resolutions;{" "}
        <strong className="text-foreground">public policy</strong> resolutions by area; and the policy, Public Forum, NDT
        and Lincoln–Douglas resolutions since 1927-28 filed under research domains, share one list below. Philosophical
        ids use the category prefix and a number (Nuke.1, Dem.1, Edu.1). Click a resolution to sign up to debate it, find
        partners and start a research squad.
      </p>
      <p className="max-w-3xl text-sm text-muted-foreground">
        <strong className="text-foreground">High-volume topic areas have been split into focused research domains.</strong>{" "}
        Areas are ranked by resolution count, from most to least, within every debate format. Select an area to see its
        resolutions newest first and its annual trend.
      </p>

      <div className="flex flex-wrap gap-6">
        <StatGroup title="Philosophical resolutions">
          <Stat value={VALUE_RESOLUTIONS.length} label="Resolutions" />
          <Stat value={VALUE_CATEGORIES.length} label="Categories" />
        </StatGroup>
        <StatGroup title="Critique resolutions">
          <Stat value={CRITIQUE_RESOLUTIONS.length} label="Resolutions" />
          <Stat value={CRITIQUE_SECTIONS.length} label="Sections" />
        </StatGroup>
        <StatGroup title="Public policy resolutions">
          <Stat value={POLICY_RESOLUTIONS.length} label="Resolutions" />
          <Stat value={POLICY_AREAS.length} label="Policy areas" />
        </StatGroup>
        <StatGroup title="Research domains">
          <Stat value={TOPIC_RESOLUTIONS.length} label="Total resolutions" />
          <Stat value={TOPIC_AREAS.length} label="Detailed topic areas" />
          <Stat value={TOPIC_FORMAT_FILTERS.length - 1} label="Debate formats" />
        </StatGroup>
      </div>
    </div>
  )
}

function StatGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2" role="group" aria-label={title}>
      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</h3>
      <div className="flex flex-wrap gap-3">{children}</div>
    </div>
  )
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <div className="min-w-[10rem] rounded-xl border border-border bg-card px-5 py-4">
      <div className="text-3xl font-extrabold text-foreground">{value}</div>
      <div className="text-sm text-muted-foreground">{label}</div>
    </div>
  )
}
