/** @vitest-environment jsdom */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

const state = vi.hoisted(() => ({ search: new URLSearchParams(), authenticated: false }))

vi.mock("next/navigation", () => ({
  useSearchParams: () => state.search,
  useRouter: () => ({ push: () => {}, replace: () => {} }),
  usePathname: () => "/news",
}))
vi.mock("../../../src/lib/hooks/useSession", () => ({ useSession: () => ({ isAuthenticated: state.authenticated }) }))
vi.mock("@debate-ai/comments/forums/ui", () => ({
  ForumsHub: ({ isAuthenticated }: { isAuthenticated: boolean }) => <div data-testid="forums" data-auth={String(isAuthenticated)} />,
}))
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

  it("switches sections from the nav", () => {
    const view = mount(<NewsAndForums />)
    const forumsTab = [...view.container.querySelectorAll<HTMLElement>('[role="tab"], button, a')].find((el) =>
      el.textContent?.trim().startsWith("Forums"),
    )!
    act(() => forumsTab.click())
    expect(document.querySelector('[data-testid="forums"]')).not.toBeNull()
  })
})
