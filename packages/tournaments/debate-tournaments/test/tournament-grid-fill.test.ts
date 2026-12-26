import { describe, expect, it } from "vite-plus/test";
import { createTournamentsClient, type UpcomingTournament } from "../src/ui/client";
import { fillTournamentGridCounts } from "../src/ui/tournament-grid-fill";

const row = (over: Partial<UpcomingTournament> = {}): UpcomingTournament => ({
  id: "9",
  tournId: 9,
  webname: null,
  name: "Live Classic",
  location: "Austin",
  state: "TX",
  country: "US",
  start: "2026-12-01 00:00:00",
  end: "2026-12-02 00:00:00",
  events: ["OO", "LD", "PF", "CONG"],
  ...over,
});

describe("fillTournamentGridCounts", () => {
  it("reads invite counts, then unique schools from debate fields only", async () => {
    const calls: string[] = [];
    const client = createTournamentsClient("/api/tabroom", async (url) => {
      const path = String(url);
      calls.push(path);
      if (path.includes("/invite")) {
        return new Response(
          JSON.stringify({
            id: 9,
            name: "Live Classic",
            Events: [
              { id: 1, abbr: "OO", name: "OO", type: "speech", metadata: { entryCount: 12 } },
              { id: 2, abbr: "LD", name: "LD", type: "debate", metadata: { entryCount: 20 } },
              { id: 3, abbr: "PF", name: "PF", type: "debate", metadata: { entryCount: 22 } },
              { id: 4, abbr: "CONG", name: "Congress", type: "congress", metadata: { entryCount: 9 } },
            ],
          }),
          { status: 200 },
        );
      }
      if (path.includes("/events/LD/field")) {
        return new Response(JSON.stringify({ Entries: [{ School: { name: "Alpha High" } }, { School: { name: "Beta High" } }] }), {
          status: 200,
        });
      }
      if (path.includes("/events/PF/field")) {
        return new Response(JSON.stringify({ Entries: [{ School: { name: "Beta High" } }, { School: { name: "Gamma Prep" } }] }), {
          status: 200,
        });
      }
      return new Response("{}", { status: 404 });
    });

    const filled = await fillTournamentGridCounts(client, row());
    expect(filled.listedEvents?.map((event) => event.abbr)).toEqual(["OO", "LD", "PF", "CONG"]);
    expect(filled.debateSchoolCount).toBe(3);
    expect(calls.some((path) => path.includes("/events/OO/field"))).toBe(false);
    expect(calls.some((path) => path.includes("/events/CONG/field"))).toBe(false);
  });

  it("counts zero debate schools for a speech-only tournament without reading fields", async () => {
    const calls: string[] = [];
    const client = createTournamentsClient("/api/tabroom", async (url) => {
      calls.push(String(url));
      return new Response("{}", { status: 404 });
    });
    const filled = await fillTournamentGridCounts(
      client,
      row({
        events: ["OO", "DI"],
        listedEvents: [
          { abbr: "OO", type: "speech", entryCount: 8 },
          { abbr: "DI", type: "speech", entryCount: 4 },
        ],
      }),
    );
    expect(filled.debateSchoolCount).toBe(0);
    expect(calls).toEqual([]);
  });

  it("leaves the count unset when every debate field is unpublished", async () => {
    const client = createTournamentsClient("/api/tabroom", async () => new Response("{}", { status: 404 }));
    const filled = await fillTournamentGridCounts(
      client,
      row({ listedEvents: [{ abbr: "LD", type: "debate", entryCount: 4 }] }),
    );
    expect(filled.debateSchoolCount).toBeUndefined();
  });

  it("still fills every row when many rows ask at once", async () => {
    const client = createTournamentsClient("/api/tabroom", async (url) => {
      const path = String(url);
      if (path.includes("/field")) {
        return new Response(JSON.stringify({ Entries: [{ School: { name: "Shared High" } }] }), { status: 200 });
      }
      return new Response("{}", { status: 404 });
    });
    const rows = await Promise.all(
      [1, 2, 3, 4, 5, 6].map((tournId) =>
        fillTournamentGridCounts(
          client,
          row({ tournId, listedEvents: [{ abbr: "LD", type: "debate", entryCount: 2 }] }),
        ),
      ),
    );
    expect(rows.map((filled) => filled.debateSchoolCount)).toEqual([1, 1, 1, 1, 1, 1]);
  });

  it("does not read fields for debate events with no entries", async () => {
    const calls: string[] = [];
    const client = createTournamentsClient("/api/tabroom", async (url) => {
      calls.push(String(url));
      return new Response("{}", { status: 404 });
    });
    const filled = await fillTournamentGridCounts(
      client,
      row({
        listedEvents: [
          { abbr: "LD", type: "debate", entryCount: 20 },
          { abbr: "COOL", type: "debate", entryCount: 0 },
        ],
      }),
    );
    expect(calls.some((path) => path.includes("/events/COOL/field"))).toBe(false);
    expect(filled.debateSchoolCount).toBeUndefined();
  });

  it("counts schools from debate events with entries and skips empty ones", async () => {
    const calls: string[] = [];
    const client = createTournamentsClient("/api/tabroom", async (url) => {
      const path = String(url);
      calls.push(path);
      if (path.includes("/events/LD/field")) {
        return new Response(
          JSON.stringify({ Entries: [{ School: { name: "Alpha High" } }, { School: { name: "Alpha High" } }] }),
          { status: 200 },
        );
      }
      return new Response("{}", { status: 404 });
    });
    const filled = await fillTournamentGridCounts(
      client,
      row({
        listedEvents: [
          { abbr: "LD", type: "debate", entryCount: 20 },
          { abbr: "COOL", type: "debate", entryCount: 0 },
        ],
      }),
    );
    expect(calls.some((path) => path.includes("/events/COOL/field"))).toBe(false);
    expect(filled.debateSchoolCount).toBe(1);
  });
});
