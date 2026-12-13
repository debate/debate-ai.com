/**
 * @fileoverview Turns an LLM `DebateFlowChart` into the Kialo-style claim
 * tree the flow-chart modal's variant 1 draws: a synthetic thesis at the
 * root, every top-level bubble as a Pro (aff) or Con (neg) under it, each
 * warrant under its parent as Pro when it shares the parent's side and Con
 * when it doesn't, plus answer / extend links grafted as Con / Pro children
 * when they aren't already in the parent tree.
 *
 * Pure data only — the focus view and minimap live in
 * `components/videos/watch/flow-chart/KialoFlowChartView.tsx`.
 * @module lib/flow-chart-kialo
 */

import type { DebateFlowChart, FlowChartNode, FlowChartSide } from "./debate-flow-chart"

/** Stance of a claim relative to its parent (Kialo pro/con), or the thesis. */
export type FlowChartKialoStance = "root" | "pro" | "con"

/** One claim in the Kialo-style tree built from a flow chart. */
export interface FlowChartKialoNode {
  id: string
  label: string
  explanation: string
  stance: FlowChartKialoStance
  /** Aff/neg side of the bubble; null on the synthetic thesis. */
  side: FlowChartSide | null
  speech?: string
  depth: number
  parentId: string | null
  children: FlowChartKialoNode[]
}

/** 0-based chart view variants: the existing D3 graph, then the claim tree. */
export const FLOW_CHART_VIEW_VARIANTS = [
  { index: 0 as const, id: "graph", label: "0 · Graph" },
  { index: 1 as const, id: "kialo", label: "1 · Claim tree" },
] as const

export type FlowChartViewVariantIndex = (typeof FLOW_CHART_VIEW_VARIANTS)[number]["index"]

/** Narrows a stored or URL value back to a variant index; unknown → 0. */
export function parseFlowChartViewVariant(value: unknown): FlowChartViewVariantIndex {
  if (value === 1 || value === "1" || value === "kialo") return 1
  return 0
}

/** Id of the synthetic thesis node `buildFlowChartKialoTree` inserts. */
export const FLOW_CHART_KIALO_ROOT_ID = "flow-chart-thesis"

function oppositeSide(side: FlowChartSide): FlowChartSide {
  return side === "aff" ? "neg" : "aff"
}

function stanceForChild(childSide: FlowChartSide, parentSide: FlowChartSide | null): "pro" | "con" {
  if (parentSide === null) return childSide === "aff" ? "pro" : "con"
  return childSide === parentSide ? "pro" : "con"
}

function fromChartNode(
  node: FlowChartNode,
  parentId: string,
  depth: number,
  parentSide: FlowChartSide | null,
): FlowChartKialoNode {
  return {
    id: node.id,
    label: node.label,
    explanation: node.explanation,
    stance: stanceForChild(node.side, parentSide),
    side: node.side,
    speech: node.speech,
    depth,
    parentId,
    children: [],
  }
}

/**
 * Builds the Kialo-style claim tree for one chart. `thesisLabel` is the
 * round-level claim at the centre (the chart summary, or a short fallback).
 */
