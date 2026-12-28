"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { IconSettings } from "@debate-ai/icons/app-icons"

import { settingsHrefForPath } from "@debate-ai/qwksearch/lib/settings-paths"
import { cn } from "../../../ui/lib/utils"

/**
 * Settings as an icon button in the sidebar's foot row, leading it
 * (`SidebarAccount` is the row's left part, and this is its first item),
 * on every view, signed in or out. It opens the tab that fits
 * the current page (`settingsHrefForPath`). With `label` it spells the word
 * out, for the phone drawer, which has no foot row. Docs is not pinned here:
 * every docs page is a collapsed "Docs" section at the end of the tree
 * (`DocsNavTree` in @debate-ai/videos).
 */
export function SidebarSettingsButton({
  label = false,
  className,
  iconClassName,
}: {
  label?: boolean
  className?: string
  iconClassName?: string
}) {
  const pathname = usePathname()

  return (
    <Link
      href={settingsHrefForPath(pathname)}
      prefetch={false}
      aria-label={label ? undefined : "Settings"}
      title="Settings"
      className={cn(
        "inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-md text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
        label ? "px-2 text-xs font-medium" : "w-8",
        className,
      )}
    >
      <img
        src={IconSettings}
        alt="settings"
        aria-hidden="true"
        width={24}
        height={24}
        className={cn("size-5 shrink-0", iconClassName)}
      />
      {label && "Settings"}
    </Link>
  )
}
