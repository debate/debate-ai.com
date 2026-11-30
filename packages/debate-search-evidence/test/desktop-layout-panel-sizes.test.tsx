/**
 * @fileoverview The desktop panes open at percentage widths, never pixels.
 *
 * The regression this pins: react-resizable-panels v4 reads a bare number as
 * pixels, so `defaultSize={20} minSize={10}` made the results, card and AI
 * panes 20px wide with a 10px floor. The page loaded with its text wrapping one
 * character per line. Panel sizes are percentages, and a bare number handed to
 * `ResizablePanel` is now converted instead of passed through as pixels.
 */

import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
  toPercentSize,
} from "../src/ui/primitives/resizable"
import { DESKTOP_PANEL_SIZES } from "../src/layout/DesktopLayout"

/** Every size in the table, flattened to its strings. */
function allSizes(): string[] {
  return Object.values(DESKTOP_PANEL_SIZES).flatMap((panel) => Object.values(panel))
}

describe("toPercentSize", () => {
  it("reads a bare number as a percentage, not pixels", () => {
    expect(toPercentSize(20)).toBe("20%")
    expect(toPercentSize(0)).toBe("0%")
  })

  it("leaves explicit units, and an unset size, alone", () => {
    expect(toPercentSize("240px")).toBe("240px")
    expect(toPercentSize("30%")).toBe("30%")
    expect(toPercentSize(undefined)).toBeUndefined()
  })
})

describe("DESKTOP_PANEL_SIZES", () => {
  it("states every size as a percentage string", () => {
    for (const size of allSizes()) expect(size).toMatch(/^\d+(\.\d+)?%$/)
  })

  it("gives each pane a readable floor and a default above it", () => {
    for (const panel of Object.values(DESKTOP_PANEL_SIZES)) {
      const min = parseFloat(panel.minSize)
      expect(min).toBeGreaterThanOrEqual(15)
      expect(parseFloat(panel.defaultSize)).toBeGreaterThanOrEqual(min)
      expect(parseFloat(panel.defaultSize)).toBeLessThanOrEqual(parseFloat(panel.maxSize))
    }
  })

  it("fills the whole group at its default layout, with and without the AI pane", () => {
    const { results, card, ai } = DESKTOP_PANEL_SIZES
    const sum = (...sizes: string[]) => sizes.reduce((total, s) => total + parseFloat(s), 0)
    expect(sum(results.defaultSize, card.defaultSize, ai.defaultSize)).toBe(100)
    expect(sum(results.defaultSize, card.collapsedDefaultSize)).toBe(100)
  })
})

describe("ResizablePanel", () => {
  /** The `flex-basis` of each rendered panel, in document order. */
  function basisOf(markup: string): string[] {
    return [...markup.matchAll(/data-slot="resizable-panel"[^>]*style="[^"]*flex-basis:\s*([^;"]+)/g)].map(
      (match) => match[1],
    )
  }

  it("renders numeric sizes as percentages of the group rather than pixels", () => {
    const markup = renderToStaticMarkup(
      <ResizablePanelGroup orientation="horizontal">
        <ResizablePanel defaultSize={20} minSize={10}>a</ResizablePanel>
        <ResizableHandle />
        <ResizablePanel defaultSize={80} minSize={20}>b</ResizablePanel>
      </ResizablePanelGroup>,
    )
    expect(basisOf(markup)).toEqual(["20%", "80%"])
  })

  it("lets a panel shrink below its content so long text cannot widen it", () => {
    const markup = renderToStaticMarkup(
      <ResizablePanelGroup orientation="horizontal">
        <ResizablePanel defaultSize="50%">a</ResizablePanel>
        <ResizablePanel defaultSize="50%">b</ResizablePanel>
      </ResizablePanelGroup>,
    )
    expect(markup).toContain("min-w-0")
  })
})
