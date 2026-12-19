/** @vitest-environment jsdom */
/**
 * @fileoverview HomepageHeader: renders only on `/`, opens Research / Learn /
 * Debate mega panels with a two-column link grid and workspace side images,
 * opens LoginDialog from Log in when logged out, hides Log in when signed in,
 * and stays hidden on `/practice/features`.
 */

import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test"
import { click, cleanup, installDomShims, mount } from "../../../helpers/dom"

const nav = vi.hoisted(() => ({ pathname: "/" as string }))
const session = vi.hoisted(() => ({ isAuthenticated: false }))

vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
}))

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string
    children?: React.ReactNode
    className?: string
    onClick?: () => void
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))

vi.mock("../../../../src/lib/hooks/useSession", () => ({
  useSession: () => ({
    isAuthenticated: session.isAuthenticated,
    isLoading: false,
    user: session.isAuthenticated ? { id: "u1" } : null,
    session: null,
  }),
}))

vi.mock("../../../../src/components/layout/auth/LoginDialog", () => ({
  LoginDialog: ({ open }: { open: boolean }) => (
    <div data-testid="login-dialog" data-open={String(open)} />
  ),
}))

import { HomepageHeader } from "../../../../src/components/layout/homepage-header/HomepageHeader"
import { README_SHOWCASE } from "../../../../src/lib/ui/features/readme-media"

beforeAll(() => installDomShims())

