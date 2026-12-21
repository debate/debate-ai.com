import { describe, expect, it } from "vite-plus/test";
import {
  debateDivisionAbbrs,
  formatColumnOf,
  isCongressEvent,
  tournamentEntryCounts,
  uniqueDebateSchoolCount,
  formatKindOf,
  formatsOffered,
  formatsOfferedLabel,
  teamsEnteredLabel,
  tournamentFormatColumns,
  tournamentFormatsLabel,
  tournamentGridMode,
  tournamentLocation,
  tournamentLocationLabel,
  tournamentModeLabel,
  tournamentModeOf,
} from "../src/ui/tournament-grid";

describe("tournamentLocation", () => {
  it("joins city and state, and drops empties", () => {
    expect(tournamentLocation({ location: "Austin", state: "TX" })).toBe("Austin, TX");
    expect(tournamentLocation({ location: "Austin", state: null })).toBe("Austin");
    expect(tournamentLocation({ location: null, state: "TX" })).toBe("TX");
    expect(tournamentLocation({ location: null, state: null })).toBe("");
  });
});

describe("tournamentLocationLabel", () => {
  it("lists Online instead of a city, and Hybrid with the city after it", () => {
    expect(tournamentLocationLabel({ location: "Austin", state: "TX", online: 62, hybrid: 0, inPerson: 0 })).toBe("Online");
    expect(tournamentLocationLabel({ location: "Chicago", state: "IL", online: 0, hybrid: 2, inPerson: 17 })).toBe("Hybrid, Chicago, IL");
    expect(tournamentLocationLabel({ location: "Austin", state: "TX", online: 0, hybrid: 0, inPerson: 18 })).toBe("Austin, TX");
    expect(tournamentLocationLabel({ location: "Austin", state: "TX" })).toBe("Austin, TX");
    expect(tournamentLocationLabel({ location: null, state: null })).toBe("");
  });

  it("treats a city of Online or Hybrid as that mode when site counts are missing", () => {
    expect(tournamentGridMode({ location: "Online", online: 0, hybrid: 0, inPerson: 1 })).toBe("online");
    expect(tournamentGridMode({ location: "Hybrid" })).toBe("hybrid");
    expect(tournamentLocationLabel({ location: "Online", state: "NY" })).toBe("Online");
    expect(tournamentLocationLabel({ location: "Hybrid", state: "CA" })).toBe("Hybrid, CA");
    expect(tournamentLocationLabel({ location: "Online Campus", state: "NY" })).toBe("Online Campus, NY");
  });
});

describe("teamsEnteredLabel", () => {
  it("uses schoolCount when positive", () => {
    expect(teamsEnteredLabel({ schoolCount: 75 })).toBe("75");
    expect(teamsEnteredLabel({ schoolCount: 1 })).toBe("1");
  });

  it("is empty when schoolCount is missing or non-positive", () => {
    expect(teamsEnteredLabel({})).toBe("");
    expect(teamsEnteredLabel({ schoolCount: 0 })).toBe("");
    expect(teamsEnteredLabel({ schoolCount: -3 })).toBe("");
  });
});

describe("tournamentEntryCounts", () => {
  it("splits invite entry counts into debate teams and speakers (Congress counts as speakers)", () => {
    expect(
      tournamentEntryCounts({
        listedEvents: [
          { abbr: "LD", type: "debate", entryCount: 40 },
          { abbr: "PF", type: "debate", entryCount: 30 },
          { abbr: "CX", type: "debate", entryCount: 12 },
          { abbr: "CONG", type: "congress", entryCount: 25 },
          { abbr: "A.DI", type: "speech", entryCount: 18 },
          { abbr: "B.DUO", type: "speech", entryCount: 6 },
        ],
      }),
    ).toEqual({ teams: 82, speakers: 49 });
  });

  it("is null when no event has a count, and zero for a counted empty side", () => {
    expect(tournamentEntryCounts({})).toEqual({ teams: null, speakers: null });
    expect(tournamentEntryCounts({ listedEvents: [{ abbr: "LD", type: "debate" }] })).toEqual({ teams: null, speakers: null });
    expect(tournamentEntryCounts({ listedEvents: [{ abbr: "LD", type: "debate", entryCount: 9 }] })).toEqual({ teams: 9, speakers: 0 });
  });
});

