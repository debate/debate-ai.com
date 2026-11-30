/** @vitest-environment jsdom */
import { act } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { cleanup, mount } from "../../helpers/dom"
import { ALL_TOOLS } from "../../../src/routes/tools/tool-groups"

const favorites = vi.hoisted(() => ({
  state: { favorites: [] as string[], loaded: true },
  pruneUnknown: vi.fn(),
}))
const recent = vi.hoisted(() => ({ list: [] as string[], recordVisit: vi.fn() }))

vi.mock("../../../src/lib/hooks/useFavoriteTools", () => ({
  useFavoriteTools: () => ({ ...favorites.state, pruneUnknown: favorites.pruneUnknown }),
}))
vi.mock("../../../src/lib/hooks/useRecentTools", () => ({
  useRecentTools: () => ({ recent: recent.list, recordVisit: recent.recordVisit }),
}))
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: unknown; children?: React.ReactNode } & Record<string, unknown>) => (
    <a href={typeof href === "string" ? href : "/object"} {...rest}>
      {children}
    </a>
  ),
}))

import { FavoritesController } from "../../../src/components/tools/favorites/FavoritesController"
import { RecentlyOpenedTools } from "../../../src/components/tools/favorites/RecentlyOpenedTools"
import { RecordVisitLink } from "../../../src/components/tools/favorites/RecordVisitLink"

const [first, second] = ALL_TOOLS

function seedSection(hrefs: string[]) {
  const section = document.createElement("section")
  section.setAttribute("data-favorites-section", "")
  for (const href of hrefs) {
    const chip = document.createElement("a")
    chip.setAttribute("data-tool-href", href)
    chip.hidden = true
    section.appendChild(chip)
  }
  document.body.appendChild(section)
  return section
}

const blockNavigation = (event: Event) => event.preventDefault()

beforeEach(() => {
  document.addEventListener("click", blockNavigation)
  favorites.state = { favorites: [], loaded: true }
  favorites.pruneUnknown.mockClear()
  recent.list = []
  recent.recordVisit.mockClear()
})
afterEach(() => {
  document.removeEventListener("click", blockNavigation)
  cleanup()
})

describe("FavoritesController", () => {
  it("renders nothing", () => {
    expect(renderToStaticMarkup(<FavoritesController />)).toBe("")
  })

  it("prunes unknown favorites against the catalog once loaded", () => {
    mount(<FavoritesController />)
    expect(favorites.pruneUnknown).toHaveBeenCalledWith(ALL_TOOLS.map((tool) => tool.href))
  })

  it("does not prune or touch the DOM before favorites have loaded", () => {
    favorites.state = { favorites: [first.href], loaded: false }
    const section = seedSection([first.href])
    mount(<FavoritesController />)
    expect(favorites.pruneUnknown).not.toHaveBeenCalled()
    expect(section.hidden).toBe(false)
    expect((section.firstElementChild as HTMLElement).hidden).toBe(true)
  })

  it("does nothing when the page has no favorites section", () => {
    favorites.state = { favorites: [first.href], loaded: true }
    expect(() => mount(<FavoritesController />)).not.toThrow()
  })

  it("shows the chips that match a favorite and hides the rest", () => {
    favorites.state = { favorites: [second.href], loaded: true }
    const section = seedSection([first.href, second.href])
    mount(<FavoritesController />)
    const [a, b] = Array.from(section.children) as HTMLElement[]
    expect(a.hidden).toBe(true)
    expect(b.hidden).toBe(false)
    expect(section.hidden).toBe(false)
  })

  it("hides the whole strip when there are no favorites", () => {
    const section = seedSection([first.href])
    mount(<FavoritesController />)
    expect(section.hidden).toBe(true)
  })
})

describe("RecentlyOpenedTools", () => {
  it("renders nothing without recent tools", () => {
    expect(renderToStaticMarkup(<RecentlyOpenedTools />)).toBe("")
  })

  it("renders nothing when every recorded tool left the catalog", () => {
    recent.list = ["/tools/removed-tool"]
    expect(renderToStaticMarkup(<RecentlyOpenedTools />)).toBe("")
  })

  it("lists the recent tools that still exist", () => {
    recent.list = [second.href, "/tools/removed-tool", first.href]
    const html = renderToStaticMarkup(<RecentlyOpenedTools />)
    expect(html).toContain("Recently opened")
    expect(html).toContain(`href="${second.href}"`)
    expect(html).toContain(first.label)
    expect(html).not.toContain("removed-tool")
  })
})

describe("RecordVisitLink", () => {
  it("records string hrefs and still runs the caller's onClick", () => {
    const onClick = vi.fn()
    const { container } = mount(
      <RecordVisitLink href="/tools/a" onClick={onClick}>
        go
      </RecordVisitLink>,
    )
    act(() => container.querySelector("a")!.click())
    expect(onClick).toHaveBeenCalledTimes(1)
    expect(recent.recordVisit).toHaveBeenCalledWith("/tools/a")
  })

  it("records without a caller onClick", () => {
    const { container } = mount(<RecordVisitLink href="/tools/b">go</RecordVisitLink>)
    act(() => container.querySelector("a")!.click())
    expect(recent.recordVisit).toHaveBeenCalledWith("/tools/b")
  })

  it("does not record URL-object hrefs", () => {
    const { container } = mount(<RecordVisitLink href={{ pathname: "/tools/c" }}>go</RecordVisitLink>)
    act(() => container.querySelector("a")!.click())
    expect(recent.recordVisit).not.toHaveBeenCalled()
  })
})
