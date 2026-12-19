/**
 * @fileoverview The rule-based half of auto-fill: what common round titles
 * yield without the model, and when the model is still needed.
 */
import { describe, expect, it } from "vite-plus/test";
import {
  channelStyle,
  cleanTeam,
  describeTitleFields,
  descriptionEvent,
  explicitStyle,
  readTitleFields,
  resolutionStyle,
  speechDocsLink,
} from "../../../src/lib/videos/video-title-fields";

describe("readTitleFields", () => {
  it("reads a full TOC-style title and skips the model", () => {
    const result = readTitleFields({
      title: "2024 Tournament of Champions LD Finals: Horace Greeley SG vs Monta Vista EY",
      description: "Watch the final round.",
    });
    expect(result.isRound).toBe(true);
    expect(result.needsModel).toBe(false);
    expect(result.fields).toMatchObject({
      style: 3,
      category: null,
      tournament: "TOC",
      roundLevel: "Finals",
      affTeam: "Horace Greeley SG",
      negTeam: "Monta Vista EY",
    });
  });

  it("reads explicit sides, the result and a doc link from the description", () => {
    const result = readTitleFields({
      title: "2019 Apple Valley PF Quarterfinals Strake WH (Aff) vs Santa Monica RE (Neg)",
      description: "2-1 for the affirmative (Smith, Jones, *Lee)\nDocs: https://docs.google.com/document/d/abc123.",
    });
    expect(result.fields).toMatchObject({
      style: 2,
      affTeam: "Strake WH",
      negTeam: "Santa Monica RE",
      affWin: true,
      judgeDecision: "2-1 (Smith, Jones, *Lee)",
      speechDocsUrl: "https://docs.google.com/document/d/abc123",
    });
  });

  it("asks the model when the format isn't named", () => {
    const result = readTitleFields({ title: "2012 TOC Finals -- Northwestern BK v Georgetown AM", description: "" });
    expect(result.fields.style).toBeUndefined();
    expect(result.fields.affTeam).toBe("Northwestern BK");
    expect(result.needsModel).toBe(true);
  });

  it("asks the model when the description talks about arguments it can't read", () => {
    const result = readTitleFields({
      title: "2024 Glenbrooks Policy Semis: Damien JS vs Lexington AK",
      description: "The 1AC was a nuclear plan; the neg went for a Politics DA.",
    });
    expect(result.needsModel).toBe(true);
  });

  it("leaves lectures to the model", () => {
    const result = readTitleFields({ title: "How to write a 2NR", description: "A lecture on rebuttals." });
    expect(result).toMatchObject({ isRound: false, needsModel: true, fields: {} });
  });

  it("ignores a season range as a decision", () => {
    const result = readTitleFields({
      title: "2024 Glenbrooks Policy Finals: Damien JS vs Lexington AK",
      description: "From the 2023-24 season.",
    });
    expect(result.fields.judgeDecision).toBeUndefined();
  });
});

describe("helpers", () => {
  it("names a format only when the title does", () => {
    expect(explicitStyle("2012 NDT Finals")).toBe(4);
    expect(explicitStyle("Glenbrooks CX Octas")).toBe(1);
    expect(explicitStyle("TOC Finals")).toBeNull();
    expect(explicitStyle("2024 NPDA Finals Rice RS v. Berkeley SK")).toBe(8);
    expect(explicitStyle("NSDA Nationals Congress Final Session")).toBe(9);
    expect(explicitStyle("American Congressional Debate Policy Round")).toBe(1);
  });

  it("finds only speech-doc hosts", () => {
    expect(speechDocsLink("see https://example.com/x")).toBeNull();
    expect(speechDocsLink("docs (https://opencaselist.com/hspolicy24/X)")).toBe("https://opencaselist.com/hspolicy24/X");
  });

  it("describes readings in the model's keys", () => {
    expect(describeTitleFields({ style: 3, affWin: false, tournament: "TOC", category: null })).toBe(
      "style: ld\ntournament: TOC\nwinner: neg",
    );
  });
});

describe("cleanTeam", () => {
  it("drops title text swept in ahead of the team and trailing tails", () => {
    expect(cleanTeam("Apple Valley PF Quarterfinals Strake WH")).toBe("Strake WH");
    expect(cleanTeam("Georgetown AM | Debate Videos")).toBe("Georgetown AM");
    expect(cleanTeam("Northwestern BK")).toBe("Northwestern BK");
  });
});

describe("format clues beyond the title", () => {
  it("reads LD from an 'ought' resolution and a format-named channel", () => {
    expect(resolutionStyle("Topic: Resolved: The United States ought to adopt a wealth tax.")).toBe(3);
    expect(resolutionStyle("Resolved: The USFG should ban biometric data collection.")).toBeNull();
    expect(channelStyle("Peninsula LD Debate")).toBe(3);
    expect(channelStyle("Marist Public Forum")).toBe(2);
    expect(channelStyle("Victory Briefs")).toBeNull();
  });

  it("lets the resolution outrank the channel", () => {
    const result = readTitleFields({
      title: "2025 NDCA National Championship - Round 3 - Altamont SB vs Marlborough SM",
      channel: "Marist Public Forum",
      description: "Topic: Resolved: The possession of nuclear weapons is immoral and ought to be abolished.",
    });
    expect(result.fields).toMatchObject({
      style: 3,
      tournament: "NDCA National Championship",
      roundLevel: "R3",
      affTeam: "Altamont SB",
      negTeam: "Marlborough SM",
    });
  });

  it("reads the round from a description's event line when the title leaves it out", () => {
    expect(descriptionEvent("Topic: …\nEvent: 2019 Glenbrooks Double Octos")).toEqual({
      tournament: "Glenbrooks",
      roundLevel: "Doubles",
    });
    const result = readTitleFields({
      title: "Round Video Recording: Edgemont KS vs. Westridge BM (November 2019 Topic)",
      description: "Event: 2019 Glenbrooks Double Octos",
    });
    expect(result.fields).toMatchObject({ tournament: "Glenbrooks", roundLevel: "Doubles", affTeam: "Edgemont KS" });
  });

  it("treats a title with two teams as a round even with words the old classifier rejected", () => {
    const result = readTitleFields({
      title: "Yale 2024 LD Round 3 - Cary Academy RR vs. Brophy TJ",
      description: "",
    });
    expect(result.isRound).toBe(true);
    expect(result.needsModel).toBe(false);
    expect(result.fields).toMatchObject({ style: 3, tournament: "Yale", roundLevel: "R3", affTeam: "Cary Academy RR" });
  });

  it("doesn't call 'Aff 1AC args' a stated result", () => {
    const result = readTitleFields({
      title: "2024 Tournament of Champions LD Finals: Horace Greeley SG vs Monta Vista EY",
      description: "Aff 1AC args: K\nNeg 2NR args: T-Framework",
    });
    expect(result.fields).toMatchObject({ arg1ac: "K", arg2nr: "T-Framework" });
    expect(result.needsModel).toBe(false);
  });
});
