import { describe, expect, it } from "vitest"
import {
  DOC_METRIC_AVERAGES,
  metricBarRatio,
  metricBarTone,
} from "../lib/fumadocs/page-metric-averages"

describe("metricBarRatio", () => {
  it("is full at the average and capped above it", () => {
    expect(metricBarRatio(100, 100)).toBe(1)
    expect(metricBarRatio(200, 100)).toBe(1)
    expect(metricBarRatio(50, 100)).toBe(0.5)
  })

  it("is zero for empty values or averages", () => {
    expect(metricBarRatio(0, 100)).toBe(0)
    expect(metricBarRatio(10, 0)).toBe(0)
  })
})

describe("metricBarTone", () => {
  it("is grey for small bars, green for large, orange at full", () => {
    expect(metricBarTone(0.2)).toBe("small")
    expect(metricBarTone(0.49)).toBe("small")
    expect(metricBarTone(0.5)).toBe("large-green")
    expect(metricBarTone(0.99)).toBe("large-green")
    expect(metricBarTone(1)).toBe("large-orange")
  })
})

describe("DOC_METRIC_AVERAGES", () => {
  it("has a positive average for every Doc Metrics bar", () => {
    for (const value of Object.values(DOC_METRIC_AVERAGES)) {
      expect(value).toBeGreaterThan(0)
    }
  })
})
