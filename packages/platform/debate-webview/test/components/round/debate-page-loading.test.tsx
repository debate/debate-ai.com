import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vite-plus/test"

vi.mock("../../../src/ui/loaders/LoadingAnimation", () => ({
  LoadingAnimation: () => <i data-loading-animation />,
}))

import { DebatePageLoading } from "../../../src/components/round/DebatePageLoading"

describe("DebatePageLoading", () => {
  it("centers a random loading animation on a full-viewport status region", () => {
    const html = renderToStaticMarkup(<DebatePageLoading />)
    expect(html).toContain('data-testid="debate-page-loading"')
    expect(html).toContain('aria-label="Loading debate workspace"')
    expect(html).toContain("data-loading-animation")
    expect(html).toContain("items-center")
    expect(html).toContain("justify-center")
  })
})