describe("HomepageHeader", () => {
  afterEach(() => {
    cleanup()
    nav.pathname = "/"
    session.isAuthenticated = false
  })

  it("renders the marketing topbar on the homepage", () => {
    nav.pathname = "/"
    mount(<HomepageHeader />)
    expect(document.querySelector("[data-testid=homepage-header]")).toBeTruthy()
    expect(document.querySelector("[data-testid=homepage-header-logo]")).toBeTruthy()
    expect(document.querySelector("[data-testid=homepage-nav-research]")).toBeTruthy()
    expect(document.querySelector("[data-testid=homepage-nav-learn]")).toBeTruthy()
    expect(document.querySelector("[data-testid=homepage-nav-debate]")).toBeTruthy()
    expect(document.querySelector("[data-testid=homepage-nav-explore]")).toBeNull()
    expect(document.querySelector("[data-testid=homepage-nav-pricing]")).toBeNull()
    expect(document.querySelector("[data-testid=homepage-nav-about]")).toBeTruthy()
    expect(document.querySelector("[data-testid=homepage-header-login]")).toBeTruthy()
    expect(document.querySelector("[data-testid=homepage-header-get-started]")).toBeNull()
    expect(document.body.textContent).not.toContain("Get started")
    expect(document.body.textContent).not.toMatch(/\bPricing\b/)
  })

  it("returns null on /practice/features", () => {
    nav.pathname = "/practice/features"
    mount(<HomepageHeader />)
    expect(document.querySelector("[data-testid=homepage-header]")).toBeNull()
  })

  it("opens the Research mega panel with Apps column", () => {
    nav.pathname = "/"
    mount(<HomepageHeader />)
    click(document.querySelector("[data-testid=homepage-nav-research]")!)
    const mega = document.querySelector("[data-testid=homepage-mega-research]")!
    expect(mega).toBeTruthy()
    expect(document.querySelector("[data-testid=homepage-mega-rail]")).toBeNull()
    expect(document.querySelector("[data-testid=homepage-mega-apps]")).toBeTruthy()
    const researchPanel = document.querySelector("[data-testid=homepage-mega-panel-research]")!
    expect(researchPanel.textContent).toContain("Researchers")
    expect(researchPanel.textContent).toContain("Teamwork")
    expect(mega.querySelector('a[href="/research/agents"]')).toBeTruthy()
    expect(mega.querySelector('a[href="/research"]')).toBeTruthy()
  })

  it("styles the open mega panel like a two-column label grid with side images", () => {
    nav.pathname = "/"
    mount(<HomepageHeader />)
    click(document.querySelector("[data-testid=homepage-nav-research]")!)
    const mega = document.querySelector("[data-testid=homepage-mega-research]")!
    const panel = mega.querySelector(".homepage-mega-panel")
    expect(panel).toBeTruthy()
    expect(document.querySelector("[data-testid=homepage-mega-label-research]")?.textContent).toBe(
      "Research",
    )
    const grid = document.querySelector("[data-testid=homepage-mega-grid-research]")!
    expect(grid.className).toContain("sm:grid-cols-2")
    expect(grid.className).toContain("sm:gap-x-12")
    const researchers = mega.querySelector('a[href="/research/agents"]')!
    expect(researchers.querySelector("svg")).toBeTruthy()
    expect(researchers.textContent).toContain("Researchers")
    expect(researchers.textContent).toContain(
      "AI research agents for cutting and organizing evidence.",
    )
    const title = researchers.querySelector(".group-hover\\:text-foreground")
    expect(title).toBeTruthy()
    const side = document.querySelector("[data-testid=homepage-mega-side-images]")!
    const srcs = [...side.querySelectorAll("img")].map((img) => img.getAttribute("src"))
    expect(srcs).toEqual(README_SHOWCASE.map((workspace) => workspace.image))
    expect(srcs).toEqual([
      "https://i.imgur.com/eIQB4Sp.png",
      "https://i.imgur.com/VbJF0Bx.png",
      "https://i.imgur.com/6GGd87d.png",
      "https://i.imgur.com/aTwWxWz.png",
    ])
    expect(mega.querySelector('a[href="/videos"]')).toBeTruthy()
    expect(mega.querySelector('a[href="/research/cards"]')).toBeTruthy()
    expect(mega.querySelector('a[href="/debate"]')).toBeTruthy()
    expect(mega.querySelector('a[href="/research/docs"]')).toBeTruthy()
  })

  it("opens Learn and Debate panels from their topbar triggers", () => {
    nav.pathname = "/"
    mount(<HomepageHeader />)
    click(document.querySelector("[data-testid=homepage-nav-learn]")!)
    const learnPanel = document.querySelector("[data-testid=homepage-mega-panel-learn]")!
    expect(learnPanel).toBeTruthy()
    expect(learnPanel.textContent).toContain("Introduction")
    expect(learnPanel.textContent).toContain("AI Journal")
    expect(learnPanel.querySelector('a[href="/docs"]')).toBeTruthy()

    click(document.querySelector("[data-testid=homepage-nav-debate]")!)
    const debatePanel = document.querySelector("[data-testid=homepage-mega-panel-debate]")!
    expect(debatePanel).toBeTruthy()
    expect(debatePanel.textContent).toContain("Watch Debates")
    expect(debatePanel.textContent).toContain("Practice")
    expect(document.querySelector("[data-testid=homepage-mega-panel-learn]")).toBeNull()
  })

  it("keeps an open mega menu open when its trigger is clicked again", () => {
    nav.pathname = "/"
    mount(<HomepageHeader />)
    const trigger = document.querySelector("[data-testid=homepage-nav-research]")!
    click(trigger)
    expect(document.querySelector("[data-testid=homepage-mega-research]")).toBeTruthy()
    click(trigger)
    expect(document.querySelector("[data-testid=homepage-mega-research]")).toBeTruthy()
  })

  it("opens the About simple panel", () => {
    nav.pathname = "/"
    mount(<HomepageHeader />)
    click(document.querySelector("[data-testid=homepage-nav-about]")!)
    const panel = document.querySelector("[data-testid=homepage-mega-about]")!
    expect(panel.textContent).toContain("About Debate AI")
    expect(panel.textContent).toContain("Purpose, mission, values, and why it is open source.")
    expect(panel.querySelector('a[href="/about"]')).toBeTruthy()
  })

  it("opens the login dialog from Log in without navigating to /login", () => {
    nav.pathname = "/"
    session.isAuthenticated = false
    mount(<HomepageHeader />)
    const login = document.querySelector("[data-testid=homepage-header-login]")!
    expect(login.closest("a")).toBeNull()
    expect(login.getAttribute("href")).toBeNull()
    expect(document.querySelector("[data-testid=login-dialog]")?.getAttribute("data-open")).toBe(
      "false",
    )
    click(login)
    expect(document.querySelector("[data-testid=login-dialog]")?.getAttribute("data-open")).toBe(
      "true",
    )
  })

  it("hides desktop and mobile Log in when the user is signed in", () => {
    nav.pathname = "/"
    session.isAuthenticated = true
    mount(<HomepageHeader />)
    expect(document.querySelector("[data-testid=homepage-header]")).toBeTruthy()
    expect(document.querySelector("[data-testid=homepage-header-login]")).toBeNull()
    expect(document.querySelector("[data-testid=login-dialog]")).toBeNull()
    click(document.querySelector("[data-testid=homepage-header-menu]")!)
    expect(document.querySelector("[data-testid=homepage-mobile-drawer]")).toBeTruthy()
    expect(document.querySelector("[data-testid=homepage-mobile-login]")).toBeNull()
  })

  it("opens mobile drawer with Research / Learn / Debate drill-in and Log in", () => {
    nav.pathname = "/"
    session.isAuthenticated = false
    mount(<HomepageHeader />)
    click(document.querySelector("[data-testid=homepage-header-menu]")!)
    expect(document.querySelector("[data-testid=homepage-mobile-drawer]")).toBeTruthy()
    expect(document.querySelector("[data-testid=homepage-mobile-nav-pricing]")).toBeNull()
    expect(document.querySelector("[data-testid=homepage-mobile-nav-research]")).toBeTruthy()
    expect(document.querySelector("[data-testid=homepage-mobile-nav-learn]")).toBeTruthy()
    expect(document.querySelector("[data-testid=homepage-mobile-nav-debate]")).toBeTruthy()
    click(document.querySelector("[data-testid=homepage-mobile-nav-research]")!)
    const section = document.querySelector("[data-testid=homepage-mobile-section-research]")!
    expect(section.textContent).toContain("Researchers")
    expect(section.textContent).toContain("Teamwork")
    click(document.querySelector("[data-testid=homepage-mobile-back]")!)
    click(document.querySelector("[data-testid=homepage-mobile-login]")!)
    expect(document.querySelector("[data-testid=login-dialog]")?.getAttribute("data-open")).toBe(
      "true",
    )
  })
})
