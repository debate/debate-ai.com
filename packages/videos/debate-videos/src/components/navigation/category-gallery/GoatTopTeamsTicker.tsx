/**
 * @fileoverview A scrolling ticker of the best teams of all time, under the
 * trophy on the All Time Greatest Legends banner (on rankings All time
 * listings). One continuous loop runs the top 20 College Policy partnerships,
 * then the top 20 High School Policy teams, then the top 20 Forum (Public
 * Forum) teams, then the top 20 Individual (Lincoln-Douglas) debaters, and
 * repeats ({@link goatMarqueeTeams}). College teams come from the "All
 * seasons: NDT points" table in its default mode ("teams, with partners'
 * points"); the high school lists are the all-time high school teams per
 * event the rankings page's "All time" season shows. Each item shows the team
 * as the site names it (school logo, else school name, then the debaters'
 * last names), a "#1 ALL TIME" badge, its last year as a short corner badge
 * (`’05`), and links to the team's page, which lists its videos. Cards are
 * white so dark wordmark logos stay readable on the black banner.
 *
 * The NDT history loads after mount, so the banner renders without it and
 * the ticker fades in once ready. The list is drawn twice and slid left by
 * half its width for a seamless loop; the copy is hidden from screen readers
 * and the keyboard. Hovering or focusing pauses it, and readers who prefer
 * reduced motion get a still row they can scroll by hand.
 *
 * @module components/category-gallery/GoatTopTeamsTicker
 */

"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  loadNdtAllTimeTopTeams,
  type NdtAllTimeTopTeam,
} from "@debate-ai/rankings/src/leaderboard/profile/ndtAllTimeRanks";
import {
  loadHsAllTimeTeams,
  hsAllTimeTeams,
  type HsAllTimeEvent,
  type HsAllTimeTeam,
} from "@debate-ai/rankings/src/leaderboard/profile/hsAllTimeTeams";
import { teamHref } from "@debate-ai/rankings/src/leaderboard/profile/rankingProfileHelpers";
import { TeamLabel } from "@debate-ai/rankings/src/leaderboard/team-label/TeamLabel";

/** How many teams each division contributes to the ticker. */
export const GOAT_TICKER_TEAMS = 20;

/** The ticker's divisions, in loop order. */
export type GoatTickerDivision = "College Policy" | "HS Policy" | "Forum" | "Individual";

/** The high school event each non-college division shows. */
export const GOAT_TICKER_HS_EVENTS: Record<Exclude<GoatTickerDivision, "College Policy">, HsAllTimeEvent> = {
  "HS Policy": "Policy",
  Forum: "Public Forum",
  Individual: "Lincoln-Douglas",
};

/** One card in the ticker: a college partnership or a high school team or debater. */
export type GoatTickerTeam = NdtAllTimeTopTeam & { division?: GoatTickerDivision };

/** Seconds per team for one full loop, so the speed stays even whatever the count. */
const SECONDS_PER_TEAM = 3.5;

const TICKER_CSS = `
.goat-ticker-track { animation: goat-ticker-scroll var(--goat-ticker-duration, 70s) linear infinite; }
.goat-ticker:hover .goat-ticker-track, .goat-ticker:focus-within .goat-ticker-track { animation-play-state: paused; }
@keyframes goat-ticker-scroll { from { transform: translateX(0); } to { transform: translateX(-50%); } }
@media (prefers-reduced-motion: reduce) {
  .goat-ticker { overflow-x: auto; }
  .goat-ticker-track { animation: none; }
  .goat-ticker-copy { display: none; }
}
`;

/** The team's last NDT year as its last two digits: `2005` → `’05`. */
export function lastYearBadge(team: Pick<NdtAllTimeTopTeam, "lastYear">): string {
  return `’${String(team.lastYear).slice(-2).padStart(2, "0")}`;
}

/** A high school team as a ticker card; its page lists its videos. */
function hsTickerTeam(team: HsAllTimeTeam, division: GoatTickerDivision): GoatTickerTeam {
  return {
    rank: team.rank,
    school: team.school,
    schoolName: team.school,
    team: team.debaters,
    debaters: team.lastNames,
    firstYear: team.firstYear,
    lastYear: team.lastYear,
    total: team.total,
    href: teamHref({ school: team.school, name: team.debaters }),
    division,
  };
}

/**
 * The ticker's cards in loop order: the top `limit` College Policy teams,
 * then the top `limit` HS Policy teams, Forum (Public Forum) teams and
 * Individual (Lincoln-Douglas) debaters. A division with fewer than `limit`
 * entries contributes all it has.
 *
 * @param college - The college top teams, best first.
 * @param hs - The high school all-time lists by event, each best first.
 */
