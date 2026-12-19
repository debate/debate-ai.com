import { describe, expect, it } from "vite-plus/test";
import {
  formatKindOf,
  formatsOffered,
  formatsOfferedLabel,
  teamsEnteredLabel,
  tournamentFormatsLabel,
  tournamentLocation,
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

describe("formatKindOf / formatsOffered", () => {
  it("classifies debate and speech abbreviations, including division suffixes", () => {
    expect(formatKindOf("LD")).toBe("debate");
    expect(formatKindOf("LD-N")).toBe("debate");
    expect(formatKindOf("VPF")).toBe("debate");
    expect(formatKindOf("OPLD")).toBe("debate");
    expect(formatKindOf("CX-V")).toBe("debate");
    expect(formatKindOf("Cong")).toBe("debate");
    expect(formatKindOf("WSD")).toBe("debate");
    expect(formatKindOf("OO")).toBe("speech");
    expect(formatKindOf("DIB")).toBe("speech");
    expect(formatKindOf("DuoB")).toBe("speech");
    expect(formatKindOf("ExtB")).toBe("speech");
    expect(formatKindOf("POIA")).toBe("speech");
  });

  it("lists debate formats before speech, preserving order inside each bucket", () => {
    expect(formatsOffered(["OO", "LD", "DI", "PF", "CX"])).toEqual(["LD", "PF", "CX", "OO", "DI"]);
    expect(formatsOffered(["Cong", "DecB", "LD-N", "DIB", "PF-V", "WSD"])).toEqual([
      "Cong",
      "LD-N",
      "PF-V",
      "WSD",
      "DecB",
      "DIB",
    ]);
    expect(formatsOfferedLabel("LD, OO, PF")).toBe("LD, PF, OO");
  });

  it("falls back to ordered eventTypes when events are missing", () => {
    expect(tournamentFormatsLabel({ events: null, eventTypes: ["speech", "debate", "congress"] })).toBe(
      "debate, congress, speech",
    );
    expect(tournamentFormatsLabel({ events: ["PF", "OO"], eventTypes: ["speech", "debate"] })).toBe("PF, OO");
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
