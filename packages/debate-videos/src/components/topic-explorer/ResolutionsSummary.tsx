/**
 * @fileoverview The one summary shared by the combined resolutions section of
 * the Topics page (`/topics`): research-domain totals above the searchable
 * list (philosophical, critique, public-policy and historical topic
 * resolutions all file under the same domains).
 *
 * @module components/topic-explorer/ResolutionsSummary
 */

import type { ReactNode } from "react"

import { CRITIQUE_RESOLUTIONS } from "../../lib/critique-resolutions/critique-resolutions"
import { POLICY_RESOLUTIONS } from "../../lib/policy-resolutions/policy-resolutions"
import { TOPIC_FORMAT_FILTERS, TOPIC_RESOLUTIONS } from "../../lib/topic-areas/topic-areas"
import { researchDomainsWithResolutions } from "../../lib/topic-areas/research-domain-map"
import { VALUE_RESOLUTIONS } from "../../lib/value-resolutions/value-resolutions"

export function ResolutionsSummary() {
  const domains = researchDomainsWithResolutions()
  const total =
    VALUE_RESOLUTIONS.length +
    CRITIQUE_RESOLUTIONS.length +
    POLICY_RESOLUTIONS.length +
    TOPIC_RESOLUTIONS.length

  return (
    <div className="flex flex-col gap-4">
      <p className="max-w-3xl text-sm text-muted-foreground">
        <strong className="text-foreground">Resolutions</strong> about what we ought to believe, value or regard as
        legitimate; critique questions framed as belief resolutions; public policy motions; and the policy, Public Forum,
        NDT and Lincoln–Douglas resolutions since 1927-28 all file under the same{" "}
        <strong className="text-foreground">research domains</strong> below. Philosophical ids keep their category prefix
        and number (Nuke.1, Dem.1, Edu.1). Click a resolution to sign up to debate it, find partners and start a research
        squad.
      </p>
      <p className="max-w-3xl text-sm text-muted-foreground">
        <strong className="text-foreground">Overlapping philosophical, critique and public-policy lists are merged into
        research domains.</strong>{" "}
        Domains use the same emoji + title style as the historical topic areas. Select a domain to see every matching
        resolution newest first where applicable.
      </p>

      <div className="flex flex-wrap gap-6">
        <StatGroup title="Research domains">
          <Stat value={total} label="Total resolutions" />
          <Stat value={domains.length} label="Research domains" />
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
