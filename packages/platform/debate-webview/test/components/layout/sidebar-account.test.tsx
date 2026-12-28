/**
 * @fileoverview `SidebarAccount`: the full row (Settings button and account
 * menu) the sidebar pins at its foot, and its `compact` stack for the narrow
 * places that keep it while the wide column is hidden.
 */

import { describe, expect, it, vi } from "vite-plus/test"
import { renderToStaticMarkup } from "react-dom/server"

vi.mock("../../../src/components/layout/app-sidebar/nav-user", () => ({
  NavUser: ({ compact }: { compact?: boolean }) => <div data-testid={compact ? "nav-user-compact" : "nav-user"} />,
}))
vi.mock("../../../src/components/layout/app-sidebar/sidebar-settings-button", () => ({
  SidebarSettingsButton: ({ className, iconClassName }: { className?: string; iconClassName?: string }) => (
    <a data-testid="settings" className={className} data-icon-class={iconClassName} href="/settings" />
  ),
}))

import { SidebarAccount } from "../../../src/components/layout/app-sidebar/sidebar-account"

describe("SidebarAccount", () => {
  it("is the full account row with the Settings button beside it, Settings on the left", () => {
    const html = renderToStaticMarkup(<SidebarAccount />)
    expect(html).toContain('data-testid="nav-user"')
    expect(html).toContain('data-testid="settings"')
    expect(html.indexOf('data-testid="settings"')).toBeLessThan(html.indexOf('data-testid="nav-user"'))
    expect(html).not.toContain("data-sidebar-account-compact")
  })

  it("stacks Settings above the avatar menu when compact", () => {
    const html = renderToStaticMarkup(<SidebarAccount compact />)
    expect(html).toContain("data-sidebar-account-compact")
    expect(html).toContain('data-testid="nav-user-compact"')
    expect(html).toContain('data-testid="settings"')
    expect(html.indexOf('data-testid="settings"')).toBeLessThan(html.indexOf('data-testid="nav-user-compact"'))
    expect(html).toContain("flex-col")
    expect(html).toContain("h-9 w-9")
    expect(html).toContain('data-icon-class="size-6"')
  })
})
