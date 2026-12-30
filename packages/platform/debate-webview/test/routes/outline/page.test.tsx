import { describe, expect, it, vi } from "vite-plus/test"
import { renderToStaticMarkup } from "react-dom/server"

vi.mock("@debate-ai/practice-rounds", () => ({
  ArgumentTreePanel: () => <section data-testid="argument-tree-panel" />,
}))

import OutlinePage from "../../../src/routes/outline/page"

describe("/outline", () => {
  it("mounts the Argument Tree Outline panel without an Other round tools row", () => {
    const html = renderToStaticMarkup(<OutlinePage />)
    expect(html).toContain('data-testid="argument-tree-panel"')
    expect(html).toContain('href="/debate"')
    expect(html).not.toContain("Other round tools")
    expect(html).not.toContain("Rebuttal Redos")
    expect(html).not.toContain("AI Coach Mode")
  })
})
