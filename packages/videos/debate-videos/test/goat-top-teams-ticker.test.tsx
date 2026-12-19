/**
 * @fileoverview The Greatest of All-Time ticker: each top team links to its
 * page with a "#N All Time" badge and its last NDT year (’15) in the corner, drawn twice for the loop.
 */

import { describe, it, expect } from "vite-plus/test";
import { renderToStaticMarkup } from "react-dom/server";
import {
  GoatTopTeamsTickerRow,
  goatMarqueeTeams,
  lastYearBadge,
} from "../src/components/navigation/category-gallery/GoatTopTeamsTicker";
import type { NdtAllTimeTopTeam } from "@debate-ai/rankings/src/leaderboard/profile/ndtAllTimeRanks";
import type { HsAllTimeEvent, HsAllTimeTeam } from "@debate-ai/rankings/src/leaderboard/profile/hsAllTimeTeams";

const team: NdtAllTimeTopTeam = {
  rank: 2,
  school: "Northwestern University (IL)",
  schoolName: "Northwestern",
  team: "Alex Miles & Arjun Vellayappan",
  debaters: "Miles & Vellayappan",
  firstYear: 2014,
  lastYear: 2015,
  total: 123.75,
  href: "/@northwestern-miles-vellayappan",
};

describe("GoatTopTeamsTickerRow", () => {
  it("links each team to its page with its rank badge, last names and last-year corner badge", () => {
    const html = renderToStaticMarkup(<GoatTopTeamsTickerRow teams={[team]} />);
    expect(html).toContain('href="/@northwestern-miles-vellayappan"');
    expect(html).toContain("#2 All Time");
    expect(html).toContain("Miles &amp; Vellayappan");
    expect(html).toContain("’15");
    expect(html).not.toContain("2014–2015");
    expect(html).not.toContain("data-school-type-mark");
    expect(html).not.toContain("lucide");
  });

  it("draws a hidden, unfocusable copy for the seamless loop and stops for reduced motion", () => {
    const html = renderToStaticMarkup(<GoatTopTeamsTickerRow teams={[team]} />);
    expect(html.match(/href="\/@northwestern-miles-vellayappan"/g)).toHaveLength(2);
    expect(html).toMatch(/<ul class="goat-ticker-copy flex" aria-hidden="true">/);
    expect(html).toContain('tabindex="-1"');
    expect(html).toMatch(/prefers-reduced-motion: reduce\)[\s\S]*\.goat-ticker-track \{ animation: none; \}/);
  });

  it("renders nothing before the teams load", () => {
    expect(renderToStaticMarkup(<GoatTopTeamsTickerRow teams={[]} />)).toBe("");
  });
});

const college = (n: number): NdtAllTimeTopTeam[] =>
  Array.from({ length: n }, (_, i) => ({ ...team, rank: i + 1, team: `College ${i + 1}`, href: `/@college-${i + 1}` }));

const hsTeam = (event: HsAllTimeEvent, rank: number): HsAllTimeTeam => ({
  rank,
  event,
  school: "Westwood",
  schoolKey: "westwood",
  sourceSchool: "Westwood (TX)",
  debaters: `First ${event}${rank} & Second${rank}`,
  lastNames: `${event.replace(/\W/g, "")}${rank} & Second${rank}`,
  firstYear: 2010,
  lastYear: 2012,
  total: 50 - rank,
  nationals: 50 - rank,
  collegeCredit: 0,
  titles: 0,
  finishes: [],
  college: [],
  notes: [],
});

const hsLists = (policy: number, lincolnDouglas: number, publicForum: number) =>
  ({
    Policy: Array.from({ length: policy }, (_, i) => hsTeam("Policy", i + 1)),
    "Lincoln-Douglas": Array.from({ length: lincolnDouglas }, (_, i) => hsTeam("Lincoln-Douglas", i + 1)),
    "Public Forum": Array.from({ length: publicForum }, (_, i) => hsTeam("Public Forum", i + 1)),
  }) satisfies Record<HsAllTimeEvent, HsAllTimeTeam[]>;

describe("goatMarqueeTeams", () => {
  it("runs 20 College Policy, 20 HS Policy, 20 Forum, then 20 Individual, each best first", () => {
    const teams = goatMarqueeTeams(college(25), hsLists(30, 30, 30));
    expect(teams).toHaveLength(80);
    const divisions = teams.map((t) => t.division);
    expect(divisions.slice(0, 20)).toEqual(Array(20).fill("College Policy"));
    expect(divisions.slice(20, 40)).toEqual(Array(20).fill("HS Policy"));
    expect(divisions.slice(40, 60)).toEqual(Array(20).fill("Forum"));
    expect(divisions.slice(60)).toEqual(Array(20).fill("Individual"));
    expect(teams.slice(0, 20).map((t) => t.rank)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    expect(teams[20].debaters).toBe("Policy1 & Second1");
    expect(teams[40].debaters).toBe("PublicForum1 & Second1");
    expect(teams[60].debaters).toBe("LincolnDouglas1 & Second1");
  });

  it("shows however many a division has when it has fewer than 20", () => {
    const teams = goatMarqueeTeams(college(3), hsLists(2, 0, 5));
    expect(teams.map((t) => t.division)).toEqual([
      ...Array(3).fill("College Policy"),
      ...Array(2).fill("HS Policy"),
      ...Array(5).fill("Forum"),
    ]);
  });

  it("links high school cards to their team page and keeps the card design", () => {
    const teams = goatMarqueeTeams([], hsLists(1, 0, 0));
    const html = renderToStaticMarkup(<GoatTopTeamsTickerRow teams={teams} />);
    expect(html).toContain('href="/@westwood-policy1-second1"');
    expect(html).toContain("#1 All Time");
    expect(html).toContain("’12");
    expect(html).toContain("#1 HS Policy team of all time");
    expect(html).not.toContain("data-school-type-mark");
    expect(html).not.toContain("lucide");
  });
});

describe("lastYearBadge", () => {
  it("shows only the last year's two digits", () => {
    expect(lastYearBadge({ lastYear: 2015 })).toBe("’15");
    expect(lastYearBadge({ lastYear: 2005 })).toBe("’05");
    expect(lastYearBadge({ lastYear: 1999 })).toBe("’99");
  });
});
