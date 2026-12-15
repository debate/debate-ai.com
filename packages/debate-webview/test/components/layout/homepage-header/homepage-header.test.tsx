/** @vitest-environment jsdom */
/**
 * @fileoverview HomepageHeader: renders only on `/`, opens the Explore mega
 * menu with category rail + Apps column, opens LoginDialog from Log in, and
 * stays hidden on `/practice/features`.
 */

import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import { click, cleanup, installDomShims, mount } from "../../../helpers/dom"

const nav = vi.hoisted(() => ({ pathname: "/" as string }))
const stripe = vi.hoisted(() => ({ openSubscriptionDialog: vi.fn() }))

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

vi.mock("../../../../src/lib/stripe/subscription-dialog", () => ({
  openSubscriptionDialog: stripe.openSubscriptionDialog,
}))

vi.mock("../../../../src/components/layout/auth/LoginDialog", () => ({
  LoginDialog: ({ open }: { open: boolean }) => (
    <div data-testid="login-dialog" data-open={String(open)} />
  ),
}))

import { HomepageHeader } from "../../../../src/components/layout/homepage-header/HomepageHeader"

beforeAll(() => installDomShims())

describe("HomepageHeader", () => {
  afterEach(() => {
    cleanup()
    nav.pathname = "/"
    stripe.openSubscriptionDialog.mockClear()
  })

  it("renders the marketing topbar on the homepage", () => {
    nav.pathname = "/"
    mount(<HomepageHeader />)
    expect(document.querySelector("[data-testid=homepage-header]")).toBeTruthy()
    expect(document.querySelector("[data-testid=homepage-header-logo]")).toBeTruthy()
    expect(document.querySelector("[data-testid=homepage-nav-explore]")).toBeTruthy()
    expect(document.querySelector("[data-testid=homepage-nav-pricing]")).toBeTruthy()
    expect(document.querySelector("[data-testid=homepage-nav-about]")).toBeTruthy()
    expect(document.querySelector("[data-testid=homepage-header-login]")).toBeTruthy()
    expect(document.querySelector("[data-testid=homepage-header-get-started]")).toBeNull()
    expect(document.body.textContent).not.toContain("Get started")
  })

  it("returns null on /practice/features", () => {
    nav.pathname = "/practice/features"
    mount(<HomepageHeader />)
    expect(document.querySelector("[data-testid=homepage-header]")).toBeNull()
  })

  it("opens the Explore mega menu with category rail and Apps column", () => {
    nav.pathname = "/"
    mount(<HomepageHeader />)
    click(document.querySelector("[data-testid=homepage-nav-explore]")!)
    const mega = document.querySelector("[data-testid=homepage-mega-explore]")!
    expect(mega).toBeTruthy()
    expect(document.querySelector("[data-testid=homepage-mega-rail]")).toBeTruthy()
    expect(document.querySelector("[data-testid=homepage-mega-category-debate]")).toBeTruthy()
    expect(document.querySelector("[data-testid=homepage-mega-category-research]")).toBeTruthy()
    expect(document.querySelector("[data-testid=homepage-mega-category-learn]")).toBeTruthy()
    expect(document.querySelector("[data-testid=homepage-mega-apps]")).toBeTruthy()
    const debatePanel = document.querySelector("[data-testid=homepage-mega-panel-debate]")!
    expect(debatePanel.textContent).toContain("Watch Debates")
    expect(debatePanel.textContent).toContain("Practice")
    expect(mega.querySelector('a[href="/videos/rounds"]')).toBeTruthy()
    expect(mega.querySelector('a[href="/debate"]')).toBeTruthy()
  })

  it("switches the mega panel when a rail category is activated", () => {
    nav.pathname = "/"
    mount(<HomepageHeader />)
    click(document.querySelector("[data-testid=homepage-nav-explore]")!)
    click(document.querySelector("[data-testid=homepage-mega-category-learn]")!)
    const learnPanel = document.querySelector("[data-testid=homepage-mega-panel-learn]")!
    expect(learnPanel).toBeTruthy()
    expect(learnPanel.textContent).toContain("Introduction")
    expect(learnPanel.textContent).toContain("AI Journal")
    expect(learnPanel.querySelector('a[href="/docs"]')).toBeTruthy()
    expect(document.querySelector("[data-testid=homepage-mega-category-learn]")?.getAttribute("data-active")).toBe(
      "true",
    )
  })

  it("keeps an open mega menu open when its trigger is clicked again", () => {
    nav.pathname = "/"
    mount(<HomepageHeader />)
    const trigger = document.querySelector("[data-testid=homepage-nav-explore]")!
    click(trigger)
    expect(document.querySelector("[data-testid=homepage-mega-explore]")).toBeTruthy()
    click(trigger)
    expect(document.querySelector("[data-testid=homepage-mega-explore]")).toBeTruthy()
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

  it("opens the subscription dialog from Pricing", () => {
    nav.pathname = "/"
    mount(<HomepageHeader />)
    click(document.querySelector("[data-testid=homepage-nav-pricing]")!)
    expect(stripe.openSubscriptionDialog).toHaveBeenCalledTimes(1)
  })

  it("opens the login dialog from Log in without navigating to /login", () => {
    nav.pathname = "/"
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

  it("opens mobile drawer with category drill-in and Log in", () => {
    nav.pathname = "/"
    mount(<HomepageHeader />)
    click(document.querySelector("[data-testid=homepage-header-menu]")!)
    expect(document.querySelector("[data-testid=homepage-mobile-drawer]")).toBeTruthy()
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
