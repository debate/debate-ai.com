/** @vitest-environment jsdom */
/**
 * @fileoverview The synced store of the watch page's flow charts: one record
 * per video, newest first, capped, and a chart left under the old per-video
 * key moved in on first read.
 */

import { beforeEach, describe, expect, it } from "vite-plus/test"
import type { DebateFlowChart } from "../src/lib/debate-flow-chart"
import {
  FLOW_CHART_STORE_KEY,
  LEGACY_FLOW_CHART_KEY_PREFIX,
  MAX_SAVED_FLOW_CHARTS,
  readSavedFlowChart,
  readSavedFlowChartRecords,
  saveFlowChart,
  serializeFlowChart,
} from "../src/state/flowChartStore"

const CHART: DebateFlowChart = {
  summary: "Neg wins.",
  nodes: [
    { id: "a1", side: "aff", label: "Cap bad", explanation: "War.", speech: "1AC" },
    { id: "n1", side: "neg", label: "Perm", explanation: "Both.", speech: "1NC" },
  ],
  links: [{ source: "n1", target: "a1", kind: "answers" }],
}

beforeEach(() => {
  window.localStorage.clear()
})

describe("flowChartStore", () => {
  it("saves a chart under its video id and reads it back unchanged", () => {
    saveFlowChart("vid1", CHART, 100)
    expect(readSavedFlowChartRecords()).toEqual([{ videoId: "vid1", chart: serializeFlowChart(CHART), savedAt: 100 }])
    expect(readSavedFlowChart("vid1")).toEqual(CHART)
    expect(readSavedFlowChart("other")).toBeNull()
  })

  it("replaces a video's earlier chart and keeps the newest first", () => {
    saveFlowChart("vid1", CHART, 100)
    saveFlowChart("vid2", CHART, 200)
    saveFlowChart("vid1", { ...CHART, summary: "Aff wins." }, 300)
    expect(readSavedFlowChartRecords().map((r) => [r.videoId, r.savedAt])).toEqual([
      ["vid1", 300],
      ["vid2", 200],
    ])
    expect(readSavedFlowChart("vid1")?.summary).toBe("Aff wins.")
  })

  it(`keeps only the ${MAX_SAVED_FLOW_CHARTS} most recently saved videos`, () => {
    for (let i = 0; i <= MAX_SAVED_FLOW_CHARTS; i++) saveFlowChart(`vid${i}`, CHART, i)
    const ids = readSavedFlowChartRecords().map((r) => r.videoId)
    expect(ids).toHaveLength(MAX_SAVED_FLOW_CHARTS)
    expect(ids[0]).toBe(`vid${MAX_SAVED_FLOW_CHARTS}`)
    expect(ids).not.toContain("vid0")
  })

  it("moves a chart from the old per-video key into the store", () => {
    window.localStorage.setItem(LEGACY_FLOW_CHART_KEY_PREFIX + "vid1", serializeFlowChart(CHART))
    expect(readSavedFlowChart("vid1", 500)).toEqual(CHART)
    expect(window.localStorage.getItem(LEGACY_FLOW_CHART_KEY_PREFIX + "vid1")).toBeNull()
    expect(readSavedFlowChartRecords()).toEqual([{ videoId: "vid1", chart: serializeFlowChart(CHART), savedAt: 500 }])
  })

  it("drops an unreadable old chart instead of moving it", () => {
    window.localStorage.setItem(LEGACY_FLOW_CHART_KEY_PREFIX + "vid1", "not json")
    expect(readSavedFlowChart("vid1")).toBeNull()
    expect(window.localStorage.getItem(LEGACY_FLOW_CHART_KEY_PREFIX + "vid1")).toBeNull()
    expect(readSavedFlowChartRecords()).toEqual([])
  })

  it("prefers the store over a leftover old key, and removes the old key on save", () => {
    window.localStorage.setItem(LEGACY_FLOW_CHART_KEY_PREFIX + "vid1", serializeFlowChart({ ...CHART, summary: "Old." }))
    saveFlowChart("vid1", CHART, 100)
    expect(window.localStorage.getItem(LEGACY_FLOW_CHART_KEY_PREFIX + "vid1")).toBeNull()
    expect(readSavedFlowChart("vid1")?.summary).toBe("Neg wins.")
  })

  it("skips malformed and duplicate records written by another version or device", () => {
    window.localStorage.setItem(
      FLOW_CHART_STORE_KEY,
      JSON.stringify([
        { videoId: "vid1", chart: serializeFlowChart(CHART), savedAt: 100 },
        { videoId: "vid1", chart: serializeFlowChart({ ...CHART, summary: "Older." }), savedAt: 50 },
        { videoId: "", chart: "{}", savedAt: 1 },
        { videoId: "vid2", chart: 42, savedAt: 1 },
        "junk",
      ]),
    )
    expect(readSavedFlowChartRecords().map((r) => r.videoId)).toEqual(["vid1"])
    expect(readSavedFlowChart("vid1")?.summary).toBe("Neg wins.")
  })

  it("reads as empty when the store isn't an array", () => {
    window.localStorage.setItem(FLOW_CHART_STORE_KEY, "{\"videoId\":\"vid1\"}")
    expect(readSavedFlowChartRecords()).toEqual([])
  })
})
