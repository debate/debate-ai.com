"use client"

/**
 * @fileoverview Shared "Navigation" submenu for the dock Settings menu and
 * the sidebar account menu: Debate, Research, Learn, then Site Links.
 *
 * Destinations come from `dock-menu-sections` (the same data the desktop
 * sidebar tree uses), so a link added there is in both menus the same day.
 * Nested one level under a single Navigation trigger so neither parent menu
 * grows a row per sidebar section.
 */

import { useRouter } from "next/navigation"
import { Compass, Globe, type LucideIcon } from "lucide-react"
import { cn } from "../../ui/lib/utils"
import {
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "../../ui/primitives/dropdown-menu"
import { SIDEBAR_MENU_SECTIONS, SITE_LINKS } from "../../lib/nav/dock-menu-sections"

const DEFAULT_SUB_WIDTH = "w-56"

export interface NavigationSubmenuProps {
  /**
   * Classes on every row (triggers and leaf items). The account menu passes
   * its shared `ITEM` style; the dock Settings menu leaves this empty and
   * sizes icons with {@link iconClassName} instead.
   */
  itemClassName?: string
  /** Extra classes for every Lucide icon (dock: `mr-2 h-4 w-4 shrink-0`). */
  iconClassName?: string
  /** Width / scroll classes for the Navigation panel and its nested panels. */
  subContentClassName?: string
}

function SiteLinkRows({
  itemClassName,
  iconClassName,
}: {
  itemClassName?: string
  iconClassName?: string
}) {
  const router = useRouter()

  return (
    <>
      {SITE_LINKS.map((link) => {
        const isExternal = link.url.startsWith("http")
        const Icon = link.icon as LucideIcon
        return isExternal || link.hardNavigate ? (
          <DropdownMenuItem key={link.text} asChild className={itemClassName}>
            <a
              href={link.url}
              target={isExternal ? "_blank" : "_self"}
              rel={isExternal ? "noopener noreferrer" : undefined}
              className={itemClassName ? undefined : "cursor-pointer"}
            >
              <Icon className={iconClassName} />
              {link.text}
            </a>
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem
            key={link.text}
            className={cn("cursor-pointer", itemClassName)}
            onSelect={(e) => {
              e.preventDefault()
              router.push(link.url)
            }}
          >
            <Icon className={iconClassName} />
            {link.text}
          </DropdownMenuItem>
        )
      })}
    </>
  )
}

/**
 * One "Navigation" submenu: Debate / Research / Learn (sidebar sections) and
 * Site Links. Used by the dock Settings menu (top and bottom) and the
 * account menu.
 */
export function NavigationSubmenu({
  itemClassName,
  iconClassName,
  subContentClassName,
}: NavigationSubmenuProps) {
  const router = useRouter()
  const panelClass = cn(
    DEFAULT_SUB_WIDTH,
    "max-h-[min(500px,70vh)] overflow-y-auto",
    subContentClassName,
  )

  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger className={itemClassName}>
        <Compass className={iconClassName} />
        Navigation
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent className={panelClass} collisionPadding={8} avoidCollisions>
        {SIDEBAR_MENU_SECTIONS.map((section) => (
          <DropdownMenuSub key={section.id}>
            <DropdownMenuSubTrigger className={itemClassName}>
              <section.icon className={iconClassName} />
              {section.title}
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent className={panelClass} collisionPadding={8} avoidCollisions>
              {section.links.map((link) => (
                <DropdownMenuItem
                  key={link.href}
                  className={cn("cursor-pointer", itemClassName)}
                  onSelect={(e) => {
                    e.preventDefault()
                    if (link.hardNavigate) window.location.assign(link.href)
                    else router.push(link.href)
                  }}
                >
                  <link.icon className={iconClassName} />
                  {link.title}
                </DropdownMenuItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        ))}
        <DropdownMenuSub>
          <DropdownMenuSubTrigger className={itemClassName}>
            <Globe className={iconClassName} />
            Site Links
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className={panelClass} collisionPadding={8} avoidCollisions>
            <DropdownMenuLabel>Site Links</DropdownMenuLabel>
            <SiteLinkRows itemClassName={itemClassName} iconClassName={iconClassName} />
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  )
}

/**
 * Flat Site Links rows for the signed-out account chrome (globe button),
 * which is not nested under Navigation.
 */
export function SiteLinkItems({
  itemClassName,
  iconClassName,
}: {
  itemClassName?: string
  iconClassName?: string
}) {
  return <SiteLinkRows itemClassName={itemClassName} iconClassName={iconClassName} />
}
