import { describe, expect, it } from "vite-plus/test";
import { renderToString } from "react-dom/server";
import { TournamentsApp } from "../src/ui";
import { createTournamentsClient, csvParts, csvText, pastDates, shortRangeDates, type UpcomingCsvField } from "../src/ui/client";
import { circuitChoiceLabel, circuitChoices, circuitsOf, filterTournaments } from "../src/ui/pages/UpcomingTournamentsPage";

const row = (name: string, state: string | null, circuits: UpcomingCsvField, events: UpcomingCsvField = null) => ({
  name,
  state,
  circuits,
  location: null,
  events,
  eventTypes: null as UpcomingCsvField,
});

describe("tournament list filters", () => {
  const rows = [row("Yale", "CT", "NDCA, TOC"), row("Glenbrooks", "IL", "TOC"), row("Local", "IL", null), row("Overseas", null, "WSDC")];

  it("filters by state and circuit, case-insensitively", () => {
    expect(filterTournaments(rows, { state: "il" }).map((t) => t.name)).toEqual(["Glenbrooks", "Local"]);
    expect(filterTournaments(rows, { circuit: "toc" }).map((t) => t.name)).toEqual(["Yale", "Glenbrooks"]);
    expect(filterTournaments(rows, { state: "IL", circuit: "TOC" }).map((t) => t.name)).toEqual(["Glenbrooks"]);
    expect(filterTournaments(rows, { query: "yale", circuit: "TOC" }).map((t) => t.name)).toEqual(["Yale"]);
    expect(filterTournaments(rows, {})).toHaveLength(4);
  });

  it("filters by several states at once, and by the unknown bucket", () => {
    expect(filterTournaments(rows, { states: ["CT", "IL"] }).map((t) => t.name)).toEqual(["Yale", "Glenbrooks", "Local"]);
    expect(filterTournaments(rows, { states: ["connecticut"] }).map((t) => t.name)).toEqual(["Yale"]);
    expect(filterTournaments(rows, { states: ["UNKNOWN"] }).map((t) => t.name)).toEqual(["Overseas"]);
    expect(filterTournaments(rows, { states: ["IL", "UNKNOWN"], circuit: "TOC" }).map((t) => t.name)).toEqual(["Glenbrooks"]);
    expect(filterTournaments(rows, { states: [] })).toHaveLength(4);
  });

  it("merges active circuits with circuits the upcoming list names", () => {
    expect(circuitsOf(rows[0])).toEqual(["NDCA", "TOC"]);
    const choices = circuitChoices(
      [{ abbr: "NDCA", name: "National Debate Coaches Association", state: null, country: "US", tournCount: 1, ids: { tabroom: 7 } }],
      rows,
    );
    expect(choices.map((c) => c.abbr)).toEqual(["TOC", "NDCA", "WSDC"]);
    expect(choices.find((c) => c.abbr === "NDCA")?.name).toBe("National Debate Coaches Association");
    expect(choices.map((c) => circuitChoiceLabel(c))).toEqual(["TOC (2)", "National Debate Coaches Association (1)", "WSDC (1)"]);
  });

  it("hides circuits with no tournaments and sorts the rest by tournament count", () => {
    const active = [
      { abbr: "EMPTY", name: "Empty Circuit", state: null, country: "US", tournCount: 0, ids: { tabroom: 1 } },
      { abbr: "NDCA", name: "National Debate Coaches Association", state: null, country: "US", tournCount: 1, ids: { tabroom: 7 } },
      { abbr: "NSDA", name: "National Speech & Debate Association", state: null, country: "US", tournCount: 80, ids: { tabroom: 9 } },
    ];
    expect(circuitChoices(active, rows).map((c) => c.abbr)).toEqual(["TOC", "NDCA", "WSDC"]);
    expect(circuitChoices(active, null).map((c) => [c.abbr, c.count])).toEqual([
      ["NSDA", 80],
      ["NDCA", 1],
    ]);
    expect(circuitChoices(active, null).map((c) => circuitChoiceLabel(c))).toEqual([
      "National Speech & Debate Association (80)",
      "National Debate Coaches Association (1)",
    ]);
    expect(circuitChoices(active, []).map((c) => c.abbr)).toEqual([]);
    expect(circuitChoices(active, rows).every((c) => c.count > 0)).toBe(true);
    expect(circuitChoices(active, null).map((c) => circuitChoiceLabel(c)).join(" ")).not.toContain("(0)");
  });

  it("accepts live Tabroom circuit arrays and odd values without throwing", () => {
    expect(circuitsOf({ circuits: ["", "KY", "NatCir", "TOC-UK"] })).toEqual(["KY", "NatCir", "TOC-UK"]);
    expect(circuitsOf({ circuits: null })).toEqual([]);
    expect(circuitsOf({ circuits: undefined })).toEqual([]);
    expect(csvParts(42)).toEqual(["42"]);
    expect(csvText(["NSDA", "TOC"])).toBe("NSDA, TOC");
    const live = [row("TOC Series", "KY", ["", "KY", "NatCir", "TOC-UK"], ["LD", "PF"])];
    expect(filterTournaments(live, { circuit: "natcir" }).map((t) => t.name)).toEqual(["TOC Series"]);
    expect(filterTournaments(live, { query: "ld" }).map((t) => t.name)).toEqual(["TOC Series"]);
  });
});

