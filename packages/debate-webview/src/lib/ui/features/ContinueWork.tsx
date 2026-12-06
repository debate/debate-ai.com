"use client";

/**
 * "Continue where you left off": the signed-in user's most recently updated
 * docs, flows, rounds and practice debates, pulled from their account's SQL
 * rows by `GET /api/settings/saved-data/recent`, as one row of tiles at the
 * top of the homepage. Signed-out visitors (401), an empty account, or any
 * failed fetch render nothing, so the homepage looks the same as before.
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

/** Kinds the recent feed returns; mirrors `RECENT_WORK_KINDS` in the app's `lib/saved-data/saved-recent-work.ts`. */
export type RecentWorkKind = "docs" | "flows" | "rounds" | "practiceRounds";

/** One item of the recent feed, as the route returns it. */
export interface RecentWorkItem {
  id: number;
  kind: RecentWorkKind;
  title: string;
  updatedAt: string;
  href: string | null;
}

/** Endpoint the strip reads from. */
export const RECENT_WORK_URL = "/api/settings/saved-data/recent?limit=8";

/** Where the "Manage" link points: Settings' saved-data section. */
export const RECENT_WORK_MANAGE_HREF = "/settings#saved-data";

const KIND_META: Record<RecentWorkKind, { label: string; icon: ComponentType<{ className?: string }> }> = {
  docs: { label: "Doc", icon: FileText },
  flows: { label: "Flow", icon: Network },
  rounds: { label: "Round", icon: Swords },
  practiceRounds: { label: "vs AI", icon: Bot },
};

const KINDS = Object.keys(KIND_META) as RecentWorkKind[];

/** Short label for a kind's chip ("Doc", "Flow", "Round", "vs AI"). */
export function recentKindLabel(kind: RecentWorkKind): string {
  return KIND_META[kind].label;
}

/** "just now" / "5 min ago" / "3 h ago" / "yesterday" / "4 days ago" / a date, for an ISO timestamp. */
export function relativeTime(iso: string, now: number = Date.now()): string {
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return "";
  const minutes = Math.max(0, Math.floor((now - then) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "yesterday";
  if (days < 30) return `${days} days ago`;
  return new Date(then).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

/** Keeps only well-formed items with a link, so a malformed response can't break the homepage. */
export function parseRecentWork(body: unknown): RecentWorkItem[] {
  const items = (body as { items?: unknown } | null)?.items;
  if (!Array.isArray(items)) return [];
  return items.filter(
    (i): i is RecentWorkItem =>
      !!i &&
      typeof i === "object" &&
      typeof (i as RecentWorkItem).id === "number" &&
      KINDS.includes((i as RecentWorkItem).kind) &&
      typeof (i as RecentWorkItem).title === "string" &&
      typeof (i as RecentWorkItem).updatedAt === "string" &&
      typeof (i as RecentWorkItem).href === "string",
  );
}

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
