/** @vitest-environment jsdom */
/**
 * @fileoverview HomepageHeader: renders only on `/`, opens the Resources mega
 * menu, opens LoginDialog from Log in (no Get started CTA), and stays hidden
 * on `/practice/features`.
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
    expect(document.querySelector("[data-testid=homepage-nav-products]")).toBeTruthy()
    expect(document.querySelector("[data-testid=homepage-nav-resources]")).toBeTruthy()
    expect(document.querySelector("[data-testid=homepage-nav-pricing]")).toBeTruthy()
    expect(document.querySelector("[data-testid=homepage-header-login]")).toBeTruthy()
    expect(document.querySelector("[data-testid=homepage-header-get-started]")).toBeNull()
    expect(document.body.textContent).not.toContain("Get started")
  })

  it("returns null on /practice/features", () => {
    nav.pathname = "/practice/features"
    mount(<HomepageHeader />)
    expect(document.querySelector("[data-testid=homepage-header]")).toBeNull()
  })

  it("opens the Resources mega menu with featured posts", () => {
    nav.pathname = "/"
    mount(<HomepageHeader />)
    click(document.querySelector("[data-testid=homepage-nav-resources]")!)
    const panel = document.querySelector("[data-testid=homepage-mega-resources]")!
    expect(panel.textContent).toContain("Latest from Debate")
    expect(panel.textContent).toContain("Documentation")
    expect(panel.textContent).toContain("Synergy Slayer of Critiques")
    expect(panel.querySelector('a[href="/docs"]')).toBeTruthy()
    expect(panel.querySelector('a[href="/journal/critiques"]')).toBeTruthy()
  })

  it("keeps an open mega menu open when its trigger is clicked again", () => {
    // Hover/click opens; a following click must not toggle it closed.
    nav.pathname = "/"
    mount(<HomepageHeader />)
    const trigger = document.querySelector("[data-testid=homepage-nav-resources]")!
    click(trigger)
    expect(document.querySelector("[data-testid=homepage-mega-resources]")).toBeTruthy()
    click(trigger)
    expect(document.querySelector("[data-testid=homepage-mega-resources]")).toBeTruthy()
  })

  it("opens the Products two-column mega menu", () => {
    nav.pathname = "/"
    mount(<HomepageHeader />)
    click(document.querySelector("[data-testid=homepage-nav-products]")!)
    const panel = document.querySelector("[data-testid=homepage-mega-products]")!
    expect(panel.textContent).toContain("Watch Debates")
    expect(panel.textContent).toContain("Browse all features")
    expect(panel.querySelector('a[href="/debate"]')).toBeTruthy()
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

  it("opens the login dialog from the mobile drawer Log in", () => {
    nav.pathname = "/"
    mount(<HomepageHeader />)
    click(document.querySelector("[data-testid=homepage-header-menu]")!)
    expect(document.querySelector("[data-testid=homepage-mobile-drawer]")).toBeTruthy()
    expect(document.querySelector("[data-testid=homepage-header-get-started]")).toBeNull()
    click(document.querySelector("[data-testid=homepage-mobile-login]")!)
    expect(document.querySelector("[data-testid=login-dialog]")?.getAttribute("data-open")).toBe(
      "true",
    )
  })
})
