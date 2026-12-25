import { afterEach, describe, expect, it } from "vite-plus/test";
import {
  aggregateHeatmapData,
  bubbleRadius,
  heatmapCityLabel,
  heatmapTournamentHref,
  heatmapTournamentIsPast,
  stateFill,
  tournamentMatchesFormat,
  tournamentTeamCount,
} from "../src/ui/heatmap/aggregate";
import { cityNameOf, coordinatesFor, setCityCoordinatesForTests } from "../src/ui/heatmap/city-coordinates";
import type { UpcomingTournament } from "../src/ui/client";

afterEach(() => setCityCoordinatesForTests(null));

const gazetteer: Record<string, Record<string, [number, number]>> = {
  TX: { dallas: [-96.797, 32.7767], austin: [-97.7431, 30.2672] },
  NY: { "new york": [-74.006, 40.7128] },
  CA: { "los angeles": [-118.2437, 34.0522] },
};

function row(partial: Partial<UpcomingTournament> & Pick<UpcomingTournament, "tournId" | "name">): UpcomingTournament {
  return {
    id: String(partial.tournId),
    webname: null,
    location: null,
    state: null,
    country: "US",
    start: "",
    end: "",
    ...partial,
  };
}

describe("city coordinates", () => {
  it("parses the city from a location string", () => {
    expect(cityNameOf("Dallas, TX")).toBe("Dallas");
    expect(cityNameOf("Los Angeles")).toBe("Los Angeles");
    expect(cityNameOf(null)).toBeNull();
  });

  it("resolves gazetteer hits and falls back to the state centroid", () => {
    expect(coordinatesFor({ location: "Dallas, TX", state: "TX" }, gazetteer)).toMatchObject({
      city: "Dallas",
      state: "TX",
      coordinates: [-96.797, 32.7767],
    });
    expect(coordinatesFor({ location: "Nowhereville", state: "TX" }, gazetteer)?.coordinates[0]).toBeCloseTo(-99.9, 0);
    expect(coordinatesFor({ location: "Toronto", state: "ON", country: "CA" }, gazetteer)).toBeNull();
  });
});

describe("tournamentTeamCount / format match", () => {
  it("uses schoolCount and defaults missing sizes to 1", () => {
    expect(tournamentTeamCount({ schoolCount: 42 })).toBe(42);
    expect(tournamentTeamCount({ schoolCount: 0 })).toBe(1);
    expect(tournamentTeamCount({})).toBe(1);
  });

  it("matches top formats from event abbreviations", () => {
    expect(tournamentMatchesFormat({ name: "X", events: "VPF, LD" }, "pf")).toBe(true);
    expect(tournamentMatchesFormat({ name: "X", events: "VPF, LD" }, "policy")).toBe(false);
    expect(tournamentMatchesFormat({ name: "X", events: "VPF, LD" }, null)).toBe(true);
    expect(tournamentMatchesFormat({ name: "College Policy Classic", events: null }, "college-policy")).toBe(true);
  });

  it("matches college-policy through circuits when event text does not say NDT/CEDA", () => {
    expect(tournamentMatchesFormat({ name: "Northwestern", events: "Open", circuits: "NDT" }, "college-policy")).toBe(true);
    expect(tournamentMatchesFormat({ name: "Northwestern", events: "Open", circuits: "CEDA" }, "college-policy")).toBe(true);
    expect(tournamentMatchesFormat({ name: "Northwestern", events: "Open", circuits: "NatCir" }, "college-policy")).toBe(false);
    expect(tournamentMatchesFormat({ name: "Northwestern", events: "Open", circuits: "NDT" }, "policy")).toBe(false);
    expect(tournamentMatchesFormat({ name: "Northwestern", events: "Open" }, "college-policy")).toBe(false);
  });
});