describe("debate schools", () => {
  it("lists only debate-column divisions, leaving speech and Congress out", () => {
    expect(
      debateDivisionAbbrs({
        listedEvents: [
          { abbr: "LD", type: "debate" },
          { abbr: "PF", type: "debate" },
          { abbr: "OO", type: "speech" },
          { abbr: "CONG", type: "congress" },
        ],
      }),
    ).toEqual(["LD", "PF"]);
    expect(debateDivisionAbbrs({ events: ["OO", "LD", "CONG", "PF"] })).toEqual(["LD", "PF"]);
  });

  it("counts unique trimmed school names and ignores blank schools", () => {
    expect(
      uniqueDebateSchoolCount([
        {
          Entries: [
            { School: { name: "Alpha High" } },
            { School: { name: " Beta High " } },
            { School: { name: "" } },
            { School: null },
          ],
        },
        { Entries: [{ School: { name: "Alpha High" } }, { School: { name: "Gamma Prep" } }] },
      ]),
    ).toBe(3);
  });

  it("is null when no field published an Entries list, and zero for empty published fields", () => {
    expect(uniqueDebateSchoolCount([])).toBeNull();
    expect(uniqueDebateSchoolCount([null, { Entries: null }])).toBeNull();
    expect(uniqueDebateSchoolCount([{ Entries: [] }])).toBe(0);
  });
});

