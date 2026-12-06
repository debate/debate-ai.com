// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { TournamentHeatmap } from "../src/ui/heatmap/TournamentHeatmap";
import { setCityCoordinatesForTests } from "../src/ui/heatmap/city-coordinates";
import { click, render, text, unmountAll } from "./helpers/dom";

vi.mock("react-simple-maps/core", () => ({
  ComposableMap: ({ children, ...props }: { children?: unknown; "aria-label"?: string }) => (
    <div data-composable-map="" aria-label={props["aria-label"]}>
      {children as never}
    </div>
  ),
  Geographies: ({ children }: { children: (args: { geographies: Array<{ rsmKey: string; properties: { name: string } }> }) => unknown }) => (
    <div data-geographies="">
      {
        children({
          geographies: [
            { rsmKey: "tx", properties: { name: "Texas" } },
            { rsmKey: "ny", properties: { name: "New York" } },
          ],
        }) as never
      }
    </div>
  ),
  Geography: ({ geography, onClick, fill }: { geography: { rsmKey: string }; onClick?: () => void; fill?: string }) => (
    <button type="button" data-geo={geography.rsmKey} data-fill={fill} onClick={onClick}>
      {geography.rsmKey}
    </button>
  ),
  Marker: ({ children, coordinates }: { children?: unknown; coordinates: [number, number] }) => (
    <div data-marker="" data-lng={coordinates[0]} data-lat={coordinates[1]}>
      {children as never}
    </div>
  ),
}));

afterEach(() => {
  setCityCoordinatesForTests(null);
  unmountAll();
});

describe("TournamentHeatmap", () => {
  it("renders format filters, state fills and city markers from real rows", async () => {
    setCityCoordinatesForTests({
      TX: { dallas: [-96.8, 32.8] },
      NY: { "new york": [-74.0, 40.7] },
    });
    const onToggleState = vi.fn();
    const el = await render(
      <TournamentHeatmap
        selected={["TX"]}
        onToggleState={onToggleState}
        tourns={[
          {
            id: "1",
            tournId: 1,
            webname: null,
            name: "Dallas Open",
            location: "Dallas",
            state: "TX",
            country: "US",
            start: "",
            end: "",
            schoolCount: 40,
            events: "PF",
          },
          {
            id: "2",
            tournId: 2,
            webname: null,
            name: "Empire",
            location: "New York",
            state: "NY",
            country: "US",
            start: "",
            end: "",
            schoolCount: 10,
            events: "LD",
          },
        ]}
      />,
      null,
    );
    // Wait for the gazetteer effect.
    await vi.waitFor(() => expect(el.querySelector("[data-composable-map]")).not.toBeNull());
    expect(el.querySelector('[aria-label="Filter heatmap by format"]')).not.toBeNull();
    expect(el.querySelectorAll("[data-marker]")).toHaveLength(2);
    const tx = el.querySelector('[data-geo="tx"]') as HTMLButtonElement;
    expect(tx.getAttribute("data-fill")).toBe("#1d4f7a");
    await click(tx);
    expect(onToggleState).toHaveBeenCalledWith("TX");
    const pf = [...el.querySelectorAll("button[aria-pressed]")].find((b) => text(b) === "PF");
    await click(pf!);
    await vi.waitFor(() => expect(el.querySelectorAll("[data-marker]")).toHaveLength(1));
  });
});
