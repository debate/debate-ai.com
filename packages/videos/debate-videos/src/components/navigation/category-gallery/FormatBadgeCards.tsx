/**
 * @fileoverview The four main format cards — College Policy, HS Policy,
 * Forum and Individual — each just a logo, a label and a video count. They
 * open the lecture library's category bar and sit at the top of every
 * division page (`/videos/college`, `/videos/policy`, `/videos/pf`,
 * `/videos/ld`), the open one drawn selected. The Hall of Fame trophy card
 * sits in the same bordered card frame before College Policy and opens
 * Greatest of All Time 300 (`{@link GOAT_CATEGORY_PLAYLIST_HREF}`). Styles
 * hidden in results preferences are omitted from the row.
 */

"use client";

import React from "react";
import Link from "next/link";
import { Landmark } from "lucide-react";
import { DIVISION_CONFIG, type Division } from "@debate-ai/rankings/src/leaderboard/leaderboardUtils";
import { cn } from "../../../ui/lib/utils";
import type { DebateStyle } from "../../../types/videos";
import { useVideoResultsPreferences } from "../../../hooks/useVideoResultsPreferences";
import { GREATEST_OF_ALL_TIME_ID } from "../../../data/premade-playlists";
import { videoPlaylistLibraryPath } from "../../../state/videoPlaylists";
import { VIDEO_GOAT_LINK } from "../sidebar-nav/sidebar-video-links";
import { GoatTrophyButton } from "./GoatTrophyButton";
import { NewVideoCountBadge } from "./NewVideoCountBadge";

/**
 * Where the Hall of Fame / GOAT trophy card in the video categories opens:
 * My Playlists on Greatest of All Time 300, not the `/videos/goat` collection.
 * Built from the playlist helpers so the query stays in step with other
 * playlist links.
 */
export const GOAT_CATEGORY_PLAYLIST_HREF = videoPlaylistLibraryPath(GREATEST_OF_ALL_TIME_ID);

/** One of the main round collections shown as a card at the top of the bar. */
export interface MainFormatBadge {
  id: string;
  title: string;
  href: string;
  /** Rankings division whose logo the card reuses. */
  division: Division;
  /** Debate style the card's division page filters to. */
  style: DebateStyle;
}

/** The cards, in display order. */
export const MAIN_FORMAT_BADGES: MainFormatBadge[] = [
  { id: "college", title: "College Policy", href: "/videos/college", division: "NDT", style: 4 },
  { id: "policy", title: "HS Policy", href: "/videos/policy", division: "VCX", style: 1 },
  { id: "pf", title: "Forum", href: "/videos/pf", division: "VPF", style: 2 },
  { id: "ld", title: "Individual", href: "/videos/ld", division: "VLD", style: 3 },
];

/** Shared frame for Hall of Fame and the four format badges. */
export const FORMAT_BADGE_CARD_CLASS =
  "group flex h-full flex-col items-center gap-0.5 overflow-hidden rounded-lg border-[0.75px] border-border bg-background text-center shadow-sm transition-colors hover:border-primary/50 hover:bg-accent";

const DIVISION_LOGOS: Record<string, string> = Object.fromEntries(
  DIVISION_CONFIG.map((config) => [config.value, config.logoSrc]),
);

/** The card id of the division page a debate style filter belongs to. */
export function formatBadgeIdForStyle(style: DebateStyle | "" | null | undefined): string | undefined {
  if (!style) return undefined;
  return MAIN_FORMAT_BADGES.find((badge) => badge.style === style)?.id;
}

interface FormatBadgeCardsProps {
  /** Video totals keyed by card id (`college`, `policy`, `pf`, `ld`, `topPicks`). */
  counts?: Record<string, number | undefined>;
  /**
   * Unwatched videos published in the last two weeks, keyed like {@link counts}.
   * Drawn as a yellow number badge beside the total when greater than zero.
   */
  newCounts?: Record<string, number | undefined>;
  /** Id of the card to draw selected: the division page being viewed. */
  activeId?: string;
}

/** The row of four format cards, with the Hall of Fame trophy card before College Policy. */
export function FormatBadgeCards({ counts, newCounts, activeId }: FormatBadgeCardsProps) {
  const { hiddenStyles } = useVideoResultsPreferences();
  const badges = MAIN_FORMAT_BADGES.filter((badge) => !hiddenStyles.has(badge.style));

  return (
    <ul aria-label="Main categories" className="flex flex-wrap items-start gap-2">
      <GoatTrophyBadgeCard count={counts?.topPicks} newCount={newCounts?.topPicks} />
      {badges.map((badge) => (
        <FormatBadgeLink
          key={badge.id}
          badge={badge}
          count={counts?.[badge.id]}
          newCount={newCounts?.[badge.id]}
          isActive={activeId === badge.id}
        />
      ))}
    </ul>
  );
}

/** Hall of Fame card: same frame as the format badges; opens Greatest of All Time 300. */
function GoatTrophyBadgeCard({ count, newCount }: { count?: number; newCount?: number }) {
  return (
    <li className="list-none">
      <Link
        href={GOAT_CATEGORY_PLAYLIST_HREF}
        scroll={false}
        prefetch={false}
        aria-label={VIDEO_GOAT_LINK.title}
        className={FORMAT_BADGE_CARD_CLASS}
      >
        {/* Parent Link owns navigation; trophy only celebrates on hover. */}
        <GoatTrophyButton
          href={false}
          className="relative z-20 inline-block h-24 w-24 shrink-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
        />
        <span className="whitespace-nowrap text-sm font-semibold leading-tight text-foreground">
          {VIDEO_GOAT_LINK.title}
        </span>
        {(count !== undefined || (newCount != null && newCount > 0)) && (
          <span className="inline-flex items-center gap-0.5">
            {count !== undefined && (
              <span className="rounded-full bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground">
                {count}
              </span>
            )}
            <NewVideoCountBadge count={newCount} />
          </span>
        )}
      </Link>
    </li>
  );
}

/** A main-collection card: the rankings logo (or a glyph) over its name and count. */
function FormatBadgeLink({
  badge,
  count,
  newCount,
  isActive,
}: {
  badge: MainFormatBadge;
  count?: number;
  newCount?: number;
  isActive: boolean;
}) {
  const logo = DIVISION_LOGOS[badge.division];
  return (
    <li className="list-none">
      <Link
        href={badge.href}
        scroll={false}
        prefetch={false}
        aria-current={isActive ? "page" : undefined}
        className={cn(
          FORMAT_BADGE_CARD_CLASS,
          isActive && "border-primary bg-primary/10 hover:bg-primary/15",
        )}
      >
        {logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logo} alt="" className="h-24 w-24 object-contain" loading="lazy" />
        ) : (
          <Landmark className="h-24 w-24 text-muted-foreground" aria-hidden />
        )}
        <span className="whitespace-nowrap text-sm font-semibold leading-tight text-foreground">
          {badge.title}
        </span>
        {(count !== undefined || (newCount != null && newCount > 0)) && (
          <span className="inline-flex items-center gap-0.5">
            {count !== undefined && (
              <span className="rounded-full bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground">
                {count}
              </span>
            )}
            <NewVideoCountBadge count={newCount} />
          </span>
        )}
      </Link>
    </li>
  );
}
