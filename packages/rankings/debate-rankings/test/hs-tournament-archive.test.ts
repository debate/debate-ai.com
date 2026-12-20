import { describe, expect, it } from "vite-plus/test";
import raw from "../data/hs-tournament-archive.json";
import {
  cleanHsArchiveSchool,
  cleanHsArchiveTeamLabel,
  cleanHsArchiveTournamentName,
  hsArchiveRecordLine,
  hsArchiveSeasonYear,
  normalizeHsArchive,
  splitHsArchiveTeamLabel,
  type RawHsArchiveTournament,
} from "../src/history/hs-tournament-archive";

const sample: RawHsArchiveTournament[] = [
  {
    y: 14,
    d: "v",
    n: "Cougar Classic",
    p: [
      ["Alpharetta HS", "Alan Hesu & Priya Sharma", 6, 342.8],
      ["Pace Academy LS", "Tanner Lewis & Clyde Shepherd", 5, 345.7],
      ["Westminster Schools CK", "Colesy Cotter & Alex Kong", 5, 343.8],
      ["Roswell (GA) BR", "Akshay Bapat & Nathan Rice", 2, 336.1],
    ],
    e: [
      ["S", "Pace Academy LS", "Alpharetta HS", "2-1"],
      ["S", "Westminster CK", "Northview MP", "3-0"],
      ["F", "Pace Academy LS", "Westminster CK 2-1 Smith, Jones"],
    ],
    s: [
      ["Clyde Shepherd", 173.7],
      ["Alex Kong", 172.5],
      ["Alan Hesu", 171.9],
    ],
  },
  {
    y: 14,
    d: "n",
    n: "Glenbrooks",
    p: [["Northview MP", "Saisha Mediratta & Shivali Pandya", 4, 280]],
  },
];

describe("hs tournament archive cleaner", () => {
  it("maps two-digit start years to season ending years", () => {
    expect(hsArchiveSeasonYear(9)).toBe(2010);
    expect(hsArchiveSeasonYear(99)).toBe(2000);
    expect(hsArchiveSeasonYear(82)).toBe(1983);
  });

  it("cleans tournament names, team labels and schools", () => {
    expect(cleanHsArchiveTournamentName("39th Annual Tournament of Champions Results")).toBe("Tournament of Champions");
    expect(cleanHsArchiveTournamentName("ELK GROVE POLICY DEBATE")).toBe("Elk Grove Policy Debate");
    expect(cleanHsArchiveTeamLabel("Lexington VE 2-1 Phillips, Scott")).toBe("Lexington VE");
    expect(cleanHsArchiveTeamLabel("@4. Niles West KR")).toBe("Niles West KR");
    expect(cleanHsArchiveTeamLabel("Pace Academy LS Feinberg, Amy Schultz")).toBe("Pace Academy LS");
    expect(cleanHsArchiveSchool("Rowland Hall (UT)")).toBe("Rowland Hall");
    expect(cleanHsArchiveSchool("Westminster Schools")).toBe("Westminster");
    expect(splitHsArchiveTeamLabel("Johns Creek BuTa")).toEqual({ school: "Johns Creek", code: "BUTA" });
    expect(splitHsArchiveTeamLabel("College Prep")).toEqual({ school: "College Prep", code: null });
  });

  it("builds one line per team with record, elim finish and speaker awards", () => {
    const { tournaments, entries } = normalizeHsArchive(sample);
    expect(tournaments.map((t) => t.id)).toEqual(["2015-varsity-cougar-classic", "2015-novice-glenbrooks"]);
    expect(tournaments[0].rounds).toBe(6);

    const pace = entries.find((e) => e.code === "LS")!;
    expect(pace).toMatchObject({ school: "Pace Academy", wins: 5, losses: 1, seed: 2, elim: "Champion" });
    expect(pace.handle).toBe("pace-academy-lewis-shepherd");
    expect(hsArchiveRecordLine(pace)).toBe("5-1 · Champion · 1st speaker (Clyde Shepherd)");

    const westminster = entries.find((e) => e.code === "CK")!;
    expect(westminster.elim).toBe("Finalist");
    expect(westminster.handle).toBe("westminster-cotter-kong");

    expect(entries.find((e) => e.code === "HS")!.elim).toBe("Semifinalist");
    expect(hsArchiveRecordLine(entries.find((e) => e.code === "BR")!)).toBe("2-4 · Prelims");

    // An elim-only team borrows its debaters from a same-code entry that season.
    const northview = entries.find((e) => e.tournamentId === "2015-varsity-cougar-classic" && e.code === "MP")!;
    expect(northview).toMatchObject({ wins: null, elim: "Semifinalist", debaters: "Saisha Mediratta & Shivali Pandya" });
    expect(northview.handle).toBe("northview-mediratta-pandya");
  });

  it("cleans the committed archive file", () => {
    const { tournaments, entries } = normalizeHsArchive(raw as RawHsArchiveTournament[]);
    expect(tournaments.length).toBe(648);
    expect(entries.length).toBeGreaterThan(15_000);
    expect(new Set(tournaments.map((t) => t.id)).size).toBe(tournaments.length);
    expect(Math.min(...tournaments.map((t) => t.year))).toBe(1983);
    expect(Math.max(...tournaments.map((t) => t.year))).toBe(2015);
    expect(entries.filter((e) => e.elim === "Champion").length).toBeGreaterThan(100);
    expect(entries.filter((e) => e.speakers.length > 0).length).toBeGreaterThan(1000);
    for (const entry of entries) {
      if (entry.wins !== null) expect(entry.wins).toBeLessThanOrEqual(12);
      if (entry.losses !== null) expect(entry.losses).toBeGreaterThanOrEqual(0);
    }
  });
});
