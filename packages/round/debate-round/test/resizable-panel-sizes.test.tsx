/**
 * @fileoverview The `/debate` panes open at percentage widths, never pixels.
 *
 * The regression this pins: react-resizable-panels v4 reads a bare number as
 * pixels, so `defaultSize={20} minSize={8}` made the round sidebar and main
 * column a few dozen pixels wide. Nested under the app shell's resizable
 * group that layout thrashed until the tab froze. Panel sizes are percentages,
 * and a bare number handed to `ResizablePanel` is now converted instead of
 * passed through as pixels — same fix as the cards desktop layout.
 */

import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vite-plus/test"

import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
  toPercentSize,
} from "../src/ui/primitives/resizable"

describe("toPercentSize", () => {
  it("reads a bare number as a percentage, not pixels", () => {
    expect(toPercentSize(20)).toBe("20%")
    expect(toPercentSize(80)).toBe("80%")
    expect(toPercentSize(0)).toBe("0%")
  })

  it("leaves explicit units, and an unset size, alone", () => {
    expect(toPercentSize("240px")).toBe("240px")
    expect(toPercentSize("30%")).toBe("30%")
    expect(toPercentSize(undefined)).toBeUndefined()
  })
})

describe("ResizablePanel", () => {
  /** The `flex-basis` of each rendered panel, in document order. */
  function basisOf(markup: string): string[] {
    return [...markup.matchAll(/data-slot="resizable-panel"[^>]*style="[^"]*flex-basis:\s*([^;"]+)/g)].map(
      (match) => match[1],
    )
  }

  it("renders the /debate sidebar|main numeric sizes as percentages of the group", () => {
    const markup = renderToStaticMarkup(
      <ResizablePanelGroup orientation="horizontal">
        <ResizablePanel defaultSize={20} minSize={8}>
          sidebar
        </ResizablePanel>
        <ResizableHandle withHandle />
        <ResizablePanel defaultSize={80}>main</ResizablePanel>
      </ResizablePanelGroup>,
    )
    expect(basisOf(markup)).toEqual(["20%", "80%"])
  })

  it("renders the flow|speech-doc numeric sizes as percentages too", () => {
    const markup = renderToStaticMarkup(
      <ResizablePanelGroup orientation="horizontal">
        <ResizablePanel defaultSize={60} minSize={30}>
          flow
        </ResizablePanel>
        <ResizableHandle withHandle />
        <ResizablePanel defaultSize={40} minSize={20}>
          speech
        </ResizablePanel>
      </ResizablePanelGroup>,
    )
    expect(basisOf(markup)).toEqual(["60%", "40%"])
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
