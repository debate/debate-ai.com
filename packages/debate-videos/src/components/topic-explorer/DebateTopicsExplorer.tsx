/**
 * @fileoverview Browsable, searchable timeline of every season's debate
 * resolutions (Policy, College/NDT, LD, PF) alongside that year's video
 * numbers, for the Topics & Statistics page (`/practice/statistics`).
 * @module components/topic-explorer/DebateTopicsExplorer
 */

"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Search, X } from "lucide-react";
import { topicSignupHref } from "@debate-ai/rankings/src/topics/topic-signup-link";
import { buildCardsSearchHref } from "@debate-ai/research-evidence/src/lib/search-query";
import { Input } from "../../ui/primitives/input";
import { Button } from "../../ui/primitives/button";
import { Badge } from "../../ui/primitives/badge";
import { Timeline, type TimelineEntry } from "../timeline/Timeline";
import { DEBATE_STYLE_LABELS, type DebateStyle } from "../../types/videos";
import {
  getStyleTopicItems,
  getStyleTopicText,
  type DebateTopicYear,
  type TopicItem,
} from "@debate-ai/rankings/src/topics/debate-topics";
import { NextSeasonPanel } from "./TopicAreasExplorer";
import { nextPollSeason, seasonRangeLabel } from "../../lib/topic-areas/topic-area-poll";

/** Display order: Policy, College (NDT), LD, PF. */
const EXPLORER_STYLES: DebateStyle[] = [1, 4, 3, 2];

/** Each explorer style's value for the CARDS search's `event` filter; styles
 *  without topics (WSD, ACC, Misc) have none. */
const STYLE_SEARCH_EVENT: Partial<Record<DebateStyle, string>> = {
  1: "CX",
  2: "PF",
  3: "LD",
  4: "NDT",
};

/** The `/research/cards` search for one resolution: its short title (or, untitled, its
 *  full text) as the term, narrowed to that season and format. Every card,
 *  outline and round in that slice of the corpus comes back. Exported for its
 *  own unit test. */
export function topicSearchHref(year: DebateTopicYear["year"], style: DebateStyle, item: TopicItem): string {
  return buildCardsSearchHref({
    q: item.title ?? item.text,
    year,
    event: STYLE_SEARCH_EVENT[style],
  });
}

/** The Practice Debates sign-up for one resolution: sign up to debate it, find
 *  partners or a research squad, and add research. Exported for its own unit test. */
export function topicSignupHrefFor(year: DebateTopicYear["year"], style: DebateStyle, item: TopicItem): string {
  return topicSignupHref({
    text: item.text,
    format: DEBATE_STYLE_LABELS[style],
    source: `${year} ${DEBATE_STYLE_LABELS[style]}${item.month ? ` (${item.month})` : ""}`,
  });
}

/** One year's row of `/api/youtube-stats`'s `byYear`. */
export interface YearVideoStats {
  year: string;
  totalViews: number;
  videoCount: number;
  avgViewsPerVideo: number;
}

export interface DebateTopicsExplorerProps {
  /** Every season's resolutions, from `/api/videos/meta`'s `topics` field.
   *  `undefined` while that request is still in flight. */
  topics: DebateTopicYear[] | undefined;
  /** `/api/youtube-stats`'s `byYear`, when that optional fetch resolved —
   *  shown in each year's pane. Omitted, the panes carry topics only. */
  videoStatsByYear?: YearVideoStats[];
  /** Year selected on first render; defaults to the newest season with
   *  resolutions (not the upcoming one). */
  defaultYear?: DebateTopicYear["year"];
  /** The upcoming season shown above the newest one, whose pane carries the
   *  ranked-choice topic-area poll instead of resolutions. Defaults to the
   *  season the poll is open for ({@link nextPollSeason}); dropped when the
   *  catalog already has resolutions for it. `null` hides it. */
  futureSeason?: number | null;
}

/** A timeline row: a season with resolutions, or the upcoming season's poll. */
type ExplorerRow = { kind: "year"; entry: DebateTopicYear } | { kind: "future"; season: number };

/** The style filter's own value type: every real `DebateStyle`, plus "all". */
export type StyleFilter = DebateStyle | "all";

/** True when any style's resolution title or text for `entry` contains `term`
 *  (already lowercased), or `entry.year` itself does. `styles` narrows which
 *  styles' text counts as a match — defaults to every explorer style, so a
 *  bare search box still searches everything. Exported for its own unit
 *  test, since a search box's filtering can't be driven through
 *  `renderToStaticMarkup`. */
