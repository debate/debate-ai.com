// @vitest-environment jsdom
/**
 * @fileoverview The school's Wikipedia link beside its website globe:
 * which icon and link text each school gets, that unknown schools get nothing,
 * and that the tooltip shows on focus.
 */

import { afterEach, describe, expect, it } from "vite-plus/test"
import { act } from "react"
import { SchoolWikipediaLink } from "../src/leaderboard/SchoolWikipediaLink"
import { mount, type Mounted } from "./helpers/mount"

;(globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
}

let view: Mounted | null = null
afterEach(async () => {
  await view?.unmount()
  view = null
  document.body.innerHTML = ""
})

const wiki = (root: ParentNode) => root.querySelector<HTMLElement>("[data-school-wikipedia]")

describe("SchoolWikipediaLink", () => {
  it("is an en.wikipedia.org link that opens the school's search page in a new tab", async () => {
    view = await mount(
      <SchoolWikipediaLink
        school="Strake Jesuit College Prep"
        url="https://en.wikipedia.org/w/index.php?search=Strake%20Jesuit%20College%20Prep"
      />,
    )
    const a = view.container.querySelector<HTMLAnchorElement>("a[data-school-wikipedia]")!
    expect(a.href).toBe("https://en.wikipedia.org/w/index.php?search=Strake%20Jesuit%20College%20Prep")
    expect(a.target).toBe("_blank")
    expect(a.rel).toBe("noopener noreferrer")
    expect(a.getAttribute("aria-label")).toBe("Explore Wikipedia for Strake Jesuit College Prep (en.wikipedia.org)")
    expect(a.querySelector("svg")?.getAttribute("class")).toContain("lucide-book-open")
    expect(a.textContent).toBe("en.wikipedia.org")
  })

  it("can be just the icon", async () => {
    view = await mount(<SchoolWikipediaLink school="Montgomery Bell" url="https://en.wikipedia.org/w/index.php?search=Montgomery%20Bell" iconOnly />)
    const a = view.container.querySelector("a")!
    expect(a.textContent).toBe("")
    expect(a.getAttribute("aria-label")).toContain("Montgomery Bell")
    expect(a.querySelector("svg")?.getAttribute("class")).toContain("lucide-book-open")
  })

  it("shows its tooltip on focus", async () => {
    view = await mount(<SchoolWikipediaLink school="Greenhill" url="https://en.wikipedia.org/w/index.php?search=Greenhill" iconOnly />)
    await act(async () => {
      view!.container.querySelector("a")!.focus()
    })
    expect(document.body.textContent).toContain("Explore Wikipedia for Greenhill (en.wikipedia.org)")
  })

  it("renders nothing without a Wikipedia URL", async () => {
    view = await mount(<SchoolWikipediaLink school="Bellaire" url={null} />)
    expect(view.container.innerHTML).toBe("")
  })
})
