import { describe, expect, it } from "vite-plus/test"
import { renderToStaticMarkup } from "react-dom/server"

import AboutPage from "../../../src/routes/about/page"

const REPO = "https://github.com/debate/debate-ai.com"

describe("About page", () => {
  const html = renderToStaticMarkup(<AboutPage />)

  it("keeps the founding blurb and open-source GitHub invite", () => {
    expect(html).toContain("About Debate AI")
    expect(html).toContain(
      "Debate AI was founded by former competitive debaters and AI technology researchers",
    )
    expect(html).toContain(`href="${REPO}"`)
    expect(html).toContain("GitHub")
    expect(html).toContain("decentralized brain for the debate community")
  })

  it("expands into purpose, mission and values sections", () => {
    expect(html).toContain(">Purpose</h2>")
    expect(html).toContain(">Mission</h2>")
    expect(html).toContain(">Values</h2>")
    expect(html).toContain("Open by default.")
    expect(html).toContain("Community over gatekeeping.")
    expect(html).toContain("Evidence you can verify.")
    expect(html).toContain("Privacy for minors.")
    expect(html).toContain("Crowdsourced improvement.")
  })

  it("links the logo home and keeps the compact legal-style layout", () => {
    expect(html).toContain('href="/"')
    expect(html).toContain('aria-label="Debate AI home"')
    expect(html).toContain("max-w-2xl")
  })
})