export function entryMatches(entry: DebateTopicYear, term: string, styles: DebateStyle[] = EXPLORER_STYLES): boolean {
  if (String(entry.year).toLowerCase().includes(term)) return true;
  return styles.some((style) =>
    getStyleTopicItems(entry, style).some((item) =>
      [item.title, item.text, item.category].some((s) => (s ?? "").toLowerCase().includes(term)),
    ),
  );
}

/** True when `entry` should survive `styleFilter` — always true for "all",
 *  otherwise only when the entry actually has a resolution for that style
 *  (a year with no Policy topic drops out of "Policy" instead of showing an
 *  empty card). Exported for its own unit test, same reason as
 *  {@link entryMatches}. */
export function matchesStyleFilter(entry: DebateTopicYear, styleFilter: StyleFilter): boolean {
  if (styleFilter === "all") return true;
  return !!getStyleTopicText(entry, styleFilter);
}

/** A resolution's start month as the short label under its style badge:
 *  every full month name cut to its first three letters, so "September"
 *  reads "Sep" and "September/October" reads "Sep/Oct". Already-short values
 *  pass through. Exported for its own unit test. */
export function shortMonth(month: string): string {
  return month.replace(
    /\b(January|February|March|April|May|June|July|August|September|October|November|December)\b/gi,
    (name) => name.slice(0, 3),
  );
}

const compactNumber = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

/**
 * A timeline of debate resolutions — a rail of every year beside the
 * selected year's topics and video numbers — filterable by year, topic text
 * or style. Pure presentational component — `topics` is passed down from
 * {@link LecturesPage}'s own `/api/videos/meta` fetch (`useVideoMeta`) so
 * this doesn't duplicate that request.
 */
