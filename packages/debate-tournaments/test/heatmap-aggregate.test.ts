import { afterEach, describe, expect, it } from "vitest";
import {
  aggregateHeatmapData,
  bubbleRadius,
  heatmapCityLabel,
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
    expect(data.maxCityValue).toBe(50);
    expect(data.maxStateValue).toBe(50);
  });

  it("filters by format before aggregating", () => {
    const data = aggregateHeatmapData(
      [
        row({ tournId: 1, name: "A", location: "Dallas", state: "TX", schoolCount: 40, events: "PF, LD" }),
        row({ tournId: 2, name: "B", location: "Austin", state: "TX", schoolCount: 10, events: "CX" }),
      ],
      { format: "policy", gazetteer },
    );
    expect(data.cities).toHaveLength(1);
    expect(data.cities[0]).toMatchObject({ city: "Austin", value: 10 });
  });
});

describe("bubble and fill scales", () => {
  it("scales radius with sqrt(value/max) and colors states by total", () => {
    expect(bubbleRadius(100, 100, 3, 14)).toBe(14);
    expect(bubbleRadius(25, 100, 3, 14)).toBe(3 + 11 * 0.5);
    expect(bubbleRadius(0, 100)).toBe(3);
    expect(stateFill(undefined, 10)).toBe("#e8eef5");
    expect(stateFill(10, 10)).toBe("#1f4e7a");
    expect(heatmapCityLabel({ id: "a", city: "Dallas", state: "TX", coordinates: [0, 0], value: 2, tournaments: 1 })).toContain(
      "2 teams",
    );
  });
});
