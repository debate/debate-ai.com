import { describe, expect, it } from "vite-plus/test";

import { nextSaveStamp } from "@/lib/api/save-stamp";

const at = (iso: string) => new Date(iso);

describe("nextSaveStamp", () => {
  it("drops the milliseconds the column can't hold", () => {
    expect(nextSaveStamp(null, Date.parse("2026-01-01T00:00:05.823Z"))).toEqual(at("2026-01-01T00:00:05.000Z"));
  });

  it("is always later than the version it replaces", () => {
    const previous = at("2026-01-01T00:00:05.000Z");
    expect(nextSaveStamp(previous, Date.parse("2026-01-01T00:00:05.900Z"))).toEqual(at("2026-01-01T00:00:06.000Z"));
    expect(nextSaveStamp(previous, Date.parse("2026-01-01T00:00:01.000Z"))).toEqual(at("2026-01-01T00:00:06.000Z"));
    expect(nextSaveStamp(previous, Date.parse("2026-01-01T00:01:00.000Z"))).toEqual(at("2026-01-01T00:01:00.000Z"));
  });
});