export function DebateTopicsExplorer({
  topics,
  videoStatsByYear,
  defaultYear,
  futureSeason = nextPollSeason(),
}: DebateTopicsExplorerProps) {
  const [search, setSearch] = useState("");
  const [styleFilter, setStyleFilter] = useState<StyleFilter>("all");
  // Held as the year, not an index, so the selection survives filtering.
  const [activeYear, setActiveYear] = useState<string | undefined>(
    defaultYear === undefined ? undefined : String(defaultYear),
  );

  const sortedYears = useMemo(
    () => [...(topics ?? [])].sort((a, b) => Number(b.year) - Number(a.year)),
    [topics],
  );

  const visibleStyles = styleFilter === "all" ? EXPLORER_STYLES : [styleFilter];

  const filteredYears = useMemo(() => {
    const term = search.trim().toLowerCase();
    return sortedYears.filter((entry) => {
      if (!matchesStyleFilter(entry, styleFilter)) return false;
      if (!term) return true;
      return entryMatches(entry, term, visibleStyles);
    });
  }, [sortedYears, search, styleFilter, visibleStyles]);

  const statsByYear = useMemo(
    () => new Map((videoStatsByYear ?? []).map((row) => [String(row.year), row])),
    [videoStatsByYear],
  );

  // The upcoming season sits above the newest one, unless its resolutions are
  // already in the catalog or a search term rules its year out.
  const showFuture =
    futureSeason != null &&
    sortedYears.length > 0 &&
    !sortedYears.some((entry) => Number(entry.year) >= futureSeason) &&
    (search.trim() === "" || String(futureSeason).includes(search.trim().toLowerCase()));

  const rows: ExplorerRow[] = [
    ...(showFuture ? [{ kind: "future" as const, season: futureSeason! }] : []),
    ...filteredYears.map((entry) => ({ kind: "year" as const, entry })),
  ];

  const timelineItems: TimelineEntry[] = rows.map((row) => {
    const year = String(row.kind === "future" ? row.season : row.entry.year);
    return { key: year, label: year };
  });
  const selectedIndex = timelineItems.findIndex((item) => item.key === activeYear);
  // Nothing picked yet: open on the newest season with resolutions.
  const activeIndex = selectedIndex >= 0 ? selectedIndex : Math.min(showFuture ? 1 : 0, timelineItems.length - 1);

  const renderFuture = (season: number) => (
    <div className="grid w-full grid-cols-1 items-start gap-6 lg:grid-cols-11">
      <div className="flex flex-col items-start gap-3 lg:col-span-4 xl:ps-10">
        <Badge variant="secondary" className="h-6 rounded-full px-2 py-1 font-normal">
          Next season
        </Badge>
        <h3 className="text-2xl font-semibold tracking-tight text-foreground">{season}</h3>
        <p className="max-w-sm text-sm text-muted-foreground">
          The {seasonRangeLabel(season)} resolutions haven&apos;t been announced yet. Vote for the topic areas you&apos;d most
          like to debate.
        </p>
      </div>
      <div className="lg:col-span-7">
        <NextSeasonPanel season={season} />
      </div>
    </div>
  );

  const renderYear = (item: TimelineEntry, index: number) => {
    const row = rows[index]!;
    if (row.kind === "future") return renderFuture(row.season);
    const entry = row.entry;
    const stats = statsByYear.get(item.key);
    return (
      <div className="flex w-full flex-col gap-4">
        {/* Season + video stats sit in one row above the resolutions, so the
            topics take the full width instead of sharing it with a sidebar. */}
        <dl className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
          {[
            ["Season", entry.year] as const,
            ...(stats
              ? ([
                  ["Videos", compactNumber.format(Number(stats.videoCount))],
                  ["Views", compactNumber.format(Number(stats.totalViews))],
                  ["Avg views", compactNumber.format(Number(stats.avgViewsPerVideo))],
                ] as const)
              : []),
          ].map(([label, value]) => (
            <div key={label} className="flex items-baseline gap-1.5">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="text-lg font-semibold tabular-nums text-foreground">{value}</dd>
            </div>
          ))}
        </dl>

        <div className="flex flex-col gap-4">
          {visibleStyles.map((style) => {
            const items = getStyleTopicItems(entry, style);
            if (items.length === 0) return null;
            return (
              <ul key={style} className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-2 gap-y-1 text-sm">
                {items.map((topic, i) => (
                  <li key={i} className="contents">
                    <div className="flex flex-col items-center gap-0.5">
                      {i === 0 && (
                        <Badge variant="outline" className="mt-0.5 shrink-0">
                          {DEBATE_STYLE_LABELS[style]}
                        </Badge>
                      )}
                      {topic.month && (
                        <span className={`text-xs text-muted-foreground${i === 0 ? "" : " mt-0.5"}`}>
                          {shortMonth(topic.month)}
                        </span>
                      )}
                    </div>
                    <div className="flex items-start gap-1">
                    <Link
                      href={topicSignupHrefFor(entry.year, style, topic)}
                      title="Sign up to debate this resolution, find partners or a research squad"
                      className="block min-w-0 flex-1 whitespace-pre-line rounded-sm text-muted-foreground hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {topic.title && (
                        <span className="font-medium text-foreground">
                          {topic.emoji && <span aria-hidden="true">{topic.emoji} </span>}
                          {topic.title}
                          {": "}
                        </span>
                      )}
                      {topic.text}
                      {topic.category && (
                        <span className="ml-1.5 inline-block whitespace-nowrap rounded-full border border-border px-1.5 align-middle text-[10px] leading-4 text-muted-foreground">
                          {topic.category}
                        </span>
                      )}
                    </Link>
                    <Link
                      href={topicSearchHref(entry.year, style, topic)}
                      title={`Search ${entry.year} ${DEBATE_STYLE_LABELS[style]} cards, outlines and rounds`}
                      aria-label={`Search ${entry.year} ${DEBATE_STYLE_LABELS[style]} cards, outlines and rounds`}
                      className="mt-0.5 shrink-0 rounded-sm p-0.5 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Search className="h-3.5 w-3.5" />
                    </Link>
                    </div>
                  </li>
                ))}
              </ul>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-lg font-semibold">1000 Topics 100 Years 10 Formats 1 Winner</h2>
        <div className="relative w-full sm:max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            type="text"
            placeholder="Search year or topic…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 pr-8 h-9"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              aria-label="Clear search"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      <div className="mb-6 flex flex-wrap gap-2" role="group" aria-label="Filter by style">
        <Button
          type="button"
          size="sm"
          variant={styleFilter === "all" ? "default" : "outline"}
          aria-pressed={styleFilter === "all"}
          onClick={() => setStyleFilter("all")}
        >
          All
        </Button>
        {EXPLORER_STYLES.map((style) => (
          <Button
            key={style}
            type="button"
            size="sm"
            variant={styleFilter === style ? "default" : "outline"}
            aria-pressed={styleFilter === style}
            onClick={() => setStyleFilter(style)}
          >
            {DEBATE_STYLE_LABELS[style]}
          </Button>
        ))}
      </div>

      {topics === undefined ? (
        <p className="text-sm text-muted-foreground">Loading topics…</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {sortedYears.length === 0 ? "No debate topics are available yet." : "No topics match your search or filter."}
        </p>
      ) : (
        <Timeline
          label="Debate seasons"
          items={timelineItems}
          activeIndex={activeIndex}
          onActiveIndexChange={(i) => setActiveYear(timelineItems[i]?.key)}
          renderContent={renderYear}
        />
      )}
    </div>
  );
}
