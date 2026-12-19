import { describe, expect, it } from "vite-plus/test";
import { TOP_ELIM_PLACES_SHOWN, placeNumber, placeOf, topPlacedRows, type PlaceRow } from "../src/ui/final-places";

const row = (place: string | null, rank: number | null, id: number): PlaceRow => ({
  place,
  rank,
  Entry: { id, code: `E${id}`, name: null },
  School: null,
});

describe("final-places helpers", () => {
  it("reads place text from place or rank", () => {
    expect(placeOf(row("2", null, 1))).toBe("2");
    expect(placeOf(row(null, 3, 2))).toBe("3");
    expect(placeOf(row(null, null, 3))).toBe("");
  });

  it("sorts by place number and caps the hub slice at champion through semis", () => {
    const rows = [row("5", null, 5), row("1", null, 1), row("3", null, 3), row("2", null, 2), row("4", null, 4)];
    expect(topPlacedRows(rows, TOP_ELIM_PLACES_SHOWN).map((r) => placeOf(r))).toEqual(["1", "2", "3", "4"]);
    expect(placeNumber(row("x", null, 9))).toBe(Number.POSITIVE_INFINITY);
    expect(topPlacedRows(null, 4)).toEqual([]);
  });
});