describe("upcoming client normalizes live Tabroom arrays", () => {
  it("stores circuits/events/eventTypes as comma strings", async () => {
    const client = createTournamentsClient("/api/tabroom", async (url) => {
      if (String(url).includes("/pages/invite/upcoming")) {
        return new Response(
          JSON.stringify([
            {
              id: "1",
              tournId: 1,
              webname: "x",
              name: "Live Open",
              location: "Austin",
              state: "TX",
              country: "US",
              start: "2026-12-01T00:00:00.000Z",
              end: "2026-12-02T00:00:00.000Z",
              circuits: ["", "TOC", "NSDA"],
              events: ["LD", "PF"],
              eventTypes: ["debate"],
            },
          ]),
          { status: 200 },
        );
      }
      if (String(url).includes("/host/demo")) return new Response(JSON.stringify({ tournId: 1, username: "demo" }), { status: 200 });
      return new Response(JSON.stringify({ detail: "Not found" }), { status: 404 });
    });
    const rows = await client.upcoming();
    expect(rows[0]).toMatchObject({
      name: "Live Open",
      circuits: "TOC, NSDA",
      events: "LD, PF",
      eventTypes: "debate",
    });
  });
});

describe("past tournaments and circuits", () => {
  const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

  function fake(routes: (url: string) => unknown) {
    const calls: string[] = [];
    const client = createTournamentsClient(
      "/api/tabroom",
      async (url) => {
        calls.push(String(url));
        const body = routes(String(url));
        return body === undefined ? new Response(JSON.stringify({ detail: "Not found" }), { status: 404 }) : json(body);
      },
      { liveApiBase: "/api/tabroom-beta" },
    );
    return { client, calls };
  }

  it("lists past tournaments with results from both sources, newest first", async () => {
    const { client, calls } = fake((url) => {
      if (url.startsWith("/api/tabroom/rest/tourns?")) return [{ id: 1, name: "Hosted Classic", start: "2026-10-01 14:00:00", end: "2026-10-02 23:00:00", city: "Austin", state: "TX" }];
      if (url.startsWith("/api/tabroom-beta/rest/tourns?"))
        return [
          { id: 2, name: "Old Open", start: "2026-09-20 14:00:00", end: "2026-09-21 23:00:00", state: "CA" },
          { id: 3, name: "New Open", start: "2026-10-20 14:00:00", end: "2026-10-20 23:00:00", state: "IL" },
        ];
      return undefined;
    });
    const rows = await client.pastTournaments({ now: new Date("2026-11-04T00:00:00Z") });
    expect(rows.map((r) => [r.tournId, r.source])).toEqual([
      [3, "tabroom"],
      [1, "hosted"],
      [2, "tabroom"],
    ]);
    expect(rows[1]).toMatchObject({ location: "Austin", state: "TX", fullDates: "Oct 1, 2026 – Oct 2, 2026" });
    const query = new URL(calls[0], "http://x").searchParams;
    expect(query.get("publishedResults")).toBe("true");
    expect(query.get("startBefore")).toBe("2026-11-04T00:00:00.000Z");
    expect(query.get("startAfter")).toBe("2026-09-05T00:00:00.000Z");
    expect(client.sourceOf(3)).toBe("tabroom");
  });

  it("lists the whole history when days is null", async () => {
    const calls: string[] = [];
    const client = createTournamentsClient("/api/tabroom", async (url) => {
      calls.push(String(url));
      return new Response(JSON.stringify([{ id: 9 }]), { status: 200 });
    });
    await client.pastTournaments({ days: null, now: new Date("2026-11-04T00:00:00Z") });
    const query = new URL(calls[0], "http://x").searchParams;
    expect(query.get("startBefore")).toBe("2026-11-04T00:00:00.000Z");
    expect(query.get("startAfter")).toBe(null);
    expect(query.get("publishedResults")).toBe("true");
  });

  it("sends a circuit upstream by each source's id and skips sources without it", async () => {
    const { client, calls } = fake((url) => (url.includes("/rest/tourns?") ? [] : undefined));
    await client.pastTournaments({ circuit: { abbr: "TOC", name: "TOC", state: null, country: null, tournCount: 3, ids: { tabroom: 42 } } });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain("/api/tabroom-beta/rest/tourns?");
    expect(new URL(calls[0], "http://x").searchParams.get("circuit")).toBe("42");
  });

  it("merges active circuits by abbreviation across sources", async () => {
    const { client } = fake((url) => {
      if (url.startsWith("/api/tabroom/rest/circuits/active")) return [{ id: 5, abbr: "TOC", name: "Tournament of Champions", tournCount: 1 }];
      if (url.startsWith("/api/tabroom-beta/rest/circuits/active"))
        return [
          { id: 42, abbr: "toc", name: "Tournament of Champions", tournCount: 30 },
          { id: 9, abbr: "NSDA", name: "National Speech & Debate Association", tournCount: 80 },
        ];
      return undefined;
    });
    const circuits = await client.activeCircuits();
    expect(circuits.map((c) => [c.abbr, c.tournCount, c.ids])).toEqual([
      ["NSDA", 80, { tabroom: 9 }],
      ["TOC", 31, { hosted: 5, tabroom: 42 }],
    ]);
  });

  it("formats past dates", () => {
    expect(pastDates("2026-10-20 14:00:00", "2026-10-20 23:00:00")).toBe("Oct 20, 2026");
    expect(pastDates(null, null)).toBe("");
  });

  it("formats short recent-results ranges", () => {
    expect(shortRangeDates("2026-12-02 14:00:00", "2026-12-04 23:00:00")).toBe("Dec 2-4");
    expect(shortRangeDates("2026-12-02 14:00:00", "2026-12-02 23:00:00")).toBe("Dec 2");
    expect(shortRangeDates("2026-12-28 14:00:00", "2027-01-02 23:00:00")).toBe("Dec 28, 2026 – Jan 2, 2027");
    expect(shortRangeDates("2026-11-28 14:00:00", "2026-12-02 23:00:00")).toBe("Nov 28 – Dec 2");
    expect(shortRangeDates(null, null)).toBe("");
  });
});

