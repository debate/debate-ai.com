"use client"

import { ChromeErrorBoundary } from "../../../lib/ui/layout/chrome-error-boundary"
import { NavUser } from "./nav-user"
import { SidebarSettingsButton } from "./sidebar-settings-button"

/**
 * The account menu as the sidebar's foot slot, in its own error boundary.
 * `AppSidebarShell` pins it under every tool page's sidebar, and the video
 * library's pages hand it to `@debate-ai/videos` as `accountSlot`, so the account
 * row (with the Navigation submenu) is the same on both. A Settings button
 * leads the row (`SidebarSettingsButton`), so it sits left of the layout's
 * hide-sidebar button on every view.
 *
 * `compact` is the same row stacked into a narrow column (the icon rail, or
 * the slim strip beside a page that draws its own sidebar) for the times
 * the wide column that carries the full row is hidden: the Settings button
 * and the avatar menu. On the icon rail the trigger is the avatar only —
 * the user name stays on the expanded row.
 */
export function SidebarAccount({ compact = false }: { compact?: boolean } = {}) {
  if (compact) {
    return (
      <div data-sidebar-account-compact className="flex w-full flex-col items-center gap-0.5">
        <ChromeErrorBoundary label="SidebarSettingsButton">
          <SidebarSettingsButton className="h-9 w-9" iconClassName="size-6" />
        </ChromeErrorBoundary>
        <ChromeErrorBoundary label="NavUser">
          <NavUser compact />
        </ChromeErrorBoundary>
      </div>
    )
  }

  return (
    <div className="flex min-w-0 items-center gap-1">
      <ChromeErrorBoundary label="SidebarSettingsButton">
        <SidebarSettingsButton />
      </ChromeErrorBoundary>
      <div className="min-w-0 flex-1">
        <ChromeErrorBoundary label="NavUser">
          <NavUser />
        </ChromeErrorBoundary>
      </div>
    </div>
  )
}
