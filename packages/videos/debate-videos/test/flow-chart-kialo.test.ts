/**
 * @fileoverview Pure helpers that turn a `DebateFlowChart` into the
 * Kialo-style claim tree (variant 1): thesis root, pro/con children, path,
 * impact, and answer/extend grafting.
 */

import { describe, expect, it } from "vite-plus/test"
import type { DebateFlowChart } from "../src/lib/debate-flow-chart"
import {
  FLOW_CHART_KIALO_ROOT_ID,
  buildFlowChartKialoTree,
  countFlowChartKialoDescendants,
  flowChartKialoImpact,
  flowChartKialoPath,
  parseFlowChartViewVariant,
} from "../src/lib/flow-chart-kialo"

const CHART: DebateFlowChart = {
  summary: "Aff wins on the link.",
  nodes: [
    { id: "a1", side: "aff", label: "Cap bad", explanation: "It causes war.", speech: "1AC" },
    { id: "a1w", side: "aff", label: "Scarcity", explanation: "Warrant text.", speech: "1AC", parent: "a1" },
    { id: "n1", side: "neg", label: "Perm", explanation: "Do both.", speech: "1NC" },
    { id: "n2", side: "neg", label: "DA Midterms", explanation: "Politics.", speech: "1NC" },
  ],
  links: [
    { source: "n1", target: "a1", kind: "answers", label: "do both" },
    { source: "a1w", target: "n1", kind: "related" },
  ],
}

describe("parseFlowChartViewVariant", () => {
  it("keeps 0 as the default for unknown values", () => {
    expect(parseFlowChartViewVariant(undefined)).toBe(0)
    expect(parseFlowChartViewVariant("graph")).toBe(0)
    expect(parseFlowChartViewVariant(99)).toBe(0)
  })

  it("accepts 1 / kialo for the claim tree", () => {
    expect(parseFlowChartViewVariant(1)).toBe(1)
    expect(parseFlowChartViewVariant("1")).toBe(1)
    expect(parseFlowChartViewVariant("kialo")).toBe(1)
  })
})

describe("buildFlowChartKialoTree", () => {
  it("puts a thesis at the root and sorts top-level bubbles by side", () => {
    const root = buildFlowChartKialoTree(CHART, CHART.summary!)
    expect(root.id).toBe(FLOW_CHART_KIALO_ROOT_ID)
    expect(root.stance).toBe("root")
    expect(root.label).toBe("Aff wins on the link.")

    const pros = root.children.filter((c) => c.stance === "pro")
    const cons = root.children.filter((c) => c.stance === "con")
    // a1 is aff → pro of thesis; n2 stays a top-level con; n1 is grafted under a1 as an answer.
    expect(pros.map((c) => c.id)).toEqual(["a1"])
    expect(cons.map((c) => c.id)).toEqual(["n2"])
  })

  it("nests warrants under their parent as same-side Pros", () => {
    const root = buildFlowChartKialoTree(CHART, "Round")
    const a1 = root.children.find((c) => c.id === "a1")!
    const warrant = a1.children.find((c) => c.id === "a1w")
    expect(warrant?.stance).toBe("pro")
    expect(warrant?.parentId).toBe("a1")
  })

  it("grafts answer links as Cons under the claim they answer", () => {
    const root = buildFlowChartKialoTree(CHART, "Round")
    const a1 = root.children.find((c) => c.id === "a1")!
    const perm = a1.children.find((c) => c.id === "n1")
    expect(perm?.stance).toBe("con")
    expect(perm?.parentId).toBe("a1")
    expect(root.children.some((c) => c.id === "n1")).toBe(false)
  })

  it("falls back to Round when the thesis label is blank", () => {
    const root = buildFlowChartKialoTree({ ...CHART, summary: undefined }, "  ")
    expect(root.label).toBe("Round")
  })
})

describe("flowChartKialoPath and impact", () => {
  it("walks from the thesis to the focused claim", () => {
    const root = buildFlowChartKialoTree(CHART, "Round")
    const path = flowChartKialoPath(root, "a1w")
    expect(path.map((n) => n.id)).toEqual([FLOW_CHART_KIALO_ROOT_ID, "a1", "a1w"])
  })

  it("falls back to the root for an unknown id", () => {
    const root = buildFlowChartKialoTree(CHART, "Round")
    expect(flowChartKialoPath(root, "missing").map((n) => n.id)).toEqual([FLOW_CHART_KIALO_ROOT_ID])
  })

  it("scores impact from descendant count", () => {
    const root = buildFlowChartKialoTree(CHART, "Round")
    const treeSize = 1 + countFlowChartKialoDescendants(root)
    const a1 = root.children.find((c) => c.id === "a1")!
    expect(flowChartKialoImpact(a1, treeSize)).toBeGreaterThan(0)
    expect(flowChartKialoImpact(root, treeSize)).toBe(1)
  })
})
