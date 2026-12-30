/**
 * @fileoverview The sidebar half-collapsed into a Discord-like narrow rail of
 * squircle icons — one per main Debate / Research / Learn app.
 *
 * Interaction chrome (not a Discord theme): rounded-square icons, a left-edge
 * pill that grows for the active app, compact vertical stacking of Debate,
 * Research, and Learn apps (no bar separators), and a rounded tooltip to
 * the right with the full app name plus a short description. Hovering the
 * rail applies the same continuous fisheye curve as the app dock (scale from
 * pointer distance, neighbour falloff, 1.6× cap) at a milder ~1.36× peak; the
 * active pill stays outside the transform. Brand colours stay the app's
 * (`primary` / `muted` / `foreground`). Most squircles draw colored
 * `@debate-ai/icons/app-icons` assets (Videos / QwkSearch style); Lucide
 * glyphs fill gaps. Lectures keeps its library count badge (e.g. `3.0k`) on
 * the squircle. On editor / `/docs` routes a secondary column still carries
 * document / fdocs panels beside the rail.
 *
 * Hidden below `md`, like the wide sidebar: phones keep the dock's drawer.
 *
 * @module components/sidebar-nav/SidebarIconRail
 */

"use client";

import React, {
  Suspense,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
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
import {
  RAIL_DISTANCE,
  RAIL_ICON_SIZE,
  RAIL_MAGNIFICATION,
  createPointerY,
  railPeakScale,
  scaleAt,
  type PointerY,
} from "../../../ui/layout/sidebar-rail-fisheye";

export interface SidebarIconRailProps {
  /**
   * Pinned at the very foot of the rail — where the app puts its compact
   * account menu while the wide column that normally carries it is hidden.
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
        "border-r border-border bg-muted/50 py-1",
        className,
      )}
    />
  );
}

/**
 * Bumped when the cursor (re)enters the rail so each icon re-measures its
 * resting centre once — same pattern as the dock's measure tick.
 */
const RailMeasureContext = createContext(0);
const RailPointerContext = createContext<PointerY | null>(null);

/**
 * One shared, frame-throttled resize/scroll subscription for every rail icon
 * (mirrors the dock: avoid per-icon capture-phase scroll listeners).
 */
const layoutListeners = new Set<() => void>();
let layoutFrame = 0;

function runLayoutListeners() {
  layoutFrame = 0;
  for (const listener of layoutListeners) listener();
}

function onWindowLayoutChange() {
  if (layoutFrame) return;
  layoutFrame = requestAnimationFrame(runLayoutListeners);
}

function subscribeToLayoutChanges(listener: () => void): () => void {
  if (layoutListeners.size === 0) {
    window.addEventListener("resize", onWindowLayoutChange, { passive: true });
    window.addEventListener("scroll", onWindowLayoutChange, { passive: true, capture: true });
  }
  layoutListeners.add(listener);
  return () => {
    layoutListeners.delete(listener);
    if (layoutListeners.size > 0) return;
    window.removeEventListener("resize", onWindowLayoutChange);
    window.removeEventListener("scroll", onWindowLayoutChange, { capture: true });
    if (layoutFrame) {
      cancelAnimationFrame(layoutFrame);
      layoutFrame = 0;
    }
  };
}

/** True only on pointers that can hover precisely — a mouse or trackpad. */
function useFinePointer() {
  const [fine, setFine] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const query = window.matchMedia("(hover: hover) and (pointer: fine)");
    const sync = () => setFine(query.matches);
    sync();
    query.addEventListener?.("change", sync);
    return () => query.removeEventListener?.("change", sync);
  }, []);

  return fine;
}

function usePointerY(): PointerY {
  const ref = useRef<PointerY | null>(null);
  if (!ref.current) ref.current = createPointerY();
  return ref.current;
}

