/**
 * @fileoverview Kialo-style claim tree for an LLM flow chart (variant 1):
 * a small tree/sunburst minimap of the whole discussion, the ancestor stack
 * above the focused claim, the focused claim card, and Pros | Cons columns
 * of its children. Clicking any claim (minimap or column) focuses it; the
 * up control on an ancestor walks back.
 *
 * Stance colors follow the Argument Tree map (pro emerald, con red, thesis
 * blue) so this matches Debate AI's existing Kialo-style surface rather than
 * Kialo's brand palette. Aff/neg side badges still use `FLOW_CHART_COLORS`.
 * @module components/watch/flow-chart/KialoFlowChartView
 */

"use client"

import { useEffect, useMemo, useState } from "react"
import { ArrowUp, Layers, MessageSquare, Sun } from "lucide-react"
import type { DebateFlowChart } from "../../../../lib/debate-flow-chart"
import {
  FLOW_CHART_KIALO_ROOT_ID,
  buildFlowChartKialoTree,
  countFlowChartKialoDescendants,
  flowChartKialoImpact,
  flowChartKialoPath,
  indexFlowChartKialo,
  type FlowChartKialoNode,
  type FlowChartKialoStance,
} from "../../../../lib/flow-chart-kialo"
import { FLOW_CHART_COLORS } from "./DebateFlowChartGraph"

const STANCE_STROKE: Record<FlowChartKialoStance, string> = {
  root: "hsl(210 75% 45%)",
  pro: "hsl(152 62% 38%)",
  con: "hsl(9 78% 38%)",
}

const STANCE_FILL: Record<FlowChartKialoStance, string> = {
  root: "hsl(210 75% 68%)",
  pro: "hsl(152 62% 42%)",
  con: "hsl(9 78% 44%)",
}

const STANCE_TEXT_CLASS: Record<"pro" | "con", string> = {
  pro: "text-emerald-700 dark:text-emerald-400",
  con: "text-red-700 dark:text-red-400",
}

type MinimapMode = "tree" | "sunburst"

export interface KialoFlowChartViewProps {
  chart: DebateFlowChart
  /** What an aff / neg badge says on a claim card. */
  sideNames?: { aff: string; neg: string }
  /** Optional title shown above the minimap (defaults to the thesis label). */
  title?: string
  className?: string
}

function StanceBar({ stance, wide = false }: { stance: FlowChartKialoStance; wide?: boolean }) {
  return (
    <div
      aria-hidden
      className={`mx-auto mb-2 h-1.5 rounded-full ${wide ? "w-40 max-w-full" : "w-24"}`}
      style={{ background: STANCE_STROKE[stance] }}
    />
  )
}

function ImpactBar({ value }: { value: number }) {
  if (value <= 0) return null
  return (
    <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-muted" title="Branch size">
      <div
        className="h-full rounded-full bg-foreground/50 transition-[width]"
        style={{ width: `${Math.round(value * 100)}%` }}
        aria-hidden
      />
    </div>
  )
}

function ClaimCard({
  node,
  treeSize,
  sideNames,
  onFocus,
  nestedHint,
}: {
  node: FlowChartKialoNode
  treeSize: number
  sideNames: { aff: string; neg: string }
  onFocus: (id: string) => void
  nestedHint?: boolean
}) {
  const responses = countFlowChartKialoDescendants(node)
  const impact = flowChartKialoImpact(node, treeSize)
  return (
    <button
      type="button"
      onClick={() => onFocus(node.id)}
      data-testid={`kialo-claim-${node.id}`}
      className={`relative w-full rounded-lg border bg-card p-3 text-left text-sm text-card-foreground shadow-sm transition-colors hover:border-primary/50 hover:bg-accent/40 ${
        node.stance === "pro"
          ? "border-emerald-500/40"
          : node.stance === "con"
            ? "border-red-500/40"
            : "border-border"
      } ${nestedHint && responses > 0 ? "shadow-[0_3px_0_-1px_hsl(var(--border))]" : ""}`}
    >
      <div className="flex items-start gap-2">
        <div className="flex-1">
          <StanceBar stance={node.stance} />
        </div>
        <span className="flex items-center gap-1 text-xs text-muted-foreground" title={`${responses} nested claims`}>
          {responses > 0 && <span data-testid={`kialo-children-${node.id}`}>{responses}</span>}
          <MessageSquare className="h-3.5 w-3.5" aria-hidden />
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {node.side && (
          <span
            className="rounded px-1.5 py-0.5 text-[10px] font-semibold text-white"
            style={{ background: FLOW_CHART_COLORS[node.side].strong }}
          >
            {sideNames[node.side]}
          </span>
        )}
        {node.speech && <span className="text-xs text-muted-foreground">{node.speech}</span>}
      </div>
      <p className="mt-1 font-medium leading-snug">{node.label}</p>
      {node.explanation && <p className="mt-1 text-xs text-muted-foreground line-clamp-3">{node.explanation}</p>}
      <ImpactBar value={impact} />
    </button>
  )
}

