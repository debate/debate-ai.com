import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vite-plus/test"

import { currentHref, navigate } from "../../src/host/history"
import { usePathname, useSearchParams } from "../../src/next/navigation"

describe("history without a window", () => {
  it("reads the root and ignores navigation", () => {
    expect(currentHref()).toBe("/")
    expect(() => navigate("/x")).not.toThrow()
  })

  it("renders the server snapshot of the path readers", () => {
    function Probe() {
      return (
        <span>
          {usePathname()}|{useSearchParams().toString()}
        </span>
      )
    }
    expect(renderToStaticMarkup(<Probe />)).toBe("<span>/|</span>")
  })
})