function SidebarIconRailInner({
  footer,
  lectureCount: lectureCountProp,
  className,
}: SidebarIconRailProps) {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const groups = useMemo(() => getSidebarRailAppGroups(), []);
  const { counts } = useVideoMeta();
  const lectureCount = lectureCountProp ?? counts.lectures;
  const mousey = usePointerY();
  const finePointer = useFinePointer();
  const [measureTick, setMeasureTick] = useState(0);

  // `clientY`, not pageY: centres come from getBoundingClientRect (viewport).
  const handleMouseMove = useCallback(
    (event: React.MouseEvent<HTMLElement>) => {
      if (!finePointer) return;
      mousey.set(event.clientY);
    },
    [finePointer, mousey],
  );

  const handleMouseEnter = useCallback(() => {
    if (!finePointer) return;
    setMeasureTick((tick) => tick + 1);
  }, [finePointer]);

  const handleMouseLeave = useCallback(() => {
    mousey.set(Number.POSITIVE_INFINITY);
  }, [mousey]);

  return (
    <TooltipProvider delayDuration={200}>
      <RailMeasureContext.Provider value={measureTick}>
        <RailPointerContext.Provider value={finePointer ? mousey : null}>
          <nav
            aria-label="Apps"
            data-app-chrome
            data-sidebar-rail
            data-no-icon-hover=""
            style={{ width: SIDEBAR_RAIL_WIDTH }}
            className={cn(
              // `flex max-md:hidden` (not `hidden md:flex`): same docs.css trap as
              // ResizableSidebarLayout — a late `.hidden` without `md:flex`.
              "flex max-md:hidden sticky top-0 z-40 h-screen shrink-0 self-start flex-col items-center",
              "border-r border-border bg-muted/50 py-1 overflow-visible",
              className,
            )}
            onMouseMove={handleMouseMove}
            onMouseEnter={handleMouseEnter}
            onMouseLeave={handleMouseLeave}
          >
            <div
              data-sidebar-rail-scroll
              className="flex min-h-0 w-full flex-1 flex-col items-center overflow-y-auto overflow-x-hidden overscroll-y-contain [scrollbar-width:thin]"
            >
              <div
                data-sidebar-rail-center
                className="my-auto flex w-full flex-col items-center gap-px pt-2"
              >
                {groups.map((group) => (
                  <ul
                    key={group.id}
                    data-rail-group={group.id}
                    className="flex w-full flex-col items-center gap-px"
                  >
                    {group.apps.map((app) => (
                      <li key={app.href} className="w-full" data-rail-app={app.href}>
                        <RailAppLink
                          app={app}
                          pathname={pathname}
                          search={search}
                          count={app.href === "/lectures" ? lectureCount : undefined}
                        />
                      </li>
                    ))}
                  </ul>
                ))}
              </div>
            </div>

            {footer ? (
              <div
                data-sidebar-rail-footer
                className="mt-auto flex w-full shrink-0 flex-col items-center gap-0.5 border-t border-border/60 pt-1"
              >
                {footer}
              </div>
            ) : null}
          </nav>
        </RailPointerContext.Provider>
      </RailMeasureContext.Provider>
    </TooltipProvider>
  );
}