describe("aggregateHeatmapData", () => {
  it("sums state fills and city markers from school counts", () => {
    const data = aggregateHeatmapData(
      [
        row({ tournId: 1, name: "Dallas Open", location: "Dallas", state: "TX", schoolCount: 40, events: "PF" }),
        row({ tournId: 2, name: "Dallas II", location: "Dallas, TX", state: "TX", schoolCount: 10, events: "LD" }),
        row({ tournId: 3, name: "Empire", location: "New York", state: "NY", schoolCount: 25, events: "PF" }),
        row({ tournId: 4, name: "Online", location: "Online", state: null, schoolCount: 99, events: "PF" }),
      ],
      { gazetteer },
    );
    expect(data.stateTotals.get("TX")).toBe(50);
    expect(data.stateTotals.get("NY")).toBe(25);
    expect(data.cities.map((c) => [c.id, c.value, c.tournaments])).toEqual([
      ["dallas|TX", 50, 2],
      ["new york|NY", 25, 1],
    ]);
    expect(data.cities[0].items.map((i) => i.tournId)).toEqual([1, 2]);
    expect(data.cities[0].items[0]).toMatchObject({ name: "Dallas Open", schoolCount: 40 });
    expect(data.maxCityValue).toBe(50);
    expect(data.maxStateValue).toBe(50);
  });

  it("filters by format before aggregating", () => {
    const data = aggregateHeatmapData(
      [
        row({ tournId: 1, name: "A", location: "Dallas", state: "TX", schoolCount: 40, events: "PF, LD" }),
        row({ tournId: 2, name: "B", location: "Austin", state: "TX", schoolCount: 10, events: "CX" }),
      ],
      { format: "policy", gazetteer: gazetteer },
    );
    expect(data.cities).toHaveLength(1);
    expect(data.cities[0]).toMatchObject({ city: "Austin", value: 10 });
    expect(data.cities[0].items).toHaveLength(1);
  });

  it("aggregates NDT/CEDA circuit rows under college-policy regardless of event text", () => {
    const college = [
      row({ tournId: 1, name: "Northwestern", location: "Evanston", state: "IL", schoolCount: 12, events: "Open", circuits: "NDT" }),
      row({ tournId: 2, name: "Harvard", location: "Cambridge", state: "MA", schoolCount: 20, events: "Open", circuits: "CEDA" }),
      row({ tournId: 3, name: "Berkeley", location: "Berkeley", state: "CA", schoolCount: 15, events: "Open" }),
    ];
    const gazetteer: Record<string, Record<string, [number, number]>> = {
      IL: { evanston: [-87.68, 42.05] },
      MA: { cambridge: [-71.11, 42.37] },
      CA: { berkeley: [-122.27, 37.87] },
    };
    const data = aggregateHeatmapData(college, { format: "college-policy", gazetteer: gazetteer });
    expect(data.cities.map((c) => c.city).sort()).toEqual(["Cambridge", "Evanston"]);
    expect(data.cities.map((c) => c.items.map((i) => i.tournId))).toEqual(expect.arrayContaining([[1], [2]]));
    expect(data.stateTotals.get("CA")).toBeUndefined();

    const policyData = aggregateHeatmapData(college, { format: "policy", gazetteer: gazetteer });
    expect(policyData.cities).toHaveLength(0);
  });

  it("marks finished tournaments as past for results links", () => {
    const now = Date.parse("2026-03-01T00:00:00Z");
    const data = aggregateHeatmapData(
      [
        row({
          tournId: 1,
          name: "Past Dallas",
          location: "Dallas",
          state: "TX",
          schoolCount: 12,
          events: "PF",
          start: "2026-02-01 00:00:00",
          end: "2026-02-02 00:00:00",
        }),
        row({
          tournId: 2,
          name: "Future Dallas",
          location: "Dallas",
          state: "TX",
          schoolCount: 8,
          events: "LD",
          start: "2026-04-01 00:00:00",
          end: "2026-04-02 00:00:00",
        }),
      ],
      { gazetteer, now },
    );
    expect(data.cities[0].items.map((i) => [i.tournId, i.past])).toEqual([
      [1, true],
      [2, false],
    ]);
  });
});

describe("heatmapTournamentIsPast / href", () => {
  it("routes past rows to results and upcoming to the invite page", () => {
    expect(heatmapTournamentIsPast({ start: "2020-01-01", end: "2020-01-02" }, Date.parse("2021-01-01"))).toBe(true);
    expect(heatmapTournamentIsPast({ start: "2030-01-01", end: "2030-01-02" }, Date.parse("2021-01-01"))).toBe(false);
    const hrefs = { tournament: (id: number) => `/t/${id}`, results: (id: number) => `/t/${id}/results` };
    expect(heatmapTournamentHref({ tournId: 9, past: true }, hrefs)).toBe("/t/9/results");
    expect(heatmapTournamentHref({ tournId: 9, past: false }, hrefs)).toBe("/t/9");
  });
});

describe("bubble and fill scales", () => {
  it("scales radius with sqrt(value/max) and colors states by total", () => {
    expect(bubbleRadius(100, 100, 3, 14)).toBe(14);
    expect(bubbleRadius(25, 100, 3, 14)).toBe(3 + 11 * 0.5);
    expect(bubbleRadius(0, 100)).toBe(3);
    expect(stateFill(undefined, 10)).toBe("#e8eef5");
    expect(stateFill(10, 10)).toBe("#1f4e7a");
    expect(
      heatmapCityLabel({ id: "a", city: "Dallas", state: "TX", coordinates: [0, 0], value: 2, tournaments: 1, items: [] }),
    ).toContain("2 teams");
  });
});