export function buildFlowChartKialoTree(chart: DebateFlowChart, thesisLabel: string): FlowChartKialoNode {
  const byId = new Map(chart.nodes.map((node) => [node.id, node]))
  const structuralChildren = new Map<string, FlowChartNode[]>()
  for (const node of chart.nodes) {
    if (!node.parent || !byId.has(node.parent)) continue
    structuralChildren.set(node.parent, [...(structuralChildren.get(node.parent) ?? []), node])
  }

  const root: FlowChartKialoNode = {
    id: FLOW_CHART_KIALO_ROOT_ID,
    label: thesisLabel.trim() || "Round",
    explanation: "",
    stance: "root",
    side: null,
    depth: 0,
    parentId: null,
    children: [],
  }

  const placed = new Map<string, FlowChartKialoNode>()
  placed.set(root.id, root)

  const place = (chartNode: FlowChartNode, parent: FlowChartKialoNode): FlowChartKialoNode => {
    const existing = placed.get(chartNode.id)
    if (existing) return existing
    const kialo = fromChartNode(chartNode, parent.id, parent.depth + 1, parent.side)
    parent.children.push(kialo)
    placed.set(kialo.id, kialo)
    for (const child of structuralChildren.get(chartNode.id) ?? []) place(child, kialo)
    return kialo
  }

  for (const node of chart.nodes) {
    if (node.parent && byId.has(node.parent)) continue
    place(node, root)
  }

  // Graft answer / extend links that aren't already parent→child edges so the
  // Pros / Cons columns show clash the way Kialo shows responses.
  for (const link of chart.links) {
    const source = placed.get(link.source)
    const target = placed.get(link.target)
    if (!source || !target) continue
    if (source.parentId === target.id || target.parentId === source.id) continue
    if (link.kind === "answers") {
      // Source answers target → source is a Con of target (when not already nested).
      if (source.parentId === root.id || !hasAncestor(placed, source.id, target.id)) {
        moveUnder(placed, source, target, "con")
      }
    } else if (link.kind === "extends") {
      // Source extends target → source is a Pro of target.
      if (source.parentId === root.id || !hasAncestor(placed, source.id, target.id)) {
        moveUnder(placed, source, target, "pro")
      }
    }
  }

  return root
}

function hasAncestor(
  placed: Map<string, FlowChartKialoNode>,
  id: string,
  ancestorId: string,
): boolean {
  let current = placed.get(id)
  let hops = 0
  while (current?.parentId && hops < placed.size) {
    if (current.parentId === ancestorId) return true
    current = placed.get(current.parentId)
    hops++
  }
  return false
}

function moveUnder(
  placed: Map<string, FlowChartKialoNode>,
  node: FlowChartKialoNode,
  newParent: FlowChartKialoNode,
  stance: "pro" | "con",
): void {
  if (node.parentId === newParent.id) return
  // Don't create a cycle (new parent already under this node).
  if (hasAncestor(placed, newParent.id, node.id)) return
  const oldParent = node.parentId ? placed.get(node.parentId) : undefined
  if (oldParent) oldParent.children = oldParent.children.filter((child) => child.id !== node.id)
  node.parentId = newParent.id
  node.depth = newParent.depth + 1
  node.stance = stance
  newParent.children.push(node)
  redepth(node)
}

function redepth(node: FlowChartKialoNode): void {
  for (const child of node.children) {
    child.depth = node.depth + 1
    redepth(child)
  }
}

/** Every node keyed by id. */
export function indexFlowChartKialo(root: FlowChartKialoNode): Map<string, FlowChartKialoNode> {
  const index = new Map<string, FlowChartKialoNode>()
  const visit = (node: FlowChartKialoNode) => {
    index.set(node.id, node)
    node.children.forEach(visit)
  }
  visit(root)
  return index
}

/** Chain from the thesis down to `id` (inclusive); falls back to `[root]`. */
export function flowChartKialoPath(root: FlowChartKialoNode, id: string): FlowChartKialoNode[] {
  const index = indexFlowChartKialo(root)
  const path: FlowChartKialoNode[] = []
  let current = index.get(id)
  while (current) {
    path.unshift(current)
    current = current.parentId ? index.get(current.parentId) : undefined
  }
  return path.length > 0 ? path : [root]
}

/** Claims beneath a node (whole subtree, excluding itself). */
export function countFlowChartKialoDescendants(node: FlowChartKialoNode): number {
  return node.children.reduce((sum, child) => sum + 1 + countFlowChartKialoDescendants(child), 0)
}

/**
 * Impact of a claim as a 0–1 fraction: more descendants → stronger bar.
 * Used for the Kialo-style impact strip on each claim card.
 */
export function flowChartKialoImpact(node: FlowChartKialoNode, treeSize: number): number {
  if (treeSize <= 1) return 0
  const descendants = countFlowChartKialoDescendants(node)
  return Math.min(1, descendants / Math.max(1, treeSize - 1))
}