describe("formatKindOf / tournamentFormatColumns", () => {
  it("classifies debate and speech abbreviations, including division suffixes", () => {
    expect(formatKindOf("LD")).toBe("debate");
    expect(formatKindOf("LD-N")).toBe("debate");
    expect(formatKindOf("VPF")).toBe("debate");
    expect(formatKindOf("BPF")).toBe("debate");
    expect(formatKindOf("OPLD")).toBe("debate");
    expect(formatKindOf("CX-V")).toBe("debate");
    expect(formatKindOf("Cong")).toBe("debate");
    expect(formatKindOf("CON")).toBe("debate");
    expect(formatKindOf("WSD")).toBe("debate");
    expect(formatKindOf("3LD")).toBe("debate");
    expect(formatKindOf("C-LD")).toBe("debate");
    expect(formatKindOf("OO")).toBe("speech");
    expect(formatKindOf("DIB")).toBe("speech");
    expect(formatKindOf("DuoB")).toBe("speech");
    expect(formatKindOf("ExtB")).toBe("speech");
    expect(formatKindOf("POIA")).toBe("speech");
    expect(formatKindOf("A.DI")).toBe("speech");
    expect(formatKindOf("A.DA")).toBe("speech");
    expect(formatKindOf("B.POE")).toBe("speech");
    expect(formatKindOf("B.POI")).toBe("speech");
    expect(formatKindOf("BPOI")).toBe("speech");
    expect(formatKindOf("ADI")).toBe("speech");
    expect(formatKindOf("USX")).toBe("speech");
    expect(formatKindOf("INFO")).toBe("speech");
  });

  it("prefers Tabroom event.type when the invite supplies it", () => {
    expect(formatKindOf("Weird", "speech")).toBe("speech");
    expect(formatKindOf("Weird", "debate")).toBe("debate");
    expect(formatKindOf("Weird", "congress")).toBe("debate");
  });

  it("treats Congress as a speech-column event", () => {
    expect(isCongressEvent("CONG")).toBe(true);
    expect(isCongressEvent("Cong")).toBe(true);
    expect(isCongressEvent("CON")).toBe(true);
    expect(isCongressEvent("Student Congress")).toBe(true);
    expect(isCongressEvent("Weird", "congress")).toBe(true);
    expect(isCongressEvent("CX")).toBe(false);
    expect(isCongressEvent("LD")).toBe(false);
    expect(formatColumnOf("CONG")).toBe("speech");
    expect(formatColumnOf("Weird", "congress")).toBe("speech");
    expect(formatColumnOf("LD")).toBe("debate");
    expect(formatColumnOf("NPF")).toBe("debate");
    expect(formatColumnOf("CX")).toBe("debate");
    expect(formatColumnOf("WSD")).toBe("debate");
    expect(formatColumnOf("A.DI")).toBe("speech");
  });

  it("merges LD and PF into Debate and moves Congress to Speech", () => {
    expect(tournamentFormatColumns({ events: ["OO", "LD", "DI", "PF", "CX", "CON"] })).toEqual({
      debate: ["LD", "PF", "CX"],
      speech: ["OO", "DI", "CON"],
    });
    expect(tournamentFormatColumns({ events: ["Cong", "DecB", "LD-N", "DIB", "PF-V", "WSD"] })).toEqual({
      debate: ["LD-N", "PF-V", "WSD"],
      speech: ["Cong", "DecB", "DIB"],
    });
    expect(
      tournamentFormatColumns({
        events: [
          "LD", "NLD", "NPF", "PF", "CONG", "NCX", "CX", "WSD",
          "A.DX", "A.DI", "A.DA", "A.IX", "A.OO", "A.PRO", "B.DUO", "B.HI", "B.INF", "B.POE", "B.POI",
        ],
      }),
    ).toEqual({
      debate: ["LD", "NLD", "NPF", "PF", "NCX", "CX", "WSD"],
      speech: ["CONG", "A.DX", "A.DI", "A.DA", "A.IX", "A.OO", "A.PRO", "B.DUO", "B.HI", "B.INF", "B.POE", "B.POI"],
    });
  });

  it("lists debate formats before speech, preserving order inside each bucket", () => {
    expect(formatsOffered(["OO", "LD", "DI", "PF", "CX"])).toEqual(["LD", "PF", "CX", "OO", "DI"]);
    expect(formatsOffered(["Cong", "DecB", "LD-N", "DIB", "PF-V", "WSD"])).toEqual([
      "LD-N",
      "PF-V",
      "WSD",
      "Cong",
      "DecB",
      "DIB",
    ]);
    expect(formatsOfferedLabel("LD, OO, PF")).toBe("LD, PF, OO");
  });

  it("falls back to ordered eventTypes when events are missing", () => {
    expect(tournamentFormatsLabel({ events: null, eventTypes: ["speech", "debate", "congress"] })).toBe(
      "debate, speech, congress",
    );
    expect(tournamentFormatsLabel({ events: ["PF", "OO"], eventTypes: ["speech", "debate"] })).toBe("PF, OO");
    expect(tournamentFormatColumns({ events: null, eventTypes: ["speech", "debate", "congress"] })).toEqual({
      debate: ["debate"],
      speech: ["speech", "congress"],
    });
  });
});

describe("tournamentModeOf", () => {
  it("reads Tabroom site counts: online-only, hybrid, and mixed online+in-person", () => {
    expect(tournamentModeOf({ online: 62, hybrid: 0, inPerson: 0 })).toBe("online");
    expect(tournamentModeOf({ online: 0, hybrid: 2, inPerson: 17 })).toBe("hybrid");
    expect(tournamentModeOf({ online: 8, hybrid: 1, inPerson: 3 })).toBe("hybrid");
    expect(tournamentModeOf({ online: 5, hybrid: 0, inPerson: 4 })).toBe("hybrid");
    expect(tournamentModeOf({ online: 0, hybrid: 0, inPerson: 18 })).toBeNull();
  });

  it("falls back to a legacy modes string, and stays null when unknown", () => {
    expect(tournamentModeOf({ modes: "Online" })).toBe("online");
    expect(tournamentModeOf({ modes: "hybrid invitational" })).toBe("hybrid");
    expect(tournamentModeOf({ modes: "in person" })).toBeNull();
    expect(tournamentModeOf({})).toBeNull();
  });

  it("labels modes for the cell", () => {
    expect(tournamentModeLabel("online")).toBe("Online");
    expect(tournamentModeLabel("hybrid")).toBe("Hybrid");
  });
});
