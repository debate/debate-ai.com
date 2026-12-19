/** @vitest-environment jsdom */
/**
 * @fileoverview Kialo-style claim tree (flow-chart variant 1): minimap
 * toggles, ancestor stack, focused claim, and Pros / Cons navigation.
 */

import { describe, expect, it } from "vite-plus/test"
import type { DebateFlowChart } from "../src/lib/debate-flow-chart"
import { FLOW_CHART_KIALO_ROOT_ID } from "../src/lib/flow-chart-kialo"
import { KialoFlowChartView } from "../src/components/videos/watch/flow-chart/KialoFlowChartView"

const { click, mount } = await import("./helpers/mount")

const CHART: DebateFlowChart = {
  summary: "Aff wins on the link.",
  nodes: [
    { id: "a1", side: "aff", label: "Cap bad", explanation: "It causes war.", speech: "1AC" },
    { id: "a1w", side: "aff", label: "Scarcity", explanation: "Warrant text.", speech: "1AC", parent: "a1" },
    { id: "n1", side: "neg", label: "Perm", explanation: "Do both.", speech: "1NC" },
  ],
  links: [{ source: "n1", target: "a1", kind: "answers", label: "do both" }],
}

const button = (root: ParentNode, text: string) =>
  [...root.querySelectorAll("button")].find((b) => b.textContent?.includes(text)) as HTMLButtonElement

describe("KialoFlowChartView", () => {
  it("shows the thesis, tree minimap, and Pros / Cons of the root", async () => {
    const mounted = await mount(<KialoFlowChartView chart={CHART} />)
    const text = mounted.container.textContent ?? ""
    expect(text).toContain("Aff wins on the link.")
    expect(mounted.container.querySelector('[data-testid="kialo-minimap-tree"]')).not.toBeNull()
    expect(mounted.container.querySelector('[data-testid="kialo-column-pro"]')?.textContent).toContain("Cap bad")
    expect(mounted.container.querySelector('[data-testid="kialo-column-con"]')?.textContent).toMatch(/No opposing|Perm/)
    await mounted.unmount()
  })

  it("switches the minimap to sunburst", async () => {
    const mounted = await mount(<KialoFlowChartView chart={CHART} />)
    await click(button(mounted.container, "Sunburst"))
    expect(mounted.container.querySelector('[data-testid="kialo-minimap-sunburst"]')).not.toBeNull()
    expect(mounted.container.querySelector('[data-testid="kialo-minimap-tree"]')).toBeNull()
    await mounted.unmount()
  })

  it("focuses a Pro claim and shows its warrants and answering Cons", async () => {
    const mounted = await mount(<KialoFlowChartView chart={CHART} sideNames={{ aff: "PRO", neg: "CON" }} />)
    await click(mounted.container.querySelector('[data-testid="kialo-claim-a1"]') as HTMLButtonElement)

    const focused = mounted.container.querySelector('[data-testid="kialo-focused-claim"]')
    expect(focused?.textContent).toContain("Cap bad")
    expect(focused?.textContent).toContain("PRO")
    expect(focused?.textContent).toContain("It causes war.")

    expect(mounted.container.querySelector('[data-testid="kialo-ancestors"]')?.textContent).toContain(
      "Aff wins on the link.",
    )
    expect(mounted.container.querySelector('[data-testid="kialo-column-pro"]')?.textContent).toContain("Scarcity")
    expect(mounted.container.querySelector('[data-testid="kialo-column-con"]')?.textContent).toContain("Perm")
    expect(mounted.container.querySelector('[data-testid="kialo-children-a1w"]')).toBeNull()
    await mounted.unmount()
  })

  it("walks back up via the parent control", async () => {
    const mounted = await mount(<KialoFlowChartView chart={CHART} />)
    await click(mounted.container.querySelector('[data-testid="kialo-claim-a1"]') as HTMLButtonElement)
    await click(mounted.container.querySelector('[data-testid="kialo-go-up"]') as HTMLButtonElement)
    expect(mounted.container.querySelector('[data-testid="kialo-focused-claim"]')?.textContent).toContain(
      "Aff wins on the link.",
    )
    await mounted.unmount()
  })

  it("renders a clickable minimap node for every claim", async () => {
    const mounted = await mount(<KialoFlowChartView chart={CHART} />)
    expect(mounted.container.querySelector(`[data-testid="kialo-minimap-node-${FLOW_CHART_KIALO_ROOT_ID}"]`)).not.toBeNull()
    expect(mounted.container.querySelector('[data-testid="kialo-minimap-node-a1"]')).not.toBeNull()
    expect(mounted.container.querySelector('[data-testid="kialo-minimap-node-n1"]')).not.toBeNull()
    await mounted.unmount()
  })
})
