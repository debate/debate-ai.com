"use client";

/**
 * "Continue where you left off": the signed-in user's most recently updated
 * docs, flows, rounds and practice debates, pulled from their account's SQL
 * rows by `GET /api/settings/saved-data/recent`, as one row of tiles at the
 * top of the homepage. Signed-out visitors (401), an empty account, or any
 * failed fetch render nothing, so the homepage looks the same as before.
 *
 * Shared helpers live in `./recent-work` (also used by the command palette);
 * this module re-exports the ones older tests still import from here.
 */

import { useEffect, useState } from "react";
import {
  RECENT_WORK_MANAGE_HREF,
  RECENT_WORK_URL,
  fetchRecentWork,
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
    <section className="mb-6 w-full" aria-labelledby="continue-work-heading" data-testid="continue-work">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h2 id="continue-work-heading" className="text-sm font-semibold text-foreground">
          Continue where you left off
        </h2>
        <a href={RECENT_WORK_MANAGE_HREF} className="text-xs text-muted-foreground hover:text-foreground hover:underline">
          Manage saved work
        </a>
      </div>
      <ul className="flex gap-3 overflow-x-auto pb-1">
        {items.map((item) => {
          const label = recentKindLabel(item.kind);
          const Icon = recentKindIcon(item.kind);
          return (
            <li key={`${item.kind}-${item.id}`} className="shrink-0">
              <a
                href={item.href ?? undefined}
                title={item.title}
                className="flex w-[190px] flex-col gap-1 rounded-lg border border-border bg-card p-3 text-left transition-colors hover:bg-accent"
              >
                <span className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-muted-foreground">
                  <Icon className="size-3.5" aria-hidden />
                  {label}
                </span>
                <span className="line-clamp-1 text-sm font-semibold text-foreground">{item.title}</span>
                <span className="text-xs text-muted-foreground">{relativeTime(item.updatedAt, now)}</span>
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Fetches the signed-in user's recent work and renders {@link ContinueWorkStrip}. */
export function ContinueWork() {
  const [items, setItems] = useState<RecentWorkItem[]>([]);
  useEffect(() => {
    let cancelled = false;
    // Signed out, offline or a server error all resolve to [], so the strip just stays hidden.
    void fetchRecentWork(RECENT_WORK_URL).then((next) => {
      if (!cancelled) setItems(next);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return <ContinueWorkStrip items={items} />;
}