/** Compact SVG overview of the claim tree (or a simple sunburst of the same nodes). */
function ClaimMinimap({
  root,
  focusId,
  mode,
  onFocus,
}: {
  root: FlowChartKialoNode
  focusId: string
  mode: MinimapMode
  onFocus: (id: string) => void
}) {
  const index = useMemo(() => indexFlowChartKialo(root), [root])
  const pathIds = useMemo(() => new Set(flowChartKialoPath(root, focusId).map((n) => n.id)), [root, focusId])

  if (mode === "sunburst") {
    return <SunburstMinimap root={root} focusId={focusId} pathIds={pathIds} onFocus={onFocus} />
  }

  // Tiered tree: one row per depth, nodes laid out left→right.
  const rows: FlowChartKialoNode[][] = []
  const visit = (node: FlowChartKialoNode) => {
    ;(rows[node.depth] ??= []).push(node)
    node.children.forEach(visit)
  }
  visit(root)

  const rowH = 28
  const padX = 12
  const padY = 10
  const nodeR = 7
  const width = 320
  const height = Math.max(padY * 2 + rows.length * rowH, 72)
  const positions = new Map<string, { x: number; y: number }>()
  rows.forEach((row, depth) => {
    const y = padY + depth * rowH + rowH / 2
    row.forEach((node, i) => {
      const x = padX + ((i + 0.5) / Math.max(row.length, 1)) * (width - padX * 2)
      positions.set(node.id, { x, y })
    })
  })

  const edges: Array<{ from: string; to: string }> = []
  for (const node of index.values()) {
    if (node.parentId && positions.has(node.parentId) && positions.has(node.id)) {
      edges.push({ from: node.parentId, to: node.id })
    }
  }

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-auto w-full max-h-40"
      role="img"
      aria-label="Claim tree minimap"
      data-testid="kialo-minimap-tree"
    >
      {edges.map(({ from, to }) => {
        const a = positions.get(from)!
        const b = positions.get(to)!
        return (
          <line
            key={`${from}-${to}`}
            x1={a.x}
            y1={a.y}
            x2={b.x}
            y2={b.y}
            stroke="currentColor"
            className="text-border"
            strokeWidth={1}
          />
        )
      })}
      {[...index.values()].map((node) => {
        const pos = positions.get(node.id)
        if (!pos) return null
        const onPath = pathIds.has(node.id)
        const focused = node.id === focusId
        return (
          <circle
            key={node.id}
            cx={pos.x}
            cy={pos.y}
            r={focused ? nodeR + 2 : nodeR}
            fill={STANCE_FILL[node.stance]}
            stroke={focused ? "hsl(var(--foreground))" : onPath ? STANCE_STROKE[node.stance] : "transparent"}
            strokeWidth={focused ? 2 : 1.5}
            className="cursor-pointer"
            role="button"
            tabIndex={0}
            aria-label={node.label}
            data-testid={`kialo-minimap-node-${node.id}`}
            onClick={() => onFocus(node.id)}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault()
                onFocus(node.id)
              }
            }}
          >
            <title>{node.label}</title>
          </circle>
        )
      })}
    </svg>
  )
}

