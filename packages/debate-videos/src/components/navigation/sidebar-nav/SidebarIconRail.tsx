/**
 * @fileoverview The sidebar collapsed into a narrow rail of square icon
 * buttons, one per top-level section (Videos, Research, Learning).
 *
 * It stands in for the wide sidebar tree where a page carries a wide sidebar
 * of its own — the Debate Editor's files — so the two sit side by side: the
 * rail for getting around the site, the wide column for the page.
 *
 * Hovering or keyboard-focusing an icon opens a flyout beside the rail that
 * lists the same links, with the same labels and icons, the expanded tree
 * shows for that section (`sidebar-rail-sections`). The flyout stays open
 * while the pointer is over the icon or the flyout, closes shortly after it
 * leaves (so the pointer can cross the gap), on Escape, when focus leaves
 * both, and on navigation. The icon of the section holding the current page
 * is highlighted. Every icon carries an `aria-label`. A button at the foot
 * hands the column back to the full tree (`onExpand`).
 *
 * Hidden below `md`, like the wide sidebar: phones keep the dock's drawer.
 *
 * @module components/sidebar-nav/SidebarIconRail
 */

"use client";

import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { PanelLeftOpen } from "lucide-react";
import { cn } from "../../../ui/lib/utils";
import { isToolActive } from "./ToolNavTree";
import {
  getSidebarRailSections,
  railSectionForPath,
  type SidebarRailLink,
  type SidebarRailSection,
} from "./sidebar-rail-sections";

/** How long a flyout lingers after the pointer leaves, so it can cross the gap. */
export const RAIL_FLYOUT_CLOSE_DELAY_MS = 150;

type OpenFlyout = { id: string; by: "pointer" | "focus" } | null;

/** Whether keyboard focus (not a mouse click's focus) landed on `target`. */
function isKeyboardFocus(target: EventTarget): boolean {
  if (!(target instanceof HTMLElement)) return true;
  try {
    return target.matches(":focus-visible");
  } catch {
    return true;
  }
}

export interface SidebarIconRailProps {
  /** Present to show the foot button that expands the rail into the full sidebar. */
  onExpand?: () => void;
  /**
   * Pinned at the very foot of the rail, below the expand button — where the
   * app puts its compact account menu while the wide column that normally
   * carries it is hidden.
   */
  footer?: React.ReactNode;
  className?: string;
}

export function SidebarIconRail({ onExpand, footer, className }: SidebarIconRailProps) {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const sections = React.useMemo(() => getSidebarRailSections(), []);
  const activeSectionId = railSectionForPath(pathname);

  const [open, setOpen] = useState<OpenFlyout>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelClose = useCallback(() => {
    if (closeTimer.current !== null) clearTimeout(closeTimer.current);
    closeTimer.current = null;
  }, []);

  const openFlyout = useCallback(
    (id: string, by: "pointer" | "focus") => {
      cancelClose();
      setOpen({ id, by });
    },
    [cancelClose],
  );

  const scheduleClose = useCallback(
    (id: string) => {
      cancelClose();
      closeTimer.current = setTimeout(() => {
        closeTimer.current = null;
        setOpen((current) => (current?.id === id ? null : current));
      }, RAIL_FLYOUT_CLOSE_DELAY_MS);
    },
    [cancelClose],
  );

  useEffect(() => cancelClose, [cancelClose]);

  // Following a link in a flyout navigates; the flyout must not outlive it.
  useEffect(() => {
    cancelClose();
    setOpen(null);
  }, [pathname, cancelClose]);

  return (
    <nav
      aria-label="Sections"
      data-app-chrome
      data-sidebar-rail
      className={cn(
        // `flex max-md:hidden` (not `hidden md:flex`): same docs.css trap as
        // ResizableSidebarLayout — a late `.hidden` without `md:flex`.
        "flex max-md:hidden sticky top-0 z-40 h-screen w-14 shrink-0 self-start flex-col items-center gap-1.5",
        "border-r border-border bg-muted/40 py-3",
        className,
      )}
    >
      {sections.map((section) => (
        <RailItem
          key={section.id}
          section={section}
          pathname={pathname}
          search={search}
          active={section.id === activeSectionId}
          open={open?.id === section.id}
          onPointerEnter={() => openFlyout(section.id, "pointer")}
          onPointerLeave={() => {
            if (open?.id === section.id && open.by === "pointer") scheduleClose(section.id);
          }}
          onFocusOpen={() => openFlyout(section.id, "focus")}
          onFocusLeave={() => {
            cancelClose();
            setOpen((current) => (current?.id === section.id ? null : current));
          }}
          onClick={() => openFlyout(section.id, "pointer")}
          onEscape={() => {
            cancelClose();
            setOpen(null);
          }}
        />
      ))}

      {onExpand ? (
        <button
          type="button"
          onClick={onExpand}
          aria-label="Expand sidebar"
          title="Expand sidebar"
          className="mt-auto inline-flex size-10 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <PanelLeftOpen className="size-5" aria-hidden="true" />
        </button>
      ) : null}

      {footer ? (
        <div
          data-sidebar-rail-footer
          className={cn(
            "flex w-full shrink-0 flex-col items-center gap-1 border-t border-border/60 pt-2",
            onExpand ? "mt-1" : "mt-auto",
          )}
        >
          {footer}
        </div>
      ) : null}
    </nav>
  );
}

