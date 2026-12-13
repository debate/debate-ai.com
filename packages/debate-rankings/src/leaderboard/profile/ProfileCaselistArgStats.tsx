/**
 * @fileoverview Caselist "Argument profile" tab: chart + top-10 lists of what
 * a team goes for, wins on, and loses to, parsed from openCaselist round
 * reports (and paired opponent reports when a Decision is named).
 * @module leaderboard/profile/ProfileCaselistArgStats
 */

"use client"

import { useMemo, useState } from "react"
import { Bar, BarChart, CartesianGrid, Legend, XAxis, YAxis } from "recharts"
import { ChartContainer, ChartTooltip, type ChartConfig } from "../ui/charts/chart"
import { Badge } from "../ui/primitives/badge"
import {
  aggregateTeamRoundArgs,
  hasArgAggregateContent,
  type ArgBucketStats,
  type ArgOutcomeBucket,
  type RoundReportSource,
  type TeamRoundArgAggregate,
} from "./roundReportArgs"

const BUCKET_META: Record<
  ArgOutcomeBucket,
  { label: string; short: string; description: string }
> = {
  goesFor: {
    label: "Goes for",
    short: "Goes for",
    description: "Aff cases and Neg 2NR collapses from this team's round reports.",
  },
  winsOn: {
    label: "Wins on",
    short: "Wins on",
    description: "Args they went for in rounds whose report names a Decision for them.",
  },
  losesTo: {
    label: "Loses to",
    short: "Loses to",
    description: "Opponent args that beat them when a Decision against them is named.",
  },
}

const CHART_CONFIG = {
  goesFor: { label: "Goes for", color: "var(--chart-1)" },
  winsOn: { label: "Wins on", color: "var(--chart-2)" },
  losesTo: { label: "Loses to", color: "var(--chart-3)" },
} satisfies ChartConfig

