/**
 * Unit coverage for vendored `@tabroom/types` Zod primitives Debate AI re-exports.
 */
import { describe, expect, it } from "vitest";
import {
  id,
  TwoLetterCode,
  limit,
  offset,
  datetime,
  settings,
  settingsTimestamps,
} from "../vendor/tabroom-build/types/src/utils.js";
import { parseTabroom, tabroomSchemas } from "../src/types";

describe("vendored zod utils", () => {
  it("coerces positive ids and rejects junk", () => {
    expect(id.parse("12")).toBe(12);
    expect(() => id.parse(0)).toThrow();
    expect(() => id.parse(-1)).toThrow();
  });

  it("validates two-letter codes and pagination", () => {
    expect(TwoLetterCode.parse("CA")).toBe("CA");
    expect(() => TwoLetterCode.parse("California")).toThrow();
    expect(limit.parse("5")).toBe(5);
    expect(offset.parse("0")).toBe(0);
    expect(() => offset.parse(-1)).toThrow();
  });

  it("parses ISO datetimes into Date", () => {
    const d = datetime().parse("2030-02-01T16:00:00.000Z");
    expect(d).toBeInstanceOf(Date);
    expect(d.toISOString()).toBe("2030-02-01T16:00:00.000Z");
  });

  it("accepts settings maps and timestamps", () => {
    expect(settings.parse({ online: true, cap: 64, note: null })).toEqual({
      online: true,
      cap: 64,
      note: null,
    });
    expect(
      settingsTimestamps.parse({
        online: { created_at: "2030-01-02 03:04:05", timestamp: "2030-01-02 03:04:06" },
      }),
    ).toMatchObject({
      online: { created_at: "2030-01-02 03:04:05" },
    });
  });
});

describe("parseTabroom / tabroomSchemas bridge", () => {
  it("exposes upstream schemas and parses without throwing on failure", () => {
    expect(Object.keys(tabroomSchemas).length).toBeGreaterThan(10);
    const parsed = parseTabroom(id, "3");
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.data).toBe(3);
    const bad = parseTabroom(id, "nope");
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.issues.length).toBeGreaterThan(0);
  });
});