function SunburstMinimap({
  root,
  focusId,
  pathIds,
  onFocus,
}: {
  root: FlowChartKialoNode
  focusId: string
  pathIds: Set<string>
  onFocus: (id: string) => void
}) {
  const size = 160
  const cx = size / 2
  const cy = size / 2
  const maxDepth = Math.max(1, ...collectDepths(root))
  const ring = (size / 2 - 4) / (maxDepth + 0.5)

  type Arc = { node: FlowChartKialoNode; start: number; end: number }
  const arcs: Arc[] = []
  const layout = (node: FlowChartKialoNode, start: number, end: number) => {
    arcs.push({ node, start, end })
    if (node.children.length === 0) return
    const span = end - start
    const total = node.children.reduce((sum, child) => sum + 1 + countFlowChartKialoDescendants(child), 0)
    let cursor = start
    for (const child of node.children) {
      const weight = (1 + countFlowChartKialoDescendants(child)) / Math.max(total, 1)
      const next = cursor + span * weight
      layout(child, cursor, next)
      cursor = next
    }
  }
  layout(root, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2)

  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      className="mx-auto h-40 w-40"
      role="img"
      aria-label="Claim sunburst minimap"
      data-testid="kialo-minimap-sunburst"
    >
      {arcs.map(({ node, start, end }) => {
        const inner = node.depth * ring
        const outer = inner + ring
        const focused = node.id === focusId
        const onPath = pathIds.has(node.id)
        if (node.depth === 0) {
          return (
            <circle
              key={node.id}
              cx={cx}
              cy={cy}
              r={ring * 0.85}
              fill={STANCE_FILL.root}
              stroke={focused ? "hsl(var(--foreground))" : "transparent"}
              strokeWidth={2}
              className="cursor-pointer"
              data-testid={`kialo-minimap-node-${node.id}`}
              onClick={() => onFocus(node.id)}
            >
              <title>{node.label}</title>
            </circle>
          )
        }
        const large = end - start > Math.PI
        const x0 = cx + Math.cos(start) * outer
        const y0 = cy + Math.sin(start) * outer
        const x1 = cx + Math.cos(end) * outer
        const y1 = cy + Math.sin(end) * outer
        const x2 = cx + Math.cos(end) * inner
        const y2 = cy + Math.sin(end) * inner
        const x3 = cx + Math.cos(start) * inner
        const y3 = cy + Math.sin(start) * inner
        const d = [
          `M ${x0} ${y0}`,
          `A ${outer} ${outer} 0 ${large ? 1 : 0} 1 ${x1} ${y1}`,
          `L ${x2} ${y2}`,
          `A ${inner} ${inner} 0 ${large ? 1 : 0} 0 ${x3} ${y3}`,
          "Z",
        ].join(" ")
        return (
          <path
            key={node.id}
            d={d}
            fill={STANCE_FILL[node.stance]}
            stroke={focused ? "hsl(var(--foreground))" : onPath ? STANCE_STROKE[node.stance] : "hsl(var(--background))"}
            strokeWidth={focused ? 2 : 1}
            className="cursor-pointer"
            data-testid={`kialo-minimap-node-${node.id}`}
            onClick={() => onFocus(node.id)}
          >
            <title>{node.label}</title>
          </path>
        )
      })}
    </svg>
  )
}

function collectDepths(node: FlowChartKialoNode, out: number[] = []): number[] {
  out.push(node.depth)
  node.children.forEach((child) => collectDepths(child, out))
  return out
}

