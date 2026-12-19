/**
 * @fileoverview Legends list header info control: short label stays visible;
 * full title + blurb open from the CircleHelp button.
 */

// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { renderToStaticMarkup } from "react-dom/server"
import { LegendsListInfo } from "../src/leaderboard/LegendsListInfo"
import { flush, mount, type Mounted } from "./helpers/mount"

describe("LegendsListInfo", () => {
  it("renders an accessible help button with the full title in its label", () => {
    const html = renderToStaticMarkup(
      <LegendsListInfo title="All seasons: NDT points" description="Every NDT team since 1947." />,
    )
    expect(html).toContain('aria-label="About All seasons: NDT points"')
    expect(html).toContain('type="button"')
    expect(html).not.toContain("Every NDT team since 1947")
  })

  let view: Mounted | null = null
  beforeEach(() => {
    // Radix tooltip positioning needs ResizeObserver in jsdom.
    class FakeResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    vi.stubGlobal("ResizeObserver", FakeResizeObserver)
  })
  afterEach(async () => {
    await view?.unmount()
    view = null
    vi.unstubAllGlobals()
  })

  it("shows the title and description in the tooltip when focused", async () => {
    view = await mount(
      <LegendsListInfo title="All seasons: NDT points" description="Every NDT team and school since 1947." />,
    )
    const button = view.container.querySelector(
      'button[aria-label="About All seasons: NDT points"]',
    ) as HTMLButtonElement
    expect(button).not.toBeNull()
    await flush(() => {
      button.focus()
    })
    await flush()
    const tip = [...document.querySelectorAll("[data-slot=tooltip-content]")].find((el) =>
      el.textContent?.includes("All seasons: NDT points"),
    )
    expect(tip?.textContent).toContain("All seasons: NDT points")
    expect(tip?.textContent).toContain("Every NDT team and school since 1947")
  })
})