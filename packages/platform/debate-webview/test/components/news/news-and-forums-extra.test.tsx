/** @vitest-environment jsdom */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test"

const state = vi.hoisted(() => ({ search: new URLSearchParams(), authenticated: false }))

vi.mock("next/navigation", () => ({
  useSearchParams: () => state.search,
  useRouter: () => ({ push: () => {}, replace: () => {} }),
  usePathname: () => "/news",
}))
vi.mock("../../../src/lib/hooks/useSession", () => ({ useSession: () => ({ isAuthenticated: state.authenticated }) }))
vi.mock("@debate-ai/comments/forums/ui", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@debate-ai/comments/forums/ui")>()
  return {
    ...actual,
    ForumsHub: ({
      isAuthenticated,
      onSelectSection,
    }: {
      isAuthenticated: boolean
      onSelectSection?: (section: "news" | "newsfeed" | "forums") => void
    }) => (
      <div data-testid="forums" data-auth={String(isAuthenticated)}>
        <button type="button" onClick={() => onSelectSection?.("news")}>
          News
        </button>
      </div>
    ),
  }
})
vi.mock("../../../src/routes/news/NewsPageContent", () => ({ NewsPageContent: () => <div data-testid="news-content" /> }))
vi.mock("../../../src/components/news/NewsfeedPanel", () => ({ NewsfeedPanel: () => <div data-testid="newsfeed-content" /> }))

import { NEWS_AND_FORUMS_SECTIONS, NewsAndForums, newsAndForumsHref } from "../../../src/components/news/NewsAndForums"
import { cleanup, installDomShims, mount } from "../../helpers/dom"
import { act } from "react"

beforeAll(installDomShims)
beforeEach(() => {
  state.search = new URLSearchParams()
  state.authenticated = false
  localStorage.clear()
  window.history.replaceState(null, "", "/news")
})
afterEach(cleanup)

describe("NewsAndForums", () => {
  it("links the news section at /news and the others by query", () => {
    expect(newsAndForumsHref("news")).toBe("/news")
    expect(newsAndForumsHref("newsfeed")).toBe("/news?section=newsfeed")
    expect(newsAndForumsHref("forums")).toBe("/news?section=forums")
    expect(NEWS_AND_FORUMS_SECTIONS.map((section) => section.id)).toEqual(["news", "newsfeed", "forums"])
  })

  it("opens on the news stream by default without a section title card", () => {
    const view = mount(<NewsAndForums />)
    expect(document.querySelector('[data-testid="news-content"]')).not.toBeNull()
    expect(document.querySelector('[data-testid="forums"]')).toBeNull()
    expect(view.container.querySelector("h2")?.textContent).not.toBe("News")
    expect(view.container.textContent).not.toContain("New rounds, new files, forum activity")
  })

  it("puts News, Newsfeed and Forums in the channel sidebar on the news view", () => {
    const view = mount(<NewsAndForums />)
    const nav = view.container.querySelector("nav[aria-label='Forum channels']")
    expect(nav).not.toBeNull()
    expect(nav?.textContent).toContain("News")
    expect(nav?.textContent).toContain("Newsfeed")
    expect(nav?.textContent).toContain("Forums")
    expect(view.container.querySelector('[role="tablist"]')).toBeNull()
  })

  it("opens the newsfeed tab from the URL", () => {
    state.search = new URLSearchParams("section=newsfeed")
    mount(<NewsAndForums />)
    expect(document.querySelector('[data-testid="newsfeed-content"]')).not.toBeNull()
    expect(document.querySelector('[data-testid="news-content"]')).toBeNull()
  })

  it("opens on forums from the URL and passes the sign-in state", () => {
    state.search = new URLSearchParams("section=forums")
    state.authenticated = true
    mount(<NewsAndForums />)
    expect(document.querySelector('[data-testid="forums"]')?.getAttribute("data-auth")).toBe("true")
    expect(document.querySelector('[data-testid="news-content"]')).toBeNull()
  })

  it("honours an explicit initial section", () => {
    mount(<NewsAndForums initialSection="forums" />)
    expect(document.querySelector('[data-testid="forums"]')).not.toBeNull()
  })

  it("switches sections from the sidebar", () => {
    const view = mount(<NewsAndForums />)
    const forumsLink = [...view.container.querySelectorAll<HTMLAnchorElement>("nav[aria-label='Forum channels'] a")].find(
      (el) => el.textContent?.trim() === "Forums",
    )!
    act(() => forumsLink.click())
    expect(document.querySelector('[data-testid="forums"]')).not.toBeNull()
  })
})