/** Focused claim, ancestors above, Pros | Cons below. */
export function KialoFocusView({
  root,
  focusId,
  onFocus,
  sideNames,
}: {
  root: FlowChartKialoNode
  focusId: string
  onFocus: (id: string) => void
  sideNames: { aff: string; neg: string }
}) {
  const path = flowChartKialoPath(root, focusId)
  const focused = path[path.length - 1] ?? root
  const ancestors = path.slice(0, -1)
  const pros = focused.children.filter((child) => child.stance === "pro")
  const cons = focused.children.filter((child) => child.stance === "con")
  const treeSize = 1 + countFlowChartKialoDescendants(root)

  return (
    <div className="space-y-3" data-testid="kialo-focus-view">
      {ancestors.length > 0 && (
        <div className="space-y-2" aria-label="Ancestor claims" data-testid="kialo-ancestors">
          {ancestors.map((ancestor, index) => (
            <div
              key={ancestor.id}
              className="relative mx-auto w-[min(100%,28rem)] rounded-lg border border-primary/30 bg-card px-4 pb-5 pt-3 text-sm text-card-foreground"
              style={{ width: `${Math.max(72, 100 - (ancestors.length - 1 - index) * 4)}%` }}
            >
              <StanceBar stance={ancestor.stance} />
              <button
                type="button"
                onClick={() => onFocus(ancestor.id)}
                className="w-full text-left hover:underline"
                data-testid={`kialo-ancestor-${ancestor.id}`}
              >
                <p className="font-medium leading-snug">{ancestor.label}</p>
              </button>
              {index === ancestors.length - 1 && (
                <button
                  type="button"
                  onClick={() => onFocus(ancestor.id)}
                  aria-label="Go up to the parent claim"
                  className="absolute -bottom-3 left-1/2 flex h-6 w-6 -translate-x-1/2 items-center justify-center rounded-full border border-border bg-background text-muted-foreground hover:text-foreground"
                  data-testid="kialo-go-up"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      <div
        className={`mx-auto w-[min(100%,32rem)] rounded-lg border-2 bg-card p-4 text-card-foreground shadow-sm ${
          focused.stance === "pro"
            ? "border-emerald-500/60"
            : focused.stance === "con"
              ? "border-red-500/60"
              : "border-sky-500/50"
        }`}
        data-testid="kialo-focused-claim"
      >
        <StanceBar stance={focused.stance} wide />
        <div className="flex flex-wrap items-center gap-1.5">
          {focused.side && (
            <span
              className="rounded px-1.5 py-0.5 text-[10px] font-semibold text-white"
              style={{ background: FLOW_CHART_COLORS[focused.side].strong }}
            >
              {sideNames[focused.side]}
            </span>
          )}
          {focused.speech && <span className="text-xs text-muted-foreground">{focused.speech}</span>}
        </div>
        <p className="mt-1 text-lg font-medium leading-snug">{focused.label}</p>
        {focused.explanation && <p className="mt-2 text-sm text-muted-foreground">{focused.explanation}</p>}
        <ImpactBar value={flowChartKialoImpact(focused, treeSize)} />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {(["pro", "con"] as const).map((stance) => {
          const claims = stance === "pro" ? pros : cons
          return (
            <div key={stance} className="space-y-2" data-testid={`kialo-column-${stance}`}>
              <div className="rounded-lg border border-border bg-card px-4 py-2 text-center">
                <span className={`font-semibold ${STANCE_TEXT_CLASS[stance]}`}>
                  {stance === "pro" ? "Pros" : "Cons"}
                </span>
                <span className="ml-2 text-xs text-muted-foreground">{claims.length}</span>
              </div>
              {claims.length === 0 ? (
                <p className="px-1 text-xs text-muted-foreground">
                  No {stance === "pro" ? "supporting" : "opposing"} claims here.
                </p>
              ) : (
                claims.map((child) => (
                  <ClaimCard
                    key={child.id}
                    node={child}
                    treeSize={treeSize}
                    sideNames={sideNames}
                    onFocus={onFocus}
                    nestedHint
                  />
                ))
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function KialoFlowChartView({
  chart,
  sideNames = { aff: "AFF", neg: "NEG" },
  title,
  className,
}: KialoFlowChartViewProps) {
  const thesisLabel = title?.trim() || chart.summary?.trim() || "Round"
  const root = useMemo(() => buildFlowChartKialoTree(chart, thesisLabel), [chart, thesisLabel])
  const [focusId, setFocusId] = useState(FLOW_CHART_KIALO_ROOT_ID)
  const [minimapMode, setMinimapMode] = useState<MinimapMode>("tree")

  useEffect(() => {
    setFocusId(FLOW_CHART_KIALO_ROOT_ID)
  }, [chart])

  useEffect(() => {
    const path = flowChartKialoPath(root, focusId)
    if (path[path.length - 1]?.id !== focusId) setFocusId(root.id)
  }, [root, focusId])

  return (
    <div className={className ?? "space-y-4"} data-testid="kialo-flow-chart">
      <div className="rounded-lg border bg-muted/20 p-3 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-semibold flex-1 min-w-0 truncate" title={root.label}>
            {root.label}
          </p>
          <div className="inline-flex rounded-md border p-0.5" role="group" aria-label="Minimap">
            {(
              [
                ["tree", "Tree", Layers],
                ["sunburst", "Sunburst", Sun],
              ] as const
            ).map(([value, label, Icon]) => (
              <button
                key={value}
                type="button"
                onClick={() => setMinimapMode(value)}
                aria-pressed={minimapMode === value}
                title={label}
                className={`inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium ${
                  minimapMode === value ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Icon className="size-3.5" aria-hidden />
                {label}
              </button>
            ))}
          </div>
        </div>
        <ClaimMinimap root={root} focusId={focusId} mode={minimapMode} onFocus={setFocusId} />
        <p className="text-xs text-muted-foreground">
          Click a claim in the map or the Pros / Cons columns to navigate the tree.
        </p>
      </div>
      <KialoFocusView root={root} focusId={focusId} onFocus={setFocusId} sideNames={sideNames} />
    </div>
  )
}