function BucketLists({
  title,
  description,
  stats,
}: {
  title: string
  description: string
  stats: ArgBucketStats
}) {
  if (stats.totalMentions === 0) {
    return (
      <section className="rounded-lg border p-3" aria-label={title}>
        <h4 className="text-sm font-semibold text-foreground">{title}</h4>
        <p className="mt-1 text-xs text-muted-foreground">{description}</p>
        <p className="mt-3 text-sm text-muted-foreground">No mentions yet in this season&apos;s reports.</p>
      </section>
    )
  }

  return (
    <section className="rounded-lg border p-3" aria-label={title}>
      <div className="mb-2 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <h4 className="text-sm font-semibold text-foreground">{title}</h4>
        <span className="text-xs text-muted-foreground">
          {stats.totalMentions} mention{stats.totalMentions === 1 ? "" : "s"} · {stats.roundsWithMentions}{" "}
          round{stats.roundsWithMentions === 1 ? "" : "s"}
        </span>
      </div>
      <p className="mb-3 text-xs text-muted-foreground">{description}</p>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <h5 className="mb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            Top 10 by percentage
          </h5>
          <ol className="space-y-1 text-sm">
            {stats.topByPercent.map((row, index) => (
              <li key={row.key} className="flex items-baseline gap-2">
                <span className="w-4 shrink-0 tabular-nums text-xs text-muted-foreground">{index + 1}.</span>
                <span className="min-w-0 flex-1 truncate" title={row.label}>
                  {row.label}
                </span>
                <Badge variant="outline" className="shrink-0 text-[10px]">
                  {row.type}
                </Badge>
                <span className="shrink-0 tabular-nums text-xs text-muted-foreground">
                  {row.percent}% · {row.count}
                </span>
              </li>
            ))}
          </ol>
        </div>
        <div>
          <h5 className="mb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            Top by type
          </h5>
          <ol className="space-y-1 text-sm">
            {stats.topByType.map((row) => (
              <li key={row.type} className="flex items-baseline gap-2">
                <span className="min-w-0 flex-1 font-medium">{row.type}</span>
                <span className="shrink-0 tabular-nums text-xs text-muted-foreground">
                  {row.percent}% · {row.count}
                </span>
              </li>
            ))}
          </ol>
        </div>
      </div>

      {stats.recurringSpecifics.length > 0 && (
        <div className="mt-3 border-t pt-3">
          <h5 className="mb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            Recurring specifics
          </h5>
          <ul className="flex flex-wrap gap-1.5">
            {stats.recurringSpecifics.map((row) => (
              <li key={`${row.type}:${row.specific}`}>
                <Badge
                  variant="secondary"
                  className="text-xs font-normal"
                  title={`${row.exampleLabel} · ${row.count}× (${row.percent}%)`}
                >
                  {row.specific}
                  <span className="ml-1 text-muted-foreground">
                    {row.type} · {row.count}×
                  </span>
                </Badge>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

function ArgChart({ aggregate }: { aggregate: TeamRoundArgAggregate }) {
  if (aggregate.chartByType.length === 0) return null
  return (
    <div data-testid="arg-profile-chart" className="rounded-lg border p-3">
      <h4 className="mb-1 text-sm font-semibold text-foreground">By argument type</h4>
      <p className="mb-3 text-xs text-muted-foreground">
        Counts across goes-for, wins-on, and loses-to mentions from round reports.
      </p>
      <ChartContainer config={CHART_CONFIG} className="h-[220px] w-full">
        <BarChart data={aggregate.chartByType} margin={{ top: 5, right: 5, left: 0, bottom: 5 }}>
          <CartesianGrid vertical={false} strokeDasharray="3 3" />
          <XAxis dataKey="type" tick={{ fontSize: 10 }} tickLine={false} />
          <YAxis allowDecimals={false} tick={{ fontSize: 10 }} width={28} tickLine={false} axisLine={false} />
          <ChartTooltip
            cursor={{ fill: "var(--muted)", opacity: 0.5 }}
            content={({ active, payload }) =>
              active && payload?.length ? (
                <div className="rounded border bg-background px-2 py-1.5 text-xs shadow-sm">
                  <p className="mb-1 font-medium">{String(payload[0]?.payload?.type ?? "")}</p>
                  {payload.map((entry) => (
                    <p key={String(entry.dataKey)} className="tabular-nums text-muted-foreground">
                      {CHART_CONFIG[entry.dataKey as keyof typeof CHART_CONFIG]?.label ?? entry.dataKey}:{" "}
                      {entry.value}
                    </p>
                  ))}
                </div>
              ) : null
            }
          />
          <Legend wrapperStyle={{ fontSize: 11 }} />
          <Bar dataKey="goesFor" fill="var(--color-goesFor)" radius={[2, 2, 0, 0]} />
          <Bar dataKey="winsOn" fill="var(--color-winsOn)" radius={[2, 2, 0, 0]} />
          <Bar dataKey="losesTo" fill="var(--color-losesTo)" radius={[2, 2, 0, 0]} />
        </BarChart>
      </ChartContainer>
    </div>
  )
}

/**
 * Chart + top-10 lists for a team's caselist argument profile. Hidden when
 * the filtered rounds have no parseable report mentions.
 */
export function ProfileCaselistArgStats({ rounds }: { rounds: readonly RoundReportSource[] }) {
  const aggregate = useMemo(() => aggregateTeamRoundArgs(rounds), [rounds])
  const [focus, setFocus] = useState<ArgOutcomeBucket | "all">("all")

  if (!hasArgAggregateContent(aggregate)) {
    return (
      <div className="py-6 text-center text-sm text-muted-foreground" data-testid="arg-profile-empty">
        No parseable argument lines in this season&apos;s round reports yet. Reports that name{" "}
        <span className="font-medium text-foreground">1AC</span>,{" "}
        <span className="font-medium text-foreground">2NR</span>, or{" "}
        <span className="font-medium text-foreground">Decision</span> fill this tab.
      </div>
    )
  }

  const buckets: ArgOutcomeBucket[] =
    focus === "all" ? ["goesFor", "winsOn", "losesTo"] : [focus]

  return (
    <div className="space-y-4" data-testid="arg-profile">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <span>
          From {aggregate.roundsWithReports} round report
          {aggregate.roundsWithReports === 1 ? "" : "s"}
          {aggregate.roundsWithDecision > 0
            ? ` · ${aggregate.roundsWithDecision} with a Decision line`
            : " · no Decision lines yet (wins-on / loses-to stay empty)"}
        </span>
        <div className="ml-auto flex flex-wrap gap-1" role="group" aria-label="Argument outcome filter">
          {(["all", "goesFor", "winsOn", "losesTo"] as const).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setFocus(key)}
              className={`rounded border px-2 py-0.5 text-xs ${
                focus === key ? "bg-muted font-medium text-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {key === "all" ? "All" : BUCKET_META[key].short}
            </button>
          ))}
        </div>
      </div>

      <ArgChart aggregate={aggregate} />

      <div className="grid gap-3 lg:grid-cols-1 xl:grid-cols-1">
        {buckets.map((key) => (
          <BucketLists
            key={key}
            title={BUCKET_META[key].label}
            description={BUCKET_META[key].description}
            stats={aggregate[key]}
          />
        ))}
      </div>
    </div>
  )
}
