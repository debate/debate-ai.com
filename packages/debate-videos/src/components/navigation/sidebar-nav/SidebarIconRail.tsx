/**
 * @fileoverview The sidebar half-collapsed into a Discord-like narrow rail of
 * squircle icons — one per main Debate / Research / Learn app.
 *
 * Interaction chrome (not a Discord theme): rounded-square icons, a left-edge
 * pill that grows for the active app, compact vertical stacking with
 * separators between Debate, Research, and Learn, and a rounded tooltip to
 * the right with the full app name plus a short description. Hovering a
 * squircle applies a fisheye scale (hovered icon largest, nearby neighbors
 * slightly up); the active pill stays outside the transform. Brand colours
 * stay the app's (`primary` / `muted` / `foreground`). Most squircles draw
 * colored `@debate-ai/icons/app-icons` assets (Videos / QwkSearch style);
 * Lucide glyphs fill gaps. Lectures keeps its library count badge (e.g.
 * `3.0k`) on the squircle. On editor / `/docs` routes a secondary column
 * still carries document / fdocs panels beside the rail.
 *
 * Hidden below `md`, like the wide sidebar: phones keep the dock's drawer.
 *
 * @module components/sidebar-nav/SidebarIconRail
 */

"use client";

import React, { Suspense, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { PanelLeftOpen } from "lucide-react";
import { formatCount } from "@debate-ai/rankings/src/format-count";
import { cn } from "../../../ui/lib/utils";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "../../../ui/primitives/tooltip";
import { useVideoMeta } from "../../../hooks/useVideoFeed";
import {
  getSidebarRailAppGroups,
  isSidebarRailAppActive,
  type SidebarRailApp,
} from "./sidebar-rail-sections";
import { isImageIconSource } from "./icon-kind";
import { isComponentIcon } from "./tree-item-icon";
import { SIDEBAR_RAIL_WIDTH } from "../../../ui/layout/sidebar-rail";
import { railIconFisheyeScale } from "../../../ui/layout/sidebar-rail-fisheye";

export interface SidebarIconRailProps {
  /** Present to show the foot button that expands the rail into the full sidebar. */
  onExpand?: () => void;
  /**
   * Pinned at the very foot of the rail, below the expand button — where the
   * app puts its compact account menu while the wide column that normally
   * carries it is hidden.
   */
  footer?: React.ReactNode;
  /**
   * Optional override for the Lectures library count (tests). When omitted,
   * the rail reads the same `/api/videos/meta` total the expanded tree uses.
   */
  lectureCount?: number;
  className?: string;
}

/**
 * Half-collapsed app icon rail. Reads `useSearchParams()` for query-aware
 * active state (Shared Cites vs Team Outlines), so the inner tree must sit
 * under Suspense — otherwise Next/vinext SSR of `/`, `/docs`, `/docs/dev`,
 * and every other generic sidebar route 500s with the missing-suspense
 * CSR-bailout error (deploy smoke gate).
 */
export function SidebarIconRail(props: SidebarIconRailProps) {
  return (
    <Suspense fallback={<SidebarIconRailFallback className={props.className} />}>
      <SidebarIconRailInner {...props} />
    </Suspense>
  );
}

/** Same width / chrome as the live rail so Suspense does not shift the layout. */
function SidebarIconRailFallback({ className }: { className?: string }) {
  return (
    <nav
      aria-label="Apps"
      data-app-chrome
      data-sidebar-rail
      data-sidebar-rail-fallback
      style={{ width: SIDEBAR_RAIL_WIDTH }}
      className={cn(
        "flex max-md:hidden sticky top-0 z-40 h-screen shrink-0 self-start flex-col items-center",
        "border-r border-border bg-muted/50 py-1.5",
        className,
      )}
    />
  );
}

function SidebarIconRailInner({
  onExpand,
  footer,
  lectureCount: lectureCountProp,
  className,
}: SidebarIconRailProps) {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const groups = useMemo(() => getSidebarRailAppGroups(), []);
  const flatApps = useMemo(() => groups.flatMap((group) => group.apps), [groups]);
  const [hoveredHref, setHoveredHref] = useState<string | null>(null);
  const hoveredIndex = hoveredHref
    ? flatApps.findIndex((app) => app.href === hoveredHref)
    : -1;
  const { counts } = useVideoMeta();
  const lectureCount = lectureCountProp ?? counts.lectures;

  return (
    <TooltipProvider delayDuration={200}>
      <nav
        aria-label="Apps"
        data-app-chrome
        data-sidebar-rail
        style={{ width: SIDEBAR_RAIL_WIDTH }}
        className={cn(
          // `flex max-md:hidden` (not `hidden md:flex`): same docs.css trap as
          // ResizableSidebarLayout — a late `.hidden` without `md:flex`.
          "flex max-md:hidden sticky top-0 z-40 h-screen shrink-0 self-start flex-col items-center",
          "border-r border-border bg-muted/50 py-1.5",
          className,
        )}
        onPointerLeave={() => setHoveredHref(null)}
      >
        <div className="flex min-h-0 w-full flex-1 flex-col items-center gap-1 overflow-y-auto overflow-x-visible">
          {groups.map((group, index) => (
            <React.Fragment key={group.id}>
              {index > 0 ? (
                <div
                  role="separator"
                  aria-hidden="true"
                  data-rail-separator
                  className="mx-auto h-0.5 w-8 shrink-0 rounded-full bg-border"
                />
              ) : null}
              <ul
                data-rail-group={group.id}
                className="flex w-full flex-col items-center gap-1"
              >
                {group.apps.map((app) => {
                  const appIndex = flatApps.findIndex((entry) => entry.href === app.href);
                  const scale =
                    hoveredIndex < 0
                      ? 1
                      : railIconFisheyeScale(Math.abs(appIndex - hoveredIndex));
                  return (
                    <li key={app.href} className="w-full" data-rail-app={app.href}>
                      <RailAppLink
                        app={app}
                        pathname={pathname}
                        search={search}
                        count={app.href === "/lectures" ? lectureCount : undefined}
                        scale={scale}
                        onHoverChange={(href) => setHoveredHref(href)}
                      />
                    </li>
                  );
                })}
              </ul>
            </React.Fragment>
          ))}
        </div>

        {onExpand ? (
          <button
            type="button"
            onClick={onExpand}
            aria-label="Expand sidebar"
            title="Expand sidebar"
            className="mt-1 inline-flex size-10 shrink-0 items-center justify-center rounded-2xl bg-muted text-muted-foreground transition-[border-radius,colors] duration-200 hover:rounded-[1.15rem] hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <PanelLeftOpen className="size-4" aria-hidden="true" />
          </button>
        ) : null}

        {footer ? (
          <div
            data-sidebar-rail-footer
            className={cn(
              "flex w-full shrink-0 flex-col items-center gap-1 border-t border-border/60 pt-1.5",
              onExpand ? "mt-1" : "mt-auto",
            )}
          >
            {footer}
          </div>
        ) : null}
      </nav>
    </TooltipProvider>
  );
}

function RailAppLink({
  app,
  pathname,
  search,
  count,
  scale,
  onHoverChange,
}: {
  app: SidebarRailApp;
  pathname: string | null;
  search: string;
  count?: number;
  /** Fisheye transform scale (1 = rest). Applied to the squircle only. */
  scale: number;
  onHoverChange: (href: string | null) => void;
}) {
  const active = isSidebarRailAppActive(app, pathname, search);
  const current = active ? "page" : undefined;
  const imageSrc = isImageIconSource(app.icon) ? app.icon : null;
  const Glyph = !imageSrc && isComponentIcon(app.icon) ? app.icon : null;
  const badge =
    count != null && count > 0 ? (
      <span
        data-rail-count
        className={cn(
          "pointer-events-none absolute -right-0.5 -top-0.5 z-10 rounded-full px-1 py-px",
          "text-[9px] font-semibold leading-none tabular-nums",
          active
            ? "bg-primary-foreground text-primary"
            : "bg-background text-muted-foreground ring-1 ring-border",
        )}
      >
        {formatCount(count)}
      </span>
    ) : null;

  // Discord-like squircle: rounded-2xl at rest, slightly rounder toward a
  // circle on hover; active fills with the brand primary. Colored image
  // icons keep their baked-in colours on both states (like the dock).
  // Fisheye scale is a transform so layout / active pill stay put.
  const squircleClass = cn(
    "relative mx-auto flex size-10 flex-col items-center justify-center gap-0.5",
    "rounded-2xl transition-[border-radius,background-color,color,box-shadow,transform] duration-200 ease-out",
    "origin-center will-change-transform motion-reduce:transition-[border-radius,background-color,color,box-shadow]",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
    active
      ? "rounded-[1.15rem] bg-primary text-primary-foreground shadow-sm"
      : "bg-muted/80 text-muted-foreground group-hover/rail:rounded-[1.15rem] group-hover/rail:bg-accent group-hover/rail:text-foreground",
  );

  const squircleStyle =
    scale === 1
      ? undefined
      : ({
          transform: `scale(${scale})`,
          zIndex: Math.round(scale * 20),
        } satisfies React.CSSProperties);

  const content = (
    <>
      {badge}
      {imageSrc ? (
        <Image
          src={imageSrc}
          alt=""
          width={20}
          height={20}
          className="size-5 shrink-0 object-contain"
          unoptimized
          data-rail-colored-icon
          aria-hidden="true"
        />
      ) : Glyph ? (
        <Glyph className="size-4 shrink-0" aria-hidden="true" />
      ) : null}
      <span className="max-w-[3rem] truncate px-0.5 text-[10px] font-medium leading-none tracking-tight opacity-90">
        {app.shortTitle}
      </span>
    </>
  );

  const trigger = app.reloadDocument ? (
    <a
      href={app.href}
      className={squircleClass}
      style={squircleStyle}
      aria-label={app.title}
      aria-current={current}
      data-rail-squircle
      data-rail-scale={scale === 1 ? undefined : String(scale)}
    >
      {content}
    </a>
  ) : (
    <Link
      href={app.href}
      className={squircleClass}
      style={squircleStyle}
      aria-label={app.title}
      aria-current={current}
      data-rail-squircle
      data-rail-scale={scale === 1 ? undefined : String(scale)}
    >
      {content}
    </Link>
  );

  return (
    <div
      className="group/rail relative flex w-full justify-center"
      onPointerEnter={() => onHoverChange(app.href)}
      onFocusCapture={() => onHoverChange(app.href)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          onHoverChange(null);
        }
      }}
    >
      {/* Left-edge pill: short on hover, tall when active (Discord indicator). */}
      <span
        aria-hidden="true"
        data-rail-pill
        data-active={active || undefined}
        className={cn(
          "pointer-events-none absolute left-0 top-1/2 w-1 -translate-y-1/2 rounded-r-full bg-foreground",
          "transition-[height,opacity] duration-200 ease-out",
          active
            ? "h-8 opacity-100"
            : "h-1.5 opacity-0 group-hover/rail:h-4 group-hover/rail:opacity-100 group-focus-within/rail:h-4 group-focus-within/rail:opacity-100",
        )}
      />
      <Tooltip>
        <TooltipTrigger asChild>{trigger}</TooltipTrigger>
        <TooltipContent
          side="right"
          sideOffset={12}
          className="max-w-56 rounded-lg border border-border/40 px-3 py-2 text-left shadow-md"
          data-rail-tooltip={app.href}
        >
          <p className="text-sm font-semibold leading-snug">{app.title}</p>
          <p className="mt-0.5 text-xs font-normal leading-snug text-background/80">
            {app.description}
          </p>
        </TooltipContent>
      </Tooltip>
    </div>
  );
}
