/** @vitest-environment jsdom */
import { act } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { cleanup, mount } from "../../helpers/dom"
import { ALL_TOOLS } from "../../../src/routes/tools/tool-groups"

const favorites = vi.hoisted(() => ({
  state: { favorites: [] as string[], loaded: true },
  pruneUnknown: vi.fn(),
  removeFavorite: vi.fn(),
}))
const recent = vi.hoisted(() => ({ list: [] as string[], recordVisit: vi.fn() }))

vi.mock("../../../src/lib/hooks/useFavoriteTools", () => ({
  useFavoriteTools: () => ({ ...favorites.state, pruneUnknown: favorites.pruneUnknown, removeFavorite: favorites.removeFavorite }),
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

import { YourTools } from "../../../src/components/tools/favorites/YourTools"
import { RecordVisitLink } from "../../../src/components/tools/favorites/RecordVisitLink"

const [first, second] = ALL_TOOLS

const blockNavigation = (event: Event) => event.preventDefault()

beforeEach(() => {
  document.addEventListener("click", blockNavigation)
  favorites.state = { favorites: [], loaded: true }
  favorites.pruneUnknown.mockClear()
  favorites.removeFavorite.mockClear()
  recent.list = []
  recent.recordVisit.mockClear()
})
afterEach(() => {
  document.removeEventListener("click", blockNavigation)
  cleanup()
})

describe("YourTools", () => {
  it("renders nothing while both lists are empty", () => {
    expect(renderToStaticMarkup(<YourTools />)).toBe("")
  })

  it("renders nothing when every stored tool left the catalog", () => {
    favorites.state = { favorites: ["/tools/removed-star"], loaded: true }
    recent.list = ["/tools/removed-tool"]
    expect(renderToStaticMarkup(<YourTools />)).toBe("")
  })

  it("lists starred tools first, then recent tools that aren't starred", () => {
    favorites.state = { favorites: [second.href], loaded: true }
    recent.list = [second.href, "/tools/removed-tool", first.href]
    const { container } = mount(<YourTools />)
    expect(container.textContent).toContain("Your tools")
    const starred = [...container.querySelectorAll('[data-testid="your-tools-starred"] a')].map((a) => a.getAttribute("href"))
    const recents = [...container.querySelectorAll('[data-testid="your-tools-recent"] a')].map((a) => a.getAttribute("href"))
    expect(starred).toEqual([second.href])
    expect(recents).toEqual([first.href])
    expect(container.innerHTML).not.toContain("removed-tool")
  })

  it("shows only the recent list when nothing is starred", () => {
    recent.list = [first.href]
    const { container } = mount(<YourTools />)
    expect(container.querySelector('[data-testid="your-tools-starred"]')).toBeNull()
    expect(container.querySelector('[data-testid="your-tools-recent"] a')?.getAttribute("href")).toBe(first.href)
  })

  it("unstars a tool from its chip", () => {
    favorites.state = { favorites: [first.href], loaded: true }
    const { container } = mount(<YourTools />)
    const button = container.querySelector<HTMLButtonElement>(`button[aria-label="Unstar ${first.label}"]`)!
    act(() => button.click())
    expect(favorites.removeFavorite).toHaveBeenCalledWith(first.href)
  })

  it("records a visit when a chip is opened", () => {
    favorites.state = { favorites: [first.href], loaded: true }
    const { container } = mount(<YourTools />)
    act(() => container.querySelector<HTMLAnchorElement>('[data-testid="your-tools-starred"] a')!.click())
    expect(recent.recordVisit).toHaveBeenCalledWith(first.href)
  })

  it("prunes stars against the catalog once favorites load", () => {
    mount(<YourTools />)
    expect(favorites.pruneUnknown).toHaveBeenCalledWith(ALL_TOOLS.map((tool) => tool.href))
  })

  it("does not prune before favorites have loaded", () => {
    favorites.state = { favorites: [first.href], loaded: false }
    mount(<YourTools />)
    expect(favorites.pruneUnknown).not.toHaveBeenCalled()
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