function RailAppLink({
  app,
  pathname,
  search,
  count,
}: {
  app: SidebarRailApp;
  pathname: string | null;
  search: string;
  count?: number;
}) {
  const active = isSidebarRailAppActive(app, pathname, search);
  const current = active ? "page" : undefined;
  const imageSrc = isImageIconSource(app.icon) ? app.icon : null;
  const Glyph = !imageSrc && isComponentIcon(app.icon) ? app.icon : null;
  const slotRef = useRef<HTMLDivElement>(null);
  const visualRef = useRef<HTMLElement>(null);
  const measureTick = useContext(RailMeasureContext);
  const mousey = useContext(RailPointerContext);
  const centerRef = useRef(0);
  const scaleTarget = railPeakScale(RAIL_ICON_SIZE, RAIL_MAGNIFICATION);

  const measure = useCallback(() => {
    const bounds = slotRef.current?.getBoundingClientRect();
    if (bounds) centerRef.current = bounds.top + bounds.height / 2;
  }, []);

  useLayoutEffect(() => {
    measure();
  }, [measure, measureTick]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    return subscribeToLayoutChanges(measure);
  }, [measure]);

  // Written straight to the visual layer — pointer motion never re-renders React.
  useEffect(() => {
    if (!mousey) return;
    const apply = (y: number) => {
      const node = visualRef.current;
      if (!node) return;
      const scale = scaleAt(y - centerRef.current, RAIL_DISTANCE, scaleTarget);
      node.style.transform = scale === 1 ? "none" : `scale(${scale})`;
      if (scale === 1) {
        node.removeAttribute("data-rail-scale");
        node.style.zIndex = "";
      } else {
        node.setAttribute("data-rail-scale", String(scale));
        node.style.zIndex = String(Math.round(scale * 20));
      }
    };
    apply(mousey.get());
    return mousey.subscribe(apply);
  }, [mousey, scaleTarget]);

  const badge =
    count != null && count > 0 ? (
      <span
        data-rail-count
        className={cn(
          "pointer-events-none absolute -right-2.5 -top-0.5 z-10 rounded-full px-1 py-px",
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
  // Fisheye scale is a transform on this visual layer only — the hit slot
  // stays a fixed size so neighbours never shove the click target.
  const squircleClass = cn(
    "pointer-events-none relative mx-auto flex flex-col items-center justify-center gap-0.5",
    // Tournament's longer label needs a wider pill; otherwise the active
    // primary fill stops at 44px and the white "T" / final "t" sit on the rail.
    // The 77px rail is too narrow for the old 5.5rem pill; Tournament uses
    // the full rail width so "Tournament" still fits without clipping.
    app.compactLabel ? "h-[44px] w-full" : "size-[44px]",
    "rounded-xl will-change-transform transition-[border-radius,background-color,color,box-shadow,transform] duration-150 ease-out",
    "origin-center motion-reduce:transition-[border-radius,background-color,color,box-shadow]",
    active
      ? "rounded-[1rem] bg-primary text-primary-foreground shadow-sm"
      : "bg-muted/80 text-muted-foreground group-hover/rail:rounded-[1rem] group-hover/rail:bg-accent group-hover/rail:text-foreground",
  );

  const content = (
    <>
      {badge}
      {imageSrc ? (
        <Image
          src={imageSrc}
          alt=""
          width={22}
          height={22}
          className="size-[22px] shrink-0 object-contain"
          unoptimized
          data-rail-colored-icon
          aria-hidden="true"
        />
      ) : Glyph ? (
        <Glyph className="size-[20px] shrink-0" aria-hidden="true" />
      ) : null}
      <span
        data-rail-label
        className={cn(
          "truncate font-medium leading-none tracking-tight opacity-90",
          // Tournament is longer than the other rail labels: drop a step below
          // the default `text-xs`, drop the 2px label padding, and let the word
          // use the 77px rail instead of the 4.5rem box that ellipsizes it.
          app.compactLabel ? "max-w-full px-0 text-[11px]" : "max-w-[4.5rem] px-0.5 text-xs",
        )}
      >
        {app.shortTitle}
      </span>
    </>
  );

  // Hit area: fixed `iconSize` box. The Link/anchor is the hit target; the
  // squircle inside is visual-only (`pointer-events-none`) so a magnified
  // neighbour cannot swallow this slot's click — same contract as DockIcon.
  // Compact Tournament uses a wider hit box so the full label stays clickable.
  const hitClass = cn(
    "relative mx-auto flex shrink-0 cursor-pointer items-center justify-center outline-none focus-visible:ring-2 focus-visible:ring-ring",
    app.compactLabel ? "h-[44px] w-full" : "size-[44px]",
  );

  const trigger = app.reloadDocument ? (
    <a
      href={app.href}
      className={hitClass}
      aria-label={app.title}
      aria-current={current}
      data-rail-hit
    >
      <span
        ref={visualRef as React.RefObject<HTMLSpanElement>}
        className={squircleClass}
        style={{ transform: "none" }}
        data-rail-squircle
      >
        {content}
      </span>
    </a>
  ) : (
    <Link
      href={app.href}
      className={hitClass}
      aria-label={app.title}
      aria-current={current}
      data-rail-hit
    >
      <span
        ref={visualRef as React.RefObject<HTMLSpanElement>}
        className={squircleClass}
        style={{ transform: "none" }}
        data-rail-squircle
      >
        {content}
      </span>
    </Link>
  );

  return (
    <div ref={slotRef} className="group/rail relative flex w-full justify-center">
      {/* Left-edge pill: short on hover, tall when active (Discord indicator). */}
      <span
        aria-hidden="true"
        data-rail-pill
        data-active={active || undefined}
        className={cn(
          "pointer-events-none absolute left-0 top-1/2 w-1 -translate-y-1/2 rounded-r-full bg-foreground",
          "transition-[height,opacity] duration-200 ease-out",
          active
            ? "h-10 opacity-100"
            : "h-2 opacity-0 group-hover/rail:h-5 group-hover/rail:opacity-100 group-focus-within/rail:h-5 group-focus-within/rail:opacity-100",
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
