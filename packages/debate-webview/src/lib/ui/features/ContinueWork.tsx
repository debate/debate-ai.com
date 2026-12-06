"use client";

/**
 * "Continue where you left off": the signed-in user's most recently updated
 * docs, flows, rounds and practice debates, pulled from their account's SQL
 * rows by `GET /api/settings/saved-data/recent`, as an auto-scrolling marquee
 * of tiles at the top of the homepage (same ticker as Latest videos / Latest
 * outline files). Signed-out visitors (401), an empty account, or any failed
 * fetch render nothing, so the homepage looks the same as before. The strip
 * reloads when the tab is shown again (at most every
 * `RECENT_WORK_REFRESH_MIN_MS`), so work saved in another tab appears without
 * a page reload; a refresh that fails keeps the tiles already shown.
 *
 * Shared helpers live in `./recent-work` (also used by the command palette);
 * this module re-exports the ones older tests still import from here.
 */

import { useEffect, useState } from "react";
import { Marquee } from "./effects";
import {
  RECENT_WORK_URL,
  isRecentWorkRefreshDue,
  loadRecentWork,
  recentKindIcon,
  recentKindLabel,
  relativeTime,
  type RecentWorkItem,
} from "./recent-work";

export {
  RECENT_WORK_MANAGE_HREF,
  RECENT_WORK_URL,
  parseRecentWork,
  recentKindLabel,
  relativeTime,
  type RecentWorkItem,
  type RecentWorkKind,
} from "./recent-work";

/** The tiles themselves; renders nothing for an empty list. */
export function ContinueWorkStrip({ items, now }: { items: readonly RecentWorkItem[]; now?: number }) {
  if (items.length === 0) return null;
  return (
    <section className="mb-6 w-full" aria-label="Continue where you left off" data-testid="continue-work">
      <Marquee durationSeconds={48}>
        {items.map((item) => {
          const label = recentKindLabel(item.kind);
          const Icon = recentKindIcon(item.kind);
          return (
            <a
              key={`${item.kind}-${item.id}`}
              href={item.href ?? undefined}
              title={item.title}
              className="flex w-[190px] shrink-0 flex-col gap-1 rounded-lg border border-border bg-card p-3 text-left transition-colors hover:bg-accent"
            >
              <span className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-muted-foreground">
                <Icon className="size-3.5" aria-hidden />
                {label}
              </span>
              <span className="line-clamp-1 text-sm font-semibold text-foreground">{item.title}</span>
              <span className="text-xs text-muted-foreground">{relativeTime(item.updatedAt, now)}</span>
            </a>
          );
        })}
      </Marquee>
    </section>
  );
}

/**
 * Fetches the signed-in user's recent work and renders {@link ContinueWorkStrip}.
 * Loads once on mount and again whenever the tab becomes visible after at least
 * `RECENT_WORK_REFRESH_MIN_MS`. Only the newest request may update the tiles;
 * a refresh that couldn't load (`null`) leaves them as they were, while a
 * signed-out answer (`[]`) hides the strip.
 */
export function ContinueWork() {
  const [items, setItems] = useState<RecentWorkItem[]>([]);
  useEffect(() => {
    let disposed = false;
    let controller: AbortController | null = null;
    let lastLoadAt = 0;
    const load = () => {
      controller?.abort();
      const current = new AbortController();
      controller = current;
      lastLoadAt = Date.now();
      void loadRecentWork(RECENT_WORK_URL, current.signal).then((next) => {
        // Only the newest request counts; `null` (couldn't load) keeps the tiles shown so far.
        if (disposed || controller !== current || next === null) return;
        setItems(next);
      });
    };
    const onVisibilityChange = () => {
      if (isRecentWorkRefreshDue(lastLoadAt, Date.now(), document.visibilityState)) load();
    };
    load();
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      disposed = true;
      controller?.abort();
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);
  return <ContinueWorkStrip items={items} />;
}
