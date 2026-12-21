import { describe, expect, it } from "vite-plus/test";
import {
  DEFAULT_QUALIFICATION_POINTS_TABLE,
  buildSchoolStandings,
  buildStandings,
  buildTournamentStandings,
  buildTeamStanding,
  compareFinishes,
  computeTournamentPoints,
  getFinishRank,
  getQualifiedTeams,
  rankStandings,
  type TournamentResult,
} from "../../src/sync/ndca-standings";

const scored = (overrides: Partial<TournamentResult> = {}): TournamentResult => ({
  teamId: "A",
  tournamentName: "T",
  date: "2026-01-01",
  division: "PF",
  bidLevel: 0,
  finish: "prelims",
  prelimWins: 6,
  prelimLosses: 1,
  school: "Example High",
  level: "high-school",
  entries: 125,
  schoolCount: 16,
  ...overrides,
});

describe("getFinishRank / compareFinishes", () => {
  it("ranks champion above every other finish", () => {
    expect(getFinishRank("champion")).toBeGreaterThan(getFinishRank("finalist"));
    expect(getFinishRank("finalist")).toBeGreaterThan(getFinishRank("semifinalist"));
  });

  it("ranks prelims as the lowest finish", () => {
    expect(getFinishRank("prelims")).toBe(1);
    expect(getFinishRank("cleared")).toBeGreaterThan(getFinishRank("prelims"));
  });

  it("compares two finishes by rank difference", () => {
    expect(compareFinishes("champion", "prelims")).toBeGreaterThan(0);
    expect(compareFinishes("prelims", "champion")).toBeLessThan(0);
    expect(compareFinishes("finalist", "finalist")).toBe(0);
  });
});

describe("computeTournamentPoints", () => {
  it("scores the published tournament-points formula by default", () => {
    expect(
      computeTournamentPoints(scored({ finish: "champion", prelimWins: 5 })),
    ).toBe(518);
  });

  it("returns null when a confirmed multiplier is missing", () => {
    expect(computeTournamentPoints(scored({ schoolCount: 8 }))).toBeNull();
    expect(computeTournamentPoints({ finish: "prelims", prelimWins: 3, bidLevel: 0, division: "PF" })).toBeNull();
  });

  it("still honors an explicit illustrative points table", () => {
    expect(
      computeTournamentPoints(
        { finish: "champion", prelimWins: 5, bidLevel: 0, division: "PF" },
        DEFAULT_QUALIFICATION_POINTS_TABLE,
      ),
    ).toBe(35);
    const flatTable = {
      outroundPoints: {
        champion: 10,
        finalist: 8,
        semifinalist: 6,
        quarterfinalist: 4,
        octofinalist: 2,
        doubleOctofinalist: 1,
        tripleOctofinalist: 0,
        cleared: 0,
        prelims: 0,
      },
      pointsPerPrelimWin: 0,
      bidLevelBonusRate: 0,
    };
    expect(
      computeTournamentPoints(
        { finish: "finalist", prelimWins: 100, bidLevel: 5, division: "PF" },
        flatTable,
      ),
    ).toBe(8);
  });
});

describe("buildTeamStanding", () => {
  const quarters = scored({
    tournamentName: "Quarters Bid",
    finish: "quarterfinalist",
    prelimWins: 5,
    prelimLosses: 1,
  });
  const octos = scored({
    tournamentName: "Octos Bid",
    finish: "octofinalist",
    prelimWins: 6,
    prelimLosses: 1,
  });

  it("sums scored points across every attended tournament by default", () => {
    const standing = buildTeamStanding("A", [quarters, octos]);
    // 125 × 2 × 0.9 × 1.4 = 315; 125 × 2 × 1.0 × 1.2 = 300
    expect(standing.totalPoints).toBe(615);
    expect(standing.tournamentsAttended).toBe(2);
    expect(standing.tournamentsCounted).toBe(2);
    expect(standing.tournamentsUnscored).toBe(0);
  });

  it("leaves unpublished results out of the total", () => {
    const standing = buildTeamStanding("A", [quarters, scored({ schoolCount: 4, prelimWins: 4 })]);
    expect(standing.totalPoints).toBe(315);
    expect(standing.tournamentsUnscored).toBe(1);
    expect(standing.tournamentsCounted).toBe(1);
  });

  it("aggregates the prelim record across all attended tournaments", () => {
    const standing = buildTeamStanding("A", [quarters, octos]);
    expect(standing.record).toEqual({ wins: 11, losses: 2 });
  });

  it("reports the best finish across all attended tournaments", () => {
    const standing = buildTeamStanding("A", [quarters, octos]);
    expect(standing.bestFinish).toBe("quarterfinalist");
  });

  it("counts only the best N tournaments toward total points when capped", () => {
    const standing = buildTeamStanding("A", [quarters, octos], { countBestN: 1 });
    expect(standing.tournamentsCounted).toBe(1);
    expect(standing.totalPoints).toBe(315);
    expect(standing.tournamentsAttended).toBe(2);
    expect(standing.record).toEqual({ wins: 11, losses: 2 });
  });

  it("returns a zeroed standing for a team with no results", () => {
    const standing = buildTeamStanding("EMPTY", []);
    expect(standing.totalPoints).toBe(0);
    expect(standing.tournamentsAttended).toBe(0);
    expect(standing.record).toEqual({ wins: 0, losses: 0 });
    expect(standing.bestFinish).toBe("prelims");
  });
});

