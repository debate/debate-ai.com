/**
 * Unit coverage for vendored Tabroom text helpers Debate AI's invite/paradigm
 * paths lean on (`sanitizeHTML`, publish levels, snake_case → camelCase).
 */
import { describe, expect, it } from "vitest";
import {
  addZero,
  ucfirst,
  lcfirst,
  eventType,
  publishLevel,
  snakeToCamel,
  dbToObject,
  stripNulls,
  profanityCheck,
  sanitizeHTML,
} from "../vendor/tabroom-build/indexcards/api/helpers/text.js";

describe("addZero / case helpers", () => {
  it("pads single-digit numbers and leaves double-digit alone", () => {
    expect(addZero(3)).toBe("03");
    expect(addZero(12)).toBe(12);
  });

  it("upper/lower-cases the first character", () => {
    expect(ucfirst("debate")).toBe("Debate");
    expect(lcfirst("Debate")).toBe("debate");
  });
});

describe("eventType / publishLevel", () => {
  it("maps special event type keys and title-cases the rest", () => {
    expect(eventType("mock_trial")).toBe("Mock Trial");
    expect(eventType("wsdc")).toBe("World Schools");
    expect(eventType("wudc")).toBe("British Parliamentary");
    expect(eventType("debate")).toBe("Debate");
  });

  it("maps classic publish-level integers", () => {
    expect(publishLevel(1)).toBe("full");
    expect(publishLevel(2)).toBe("noJudges");
    expect(publishLevel(3)).toBe("entryList");
    expect(publishLevel(4)).toBe("thisPageIntentionallyLeftBlank");
    expect(publishLevel(5)).toBe("prelimChambers");
    expect(publishLevel(99)).toBeUndefined();
  });
});

describe("snakeToCamel / dbToObject / stripNulls", () => {
  it("converts snake and kebab keys", () => {
    expect(snakeToCamel("start_time")).toBe("startTime");
    expect(snakeToCamel("start-time")).toBe("startTime");
    expect(snakeToCamel("")).toBeUndefined();
  });

  it("lifts tagged columns onto a nested object", () => {
    const row = { tourn_id: 1, tourn_name: "Yale", other: "x", tourn_null: null };
    expect(dbToObject({ ...row }, "tourn_")).toEqual({
      other: "x",
      Tourn_: { id: 1, name: "Yale" },
    });
    expect(dbToObject({ ...row }, "tourn_", { justTag: true, keepNulls: true })).toEqual({
      id: 1,
      name: "Yale",
      null: null,
    });
  });


  it("strips nullish values unless excluded", () => {
    expect(stripNulls({ a: 1, b: null, c: "null", d: 0 })).toEqual({ a: 1 });
  });
});

describe("profanityCheck / sanitizeHTML", () => {
  it("finds blocked words case-insensitively", () => {
    expect(profanityCheck("clean text")).toEqual([]);
    expect(profanityCheck("what the Shit")).toContain("shit");
  });

  it("keeps allowed tags and drops scripts; restrictive mode drops links", () => {
    expect(sanitizeHTML('<p>ok</p><script>x</script>')).toBe("<p>ok</p>");
    expect(sanitizeHTML('<a href="https://example.com">x</a>')).toContain("href");
    expect(sanitizeHTML('<a href="https://example.com">x</a>', { restrictive: true })).toBe("x");
  });
});
