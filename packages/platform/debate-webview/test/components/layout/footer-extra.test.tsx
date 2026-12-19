import { renderToStaticMarkup } from "react-dom/server"
import type { LucideIcon } from "lucide-react"
import { describe, expect, it } from "vite-plus/test"

import Footer from "../../../src/components/layout/footer/Footer"

const Github = (() => <i data-icon="" />) as unknown as LucideIcon

describe("Footer", () => {
  it("renders an empty grid with the default background", () => {
    const html = renderToStaticMarkup(<Footer />)
    expect(html).toContain("bg-black/40")
    expect(html).not.toContain("<a")
  })

  it("opens external links in a new tab and keeps internal links in-app", () => {
    const html = renderToStaticMarkup(
      <Footer
        optionBackgroundColor="bg-red-500"
        listFooterLinks={[
          { url: "https://example.com/x", text: "Example", icon: Github },
          { url: "/about", text: "About", icon: Github },
          { url: "/plain", text: "Plain" },
        ]}
      />,
    )
    expect(html).toContain("bg-red-500")
    expect(html).toMatch(/<a[^>]*href="https:\/\/example.com\/x"[^>]*target="_blank"[^>]*rel="noopener noreferrer"/)
    expect(html).toMatch(/<a[^>]*href="\/about"/)
    expect(html).not.toMatch(/href="\/about"[^>]*target=/)
    expect(html.match(/data-icon/g)).toHaveLength(2)
  })

  it("hides the icons when optionShowIcons is off", () => {
    const html = renderToStaticMarkup(
      <Footer optionShowIcons={false} listFooterLinks={[{ url: "/about", text: "About", icon: Github }]} />,
    )
    expect(html).not.toContain("data-icon")
    expect(html).toContain("About")
  })
})
