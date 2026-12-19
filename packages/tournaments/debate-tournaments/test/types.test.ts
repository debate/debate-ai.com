import { describe, expect, it } from "vite-plus/test";
import { TournSchema, parseTabroom, tabroomSchemas } from "../src/types";

const tourn = {
  id: "42",
  name: "Greenhill Fall Classic",
  city: "Dallas",
  state: "TX",
  country: "US",
  tz: "America/Chicago",
  webname: "greenhill",
  hidden: 0,
  start: "2026-09-18T13:00:00Z",
  end: "2026-09-20T23:00:00Z",
  reg_start: "2026-08-01T00:00:00Z",
  reg_end: "2026-09-10T00:00:00Z",
  timestamp: "2026-07-01T00:00:00Z",
};

describe("@debate-ai/tournaments/types", () => {
  it("validates a tournament with upstream Tabroom's own schema", () => {
    const result = parseTabroom(TournSchema, tourn);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.id).toBe(42);
      expect(result.data.start).toBe("2026-09-18T13:00:00Z");
    }
  });

  it("reports issues instead of throwing", () => {
    const result = parseTabroom(TournSchema, { ...tourn, hidden: "no" });
    expect(result).toMatchObject({ ok: false, issues: [{ path: "hidden" }] });
  });

  it("keys every upstream schema by record name", () => {
    expect(tabroomSchemas.Tourn).toBe(TournSchema);
    expect(Object.keys(tabroomSchemas).length).toBeGreaterThan(20);
  });
});
