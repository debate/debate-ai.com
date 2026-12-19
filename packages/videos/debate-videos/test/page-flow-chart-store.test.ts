/** @vitest-environment jsdom */
/**
 * @fileoverview The synced store of the docs pages' flow charts: one record
 * per page, newest first, capped, malformed records skipped, and a chart left
 * under the old per-page key moved in on first read.
 */

import { beforeEach, describe, expect, it } from "vite-plus/test"
import type { DebateFlowChart } from "../src/lib/debate-flow-chart"
import { serializeFlowChart } from "../src/state/flowChartStore"
import {
  LEGACY_PAGE_FLOW_CHART_KEY_PREFIX,
  MAX_SAVED_PAGE_FLOW_CHARTS,
  PAGE_FLOW_CHART_STORE_KEY,
  readSavedPageFlowChart,
  readSavedPageFlowChartRecords,
  savePageFlowChart,
} from "../src/state/pageFlowChartStore"

const CHART: DebateFlowChart = {
  summary: "The alt solves.",
  nodes: [
    { id: "a1", side: "aff", label: "Cap causes war", explanation: "The link.", speech: "§1" },
    { id: "n1", side: "neg", label: "Perm", explanation: "Do both.", speech: "§2" },
  ],
  links: [{ source: "n1", target: "a1", kind: "answers" }],
}
const SECTIONS = [
  { label: "§1", heading: "Intro" },
  { label: "§2", heading: "The link" },
]

beforeEach(() => {
  window.localStorage.clear()
})

describe("pageFlowChartStore", () => {
  it("saves a chart under its page key and reads it back unchanged", () => {
    savePageFlowChart("/docs/cap", { chart: CHART, sections: SECTIONS }, 100)
    expect(readSavedPageFlowChartRecords()).toEqual([
      { pageKey: "/docs/cap", chart: serializeFlowChart(CHART), sections: SECTIONS, savedAt: 100 },
    ])
    expect(readSavedPageFlowChart("/docs/cap")).toEqual({ chart: CHART, sections: SECTIONS })
    expect(readSavedPageFlowChart("/docs/other")).toBeNull()
  })

  it("replaces a page's earlier chart and keeps the newest first", () => {
    savePageFlowChart("/docs/a", { chart: CHART, sections: SECTIONS }, 100)
    savePageFlowChart("/docs/b", { chart: CHART, sections: SECTIONS }, 200)
    savePageFlowChart("/docs/a", { chart: { ...CHART, summary: "Perm solves." }, sections: [] }, 300)
    expect(readSavedPageFlowChartRecords().map((r) => [r.pageKey, r.savedAt])).toEqual([
      ["/docs/a", 300],
      ["/docs/b", 200],
    ])
    expect(readSavedPageFlowChart("/docs/a")).toEqual({ chart: { ...CHART, summary: "Perm solves." }, sections: [] })
  })

  it(`keeps only the ${MAX_SAVED_PAGE_FLOW_CHARTS} most recently saved pages`, () => {
    for (let i = 0; i <= MAX_SAVED_PAGE_FLOW_CHARTS; i++) {
      savePageFlowChart(`/docs/p${i}`, { chart: CHART, sections: [] }, i)
    }
    const keys = readSavedPageFlowChartRecords().map((r) => r.pageKey)
    expect(keys).toHaveLength(MAX_SAVED_PAGE_FLOW_CHARTS)
    expect(keys[0]).toBe(`/docs/p${MAX_SAVED_PAGE_FLOW_CHARTS}`)
    expect(keys).not.toContain("/docs/p0")
  })

  it("skips malformed records, drops bad sections and keeps one record per page", () => {
    window.localStorage.setItem(
      PAGE_FLOW_CHART_STORE_KEY,
      JSON.stringify([
        null,
        { pageKey: "", chart: "{}", savedAt: 1 },
        { pageKey: "/docs/x", chart: 5, savedAt: 1 },
        { pageKey: "/docs/x", chart: serializeFlowChart(CHART), savedAt: Number.NaN },
        { pageKey: "/docs/x", chart: serializeFlowChart(CHART), sections: [{ label: "§1", heading: "Intro" }, { label: 2 }, "§3"], savedAt: 50 },
        { pageKey: "/docs/x", chart: serializeFlowChart(CHART), sections: "nope", savedAt: 10 },
        { pageKey: "/docs/y", chart: serializeFlowChart(CHART), savedAt: 20 },
      ]),
    )
    expect(readSavedPageFlowChartRecords()).toEqual([
      { pageKey: "/docs/x", chart: serializeFlowChart(CHART), sections: [{ label: "§1", heading: "Intro" }], savedAt: 50 },
      { pageKey: "/docs/y", chart: serializeFlowChart(CHART), sections: [], savedAt: 20 },
    ])
  })

  it("reads an unparseable store or chart as nothing saved", () => {
    window.localStorage.setItem(PAGE_FLOW_CHART_STORE_KEY, "{not json")
    expect(readSavedPageFlowChartRecords()).toEqual([])
    window.localStorage.setItem(
      PAGE_FLOW_CHART_STORE_KEY,
      JSON.stringify([{ pageKey: "/docs/cap", chart: "garbage", sections: [], savedAt: 1 }]),
    )
    expect(readSavedPageFlowChart("/docs/cap")).toBeNull()
  })

  it("moves a chart from the old per-page key into the store", () => {
    const legacy = JSON.stringify({ chart: JSON.parse(serializeFlowChart(CHART)), sections: SECTIONS })
    window.localStorage.setItem(LEGACY_PAGE_FLOW_CHART_KEY_PREFIX + "/docs/cap", legacy)

    expect(readSavedPageFlowChart("/docs/cap", 42)).toEqual({ chart: CHART, sections: SECTIONS })
    expect(window.localStorage.getItem(LEGACY_PAGE_FLOW_CHART_KEY_PREFIX + "/docs/cap")).toBeNull()
    expect(readSavedPageFlowChartRecords()).toEqual([
      { pageKey: "/docs/cap", chart: serializeFlowChart(CHART), sections: SECTIONS, savedAt: 42 },
    ])
  })

  it("removes an unreadable chart under the old key without storing it", () => {
    window.localStorage.setItem(LEGACY_PAGE_FLOW_CHART_KEY_PREFIX + "/docs/cap", "{broken")
    expect(readSavedPageFlowChart("/docs/cap")).toBeNull()
    expect(window.localStorage.getItem(LEGACY_PAGE_FLOW_CHART_KEY_PREFIX + "/docs/cap")).toBeNull()
    expect(readSavedPageFlowChartRecords()).toEqual([])
  })

  it("leaves the reader's edited prompt alone", () => {
    window.localStorage.setItem(LEGACY_PAGE_FLOW_CHART_KEY_PREFIX + "instructions", "Only the K")
    savePageFlowChart("/docs/cap", { chart: CHART, sections: [] }, 1)
    expect(window.localStorage.getItem(LEGACY_PAGE_FLOW_CHART_KEY_PREFIX + "instructions")).toBe("Only the K")
  })
})