export function goatMarqueeTeams(
  college: NdtAllTimeTopTeam[],
  hs: Record<HsAllTimeEvent, HsAllTimeTeam[]>,
  limit = GOAT_TICKER_TEAMS,
): GoatTickerTeam[] {
  const divisions = Object.keys(GOAT_TICKER_HS_EVENTS) as (keyof typeof GOAT_TICKER_HS_EVENTS)[];
  return [
    ...college.slice(0, limit).map((team): GoatTickerTeam => ({ ...team, division: "College Policy" })),
    ...divisions.flatMap((division) =>
      (hs[GOAT_TICKER_HS_EVENTS[division]] ?? []).slice(0, limit).map((team) => hsTickerTeam(team, division)),
    ),
  ];
}

function tickerTitle(team: GoatTickerTeam): string {
  if (!team.division || team.division === "College Policy") {
    return `${team.team}, ${team.schoolName}: #${team.rank} team of all time (${team.total} NDT points), last NDT ${team.lastYear}. Watch their videos`;
  }
  return `${team.team}, ${team.schoolName}: #${team.rank} ${team.division} ${team.division === "Individual" ? "debater" : "team"} of all time (${team.total} points), last ${team.lastYear}. Watch their videos`;
}

function TickerItem({ team, hidden }: { team: GoatTickerTeam; hidden?: boolean }) {
  return (
    <li className="shrink-0 px-1.5">
      <Link
        href={team.href}
        tabIndex={hidden ? -1 : undefined}
        title={tickerTitle(team)}
        className="relative flex h-full flex-col items-center gap-1 rounded-lg border border-white/20 bg-white px-3 py-2 text-slate-900 shadow-sm transition-colors hover:border-sky-400 hover:bg-sky-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
      >
        <span
          aria-hidden
          className="absolute right-1 top-0.5 text-[9px] font-bold tabular-nums leading-none text-slate-500"
        >
          {lastYearBadge(team)}
        </span>
        <span className="rounded-full bg-gradient-to-r from-amber-300 to-yellow-500 px-2 py-px text-[10px] font-extrabold uppercase tracking-wide text-black">
          #{team.rank} All Time
        </span>
        <TeamLabel
          bare
          schoolType={false}
          school={team.schoolName}
          debaters={team.debaters}
          title={`${team.schoolName} ${team.debaters}`}
          className="text-xs [&_img]:h-5 [&_svg]:h-5"
        />
      </Link>
    </li>
  );
}

/**
 * The ticker itself, given its teams. Split from {@link GoatTopTeamsTicker}
 * so it renders on the server in tests.
 */
export function GoatTopTeamsTickerRow({ teams }: { teams: GoatTickerTeam[] }) {
  if (teams.length === 0) return null;
  const style = { "--goat-ticker-duration": `${teams.length * SECONDS_PER_TEAM}s` } as React.CSSProperties;
  return (
    <section
      aria-label={`Top ${teams.length} teams and debaters of all time`}
      className="goat-ticker relative z-20 w-full overflow-hidden [mask-image:linear-gradient(to_right,transparent,#000_6%,#000_94%,transparent)]"
    >
      <style>{TICKER_CSS}</style>
      <div className="goat-ticker-track flex w-max" style={style}>
        <ul className="flex">
          {teams.map((team, i) => (
            <TickerItem key={`${team.division}-${team.href}-${i}`} team={team} />
          ))}
        </ul>
        <ul className="goat-ticker-copy flex" aria-hidden>
          {teams.map((team, i) => (
            <TickerItem key={`${team.division}-${team.href}-${i}`} team={team} hidden />
          ))}
        </ul>
      </div>
    </section>
  );
}

/** Loads the all-time top teams of every division and shows them scrolling; nothing until they load. */
export function GoatTopTeamsTicker() {
  const [teams, setTeams] = useState<GoatTickerTeam[]>([]);
  useEffect(() => {
    let live = true;
    Promise.all([
      loadNdtAllTimeTopTeams(GOAT_TICKER_TEAMS),
      // Without the college records the high school lists still rank on national finishes.
      loadHsAllTimeTeams().catch(() => hsAllTimeTeams()),
    ])
      .then(([college, hs]) => {
        if (live) setTeams(goatMarqueeTeams(college, hs));
      })
      .catch(() => {
        // The banner simply shows no ticker.
      });
    return () => {
      live = false;
    };
  }, []);
  return <GoatTopTeamsTickerRow teams={teams} />;
}