interface RailItemProps {
  section: SidebarRailSection;
  pathname: string | null;
  search: string;
  active: boolean;
  open: boolean;
  onPointerEnter: () => void;
  onPointerLeave: () => void;
  onFocusOpen: () => void;
  onFocusLeave: () => void;
  onClick: () => void;
  onEscape: () => void;
}

function RailItem({
  section,
  pathname,
  search,
  active,
  open,
  onPointerEnter,
  onPointerLeave,
  onFocusOpen,
  onFocusLeave,
  onClick,
  onEscape,
}: RailItemProps) {
  const Icon = section.icon;
  const flyoutId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  // Escape returns focus to the icon, which must not read as focusing it open again.
  const restoringFocus = useRef(false);

  return (
    <div
      className="relative"
      data-rail-section={section.id}
      onPointerEnter={(event) => {
        if (event.pointerType !== "touch") onPointerEnter();
      }}
      onPointerLeave={(event) => {
        if (event.pointerType !== "touch") onPointerLeave();
      }}
      onFocus={(event) => {
        if (restoringFocus.current) return;
        if (isKeyboardFocus(event.target)) onFocusOpen();
      }}
      onBlur={(event) => {
        const next = event.relatedTarget;
        if (next instanceof Node && event.currentTarget.contains(next)) return;
        onFocusLeave();
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        event.stopPropagation();
        onEscape();
        restoringFocus.current = true;
        buttonRef.current?.focus();
        restoringFocus.current = false;
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-label={section.title}
        aria-expanded={open}
        aria-controls={open ? flyoutId : undefined}
        aria-current={active ? "true" : undefined}
        data-active={active || undefined}
        onClick={onClick}
        className={cn(
          "inline-flex size-10 items-center justify-center rounded-xl transition-colors",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          active
            ? "bg-primary/15 text-primary"
            : "text-muted-foreground hover:bg-accent hover:text-foreground",
          open && !active && "bg-accent text-foreground",
        )}
      >
        <Icon className="size-5" aria-hidden="true" />
      </button>

      {open ? (
        // The left padding is part of the flyout, not a margin, so the pointer
        // never leaves the item on its way across the gap to the menu.
        <div className="absolute left-full top-0 z-[55] pl-2">
          <nav
            id={flyoutId}
            aria-label={section.title}
            className="min-w-52 max-w-72 rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-lg"
          >
            <p className="px-1.5 pb-0.5 pt-0.5 text-[11px] font-medium tracking-wide text-muted-foreground [font-variant:small-caps]">
              {section.title}
            </p>
            <ul className="flex flex-col gap-px">
              {section.links.map((link) => (
                <li key={link.href}>
                  <FlyoutLink link={link} active={isToolActive(link, pathname, search)} />
                </li>
              ))}
            </ul>
          </nav>
        </div>
      ) : null}
    </div>
  );
}

function FlyoutLink({ link, active }: { link: SidebarRailLink; active: boolean }) {
  const Icon = link.icon;
  const className = cn(
    "flex items-center gap-1.5 rounded-md px-1.5 py-1 text-[13px] leading-5 transition-colors",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
    active
      ? "bg-accent font-medium text-foreground"
      : "text-foreground/80 hover:bg-accent hover:text-foreground",
  );
  const content = (
    <>
      <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="min-w-0 truncate">{link.title}</span>
    </>
  );
  const current = active ? "page" : undefined;

  return link.reloadDocument ? (
    <a href={link.href} className={className} aria-current={current}>
      {content}
    </a>
  ) : (
    <Link href={link.href} className={className} aria-current={current}>
      {content}
    </Link>
  );
}