describe("Tournaments top bar", () => {
  it("server-renders a sticky one-row compact toolbar with States inline and no page title", () => {
    const html = renderToString(<TournamentsApp segments={[]} />);
    expect(html).toContain('data-tournaments-toolbar=""');
    expect(html).toContain('data-tournaments-controls=""');
    expect(html).toContain("sticky top-0");
    expect(html).toContain("flex-nowrap");
    expect(html).toContain("All");
    expect(html).toContain('aria-label="Filter by circuit"');
    expect(html).toContain('data-size="xs"');
    expect(html).toContain("States");
    expect(html).toContain("Results");
    // Prediction Markets lives inside the closed "More Tools" dropdown.
    expect(html).not.toContain('href="/practice/predictions"');
    expect(html).toContain("More Tools");
    expect(html).toContain(">Host<");
    expect(html).not.toContain(">Majors<");
    expect(html).not.toContain(">Markets<");
    expect(html).toContain('aria-label="More Tools"');
    expect(html).toContain('aria-label="Judges"');
    expect(html).toContain(">Judges<");
    expect(html).not.toContain(">Tournaments</h1>");
    expect(html).not.toContain("Invitations, pairings and results from Tabroom");
    // States toggle sits inside the single controls row, not on a second row below it.
    const controlsMatch = html.match(/<div data-tournaments-controls=""[^>]*>([\s\S]*?)<\/div><\/div>/);
    expect(controlsMatch).not.toBeNull();
    const controlsHtml = controlsMatch![1];
    expect(controlsHtml).toContain("More Tools");
    expect(controlsHtml).toContain(">Host<");
    expect(controlsHtml).toContain(">Judges<");
    expect(controlsHtml).toContain('aria-label="Filter by circuit"');
    expect(controlsHtml).toContain(">States<");
    expect(controlsHtml).toContain("Results");
    expect(controlsHtml).toContain('aria-label="Search tournaments"');
    // Compact h-7 sizing applies uniformly without bare h-9 classes on controls.
    expect(controlsHtml).toContain("h-7");
    expect(controlsHtml).not.toContain(" h-9");
  });
});
