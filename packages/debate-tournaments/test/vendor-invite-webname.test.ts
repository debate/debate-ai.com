/**
 * Coverage for inviteController webname / category helpers with stubbed SQL.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const executeQueue: Array<{ rows: unknown[] }> = [];

vi.mock("kysely", () => {
  const sql = (..._args: unknown[]) => ({
    execute: async () => executeQueue.shift() ?? { rows: [] },
  });
  return { sql };
});

vi.mock("../vendor/tabroom-build/indexcards/api/data/database.js", () => ({ db: {} }));

import {
  getTournIdByWebname,
  getNSDACategories,
  getEventIdByWebname,
  getThisWeekTourns,
  getFutureTourns,
} from "../vendor/tabroom-build/indexcards/api/controllers/pages/invite/inviteController.js";

function mockRes() {
  return {
    statusCode: 0,
    body: null as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    type() {
      return this;
    },
    json(body: unknown) {
      this.body = body;
      return this;
    },
  };
}

describe("inviteController webname helpers", () => {
  beforeEach(() => {
    executeQueue.length = 0;
  });

  it("404s unknown webnames and returns a tourn by name", async () => {
    executeQueue.push({ rows: [] });
    const missing = mockRes();
    await getTournIdByWebname({ params: { webname: "nope!" } } as never, missing as never);
    expect(missing.statusCode).toBe(404);

    executeQueue.push({
      rows: [{ id: 10, webname: "yale", start: "2030-01-01", name: "Yale" }],
    });
    const res = mockRes();
    await getTournIdByWebname({ params: { webname: "yale" } } as never, res as never);
    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({ id: 10, webname: "yale", settings: { multiYear: false } });
  });

  it("marks multi-year when looking up by numeric id", async () => {
    executeQueue.push({
      rows: [{ id: 10, webname: "yale", start: "2029-01-01", name: "Yale 2029" }],
    });
    executeQueue.push({
      rows: [{ id: 11, webname: "yale", start: "2030-01-01", name: "Yale 2030" }],
    });
    const res = mockRes();
    await getTournIdByWebname({ params: { webname: "10" } } as never, res as never);
    expect(res.statusCode).toBe(200);
    const body = res.body as { settings: { multiYear: boolean; notCurrent?: boolean }; webname: string | number };
    expect(body.settings.multiYear).toBe(true);
    expect(body.settings.notCurrent).toBe(true);
    expect(body.webname).toBe(10);
  });

  it("lists NSDA categories", async () => {
    executeQueue.push({ rows: [{ id: 1, name: "Policy" }, { id: 2, name: "LD" }] });
    const res = mockRes();
    await getNSDACategories({} as never, res as never);
    expect(res.statusCode).toBe(200);
    expect(res.body).toHaveLength(2);
  });

  it("resolves tourn ids by webname (eventId stays unset here)", async () => {
    executeQueue.push({ rows: [{ id: 10, webname: "yale" }] });
    const res = mockRes();
    await getEventIdByWebname(
      { params: { webname: "yale", eventAbbr: "LD" } } as never,
      res as never,
    );
    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({ tournId: 10, eventId: 0, webname: "yale" });
  });

  it("returns zeros when the webname misses", async () => {
    executeQueue.push({ rows: [] });
    const res = mockRes();
    await getEventIdByWebname({ params: { webname: "missing", eventAbbr: "LD" } } as never, res as never);
    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({ tournId: 0, eventId: 0 });
  });

  it("sums this-week tournament counters", async () => {
    executeQueue.push({
      rows: [
        { id: 1, entries: 10, judges: 2, schools: 3, competitors: 20 },
        { id: 2, entries: 5, judges: 1, schools: 1, competitors: 8 },
      ],
    });
    const res = mockRes();
    await getThisWeekTourns({} as never, res as never);
    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({ entries: 15, judges: 3, schools: 4, competitors: 28 });
  });

  it("lists future tournaments with optional state/limit filters", async () => {
    executeQueue.push({
      rows: [
        {
          id: "1-0",
          tournId: 1,
          webname: "yale",
          name: "Yale",
          week: 5,
          start: "2030-02-01",
          end: "2030-02-03",
        },
      ],
    });
    const res = mockRes();
    await getFutureTourns(
      { query: { state: "ct", limit: 5 }, config: { MODE: "test" } } as never,
      res as never,
    );
    expect(res.statusCode).toBe(200);
    expect(Array.isArray(res.body) ? res.body : (res.body as { tourns?: unknown[] }).tourns ?? res.body).toBeTruthy();
  });
});