describe("buildSchoolStandings", () => {
  it("adds each team's tournament points to its school, for high school and college", () => {
    const schools = buildSchoolStandings({
      "HS A": [scored({ teamId: "HS A", school: "Westlake", finish: "champion", prelimWins: 5 })],
      "HS B": [scored({ teamId: "HS B", school: "Westlake", finish: "finalist", prelimWins: 6 })],
      "NU AB": [
        scored({
          teamId: "NU AB",
          school: "Northwestern",
          level: "college",
          division: "Policy",
          entries: 80,
          schoolCount: 16,
          finish: "champion",
          prelimWins: 6,
        }),
      ],
    });
    expect(schools.map((row) => [row.school, row.level, row.totalPoints])).toEqual([
      ["Westlake", "high-school", 518 + 450],
      ["Northwestern", "college", 368],
    ]);
  });
});

describe("buildTournamentStandings", () => {
  it("ranks high school and college tournaments by the sum of scored formula results", () => {
    const tournaments = buildTournamentStandings({
      "HS A": [
        scored({
          teamId: "HS A",
          tournamentName: "Glenbrooks",
          date: "2024-11-23",
          finish: "champion",
          prelimWins: 5,
        }),
      ],
      "HS B": [
        scored({
          teamId: "HS B",
          tournamentName: "Glenbrooks",
          date: "2024-11-23",
          finish: "finalist",
          prelimWins: 6,
        }),
      ],
      "NU AB": [
        scored({
          teamId: "NU AB",
          school: "Northwestern",
          level: "college",
          tournamentName: "Harvard",
          date: "2026-02-14",
          division: "Policy",
          entries: 96,
          schoolCount: 18,
          finish: "champion",
          prelimWins: 6,
        }),
      ],
      "Lex AB": [
        scored({
          teamId: "Lex AB",
          tournamentName: "Local",
          date: "2026-01-10",
          division: "LD",
          entries: 40,
          schoolCount: 8,
          finish: "finalist",
          prelimWins: 4,
        }),
      ],
    });
    expect(
      tournaments.map((row) => [row.tournamentName, row.level, row.totalPoints, row.weight, row.resultsUnscored]),
    ).toEqual([
      ["Glenbrooks", "high-school", 518 + 450, 250, 0],
      ["Harvard", "college", 368, 160, 0],
      ["Local", "high-school", 0, null, 1],
    ]);
  });
});

describe("buildStandings", () => {
  it("builds one standing per team keyed in the input", () => {
    const standings = buildStandings({
      A: [scored({ teamId: "A", finish: "champion" })],
      B: [scored({ teamId: "B", finish: "finalist" })],
    });
    expect(standings.map((s) => s.teamId).sort()).toEqual(["A", "B"]);
  });
});

describe("rankStandings", () => {
  it("ranks by total points, descending", () => {
    const standings = buildStandings({
      low: [scored({ teamId: "low", finish: "octofinalist" })],
      high: [scored({ teamId: "high", finish: "champion" })],
    });
    const ranked = rankStandings(standings);
    expect(ranked.map((s) => s.teamId)).toEqual(["high", "low"]);
    expect(ranked[0].rank).toBe(1);
    expect(ranked[1].rank).toBe(2);
  });

  it("breaks ties by team id for a stable, deterministic order", () => {
    const standings = buildStandings({
      zeta: [scored({ teamId: "zeta", finish: "finalist" })],
      alpha: [scored({ teamId: "alpha", finish: "finalist" })],
    });
    const ranked = rankStandings(standings);
    expect(ranked.map((s) => s.teamId)).toEqual(["alpha", "zeta"]);
  });

  it("returns an empty ranking for an empty standings list", () => {
    expect(rankStandings([])).toEqual([]);
  });
});

describe("getQualifiedTeams", () => {
  const ranked = rankStandings(
    buildStandings({
      champ: [scored({ teamId: "champ", finish: "champion" })],
      finalist: [scored({ teamId: "finalist", finish: "finalist" })],
      early: [scored({ teamId: "early", finish: "prelims" })],
    }),
  );

  it("filters out teams below the minimum points threshold", () => {
    const qualified = getQualifiedTeams(ranked, { minPoints: 400 });
    expect(qualified.map((s) => s.teamId)).toEqual(["champ", "finalist"]);
  });

  it("caps the field to the top N qualifiers", () => {
    const qualified = getQualifiedTeams(ranked, { maxQualifiers: 1 });
    expect(qualified.map((s) => s.teamId)).toEqual(["champ"]);
  });

  it("returns every standing when no options are given", () => {
    expect(getQualifiedTeams(ranked)).toHaveLength(3);
  });
});
