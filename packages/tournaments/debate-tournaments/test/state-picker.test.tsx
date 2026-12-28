// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { StatePicker, stateSummary, toggleState } from "../src/ui/pages/StatePicker";
import { UpcomingTournamentsPage } from "../src/ui/pages/UpcomingTournamentsPage";
import { UNKNOWN_STATE, normalizeUsState, stateCounts, stateKeyOf, unplacedRows, usStateOf } from "../src/ui/us-states";
import { clientWith, click, contextValue, render, settle, text, type, unmountAll } from "./helpers/dom";

vi.mock("../src/ui/heatmap/TournamentHeatmap", () => ({
  TournamentHeatmap: ({ tourns }: { tourns: unknown[] }) => (
    <div data-tournament-heatmap="" data-tourn-count={tourns?.length ?? 0} />
  ),
}));

afterEach(unmountAll);

const stateGroup = (el: HTMLElement) => el.querySelector('[role="group"][aria-label="Filter by state"]') as HTMLElement;
const stateButtons = (el: HTMLElement) => [...stateGroup(el).querySelectorAll("button[aria-pressed]")] as HTMLButtonElement[];

describe("placing tournaments in a US state", () => {
  it("reads postal codes and full names in any case", () => {
    expect(normalizeUsState("tx")).toBe("TX");
    expect(normalizeUsState(" New  York ")).toBe("NY");
    expect(normalizeUsState("Washington DC")).toBe("DC");
    expect(normalizeUsState("ON")).toBeNull();
    expect(normalizeUsState("")).toBeNull();
    expect(normalizeUsState(null)).toBeNull();
  });

  it("falls back to the end of the location, and never places a non-US country", () => {
    expect(usStateOf({ state: "IL", location: null })).toBe("IL");
    expect(usStateOf({ state: null, location: "Austin, TX" })).toBe("TX");
    expect(usStateOf({ state: null, location: "Austin" })).toBeNull();
    expect(usStateOf({ state: "", location: "Queens", country: "US" })).toBe("NY");
    expect(usStateOf({ state: "", location: "Online", country: "US" })).toBeNull();
    expect(usStateOf({ state: "WA", country: "CA" })).toBeNull();
    expect(usStateOf({ state: "WA", country: "US" })).toBe("WA");
    expect(stateKeyOf({ state: null, location: null })).toBe(UNKNOWN_STATE);
  });

  it("counts states by name with the unknown bucket last, keeping selected empty ones", () => {
    const rows = [{ state: "TX" }, { state: "AL" }, { state: "tx" }, { state: null }, { state: "ON" }];
    expect(stateCounts(rows).map((c) => [c.code, c.name, c.count])).toEqual([
      ["AL", "Alabama", 1],
      ["TX", "Texas", 2],
      [UNKNOWN_STATE, "Other / unknown", 2],
    ]);
    expect(stateCounts(rows, ["NY"]).find((c) => c.code === "NY")).toMatchObject({ count: 0, name: "New York" });
    expect(unplacedRows(rows)).toHaveLength(2);
  });
});

describe("selection helpers", () => {
  it("toggles a state in and out and summarises the selection", () => {
    expect(toggleState([], "TX")).toEqual(["TX"]);
    expect(toggleState(["TX", "NY"], "TX")).toEqual(["NY"]);
    expect(stateSummary([])).toBe("All");
    expect(stateSummary(["NY"])).toBe("New York");
    expect(stateSummary(["NY", "TX", "CA"])).toBe("3");
  });
});

const options = stateCounts([{ state: "TX" }, { state: "TX" }, { state: "NY" }, { state: null }]);

describe("StatePicker accessibility", () => {
  it("is collapsed to one toggle that reports expanded state", async () => {
    const el = await render(<StatePicker options={options} selected={[]} onChange={() => {}} />, null);
    const toggle = el.querySelector("button[aria-expanded]") as HTMLButtonElement;
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(el.querySelectorAll("button[aria-pressed]")).toHaveLength(0);
    await click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(el.querySelector(`#${CSS.escape(toggle.getAttribute("aria-controls")!)}`)).not.toBeNull();
  });

  it("renders each state as a real button with aria-pressed, a hidden icon and the name as text", async () => {
    const el = await render(<StatePicker options={options} selected={["TX"]} onChange={() => {}} defaultOpen />, null);
    const buttons = stateButtons(el);
    expect(buttons.map((b) => b.tagName)).toEqual(["BUTTON", "BUTTON", "BUTTON"]);
    expect(buttons.map((b) => text(b.querySelector(".sr-only")))).toEqual(["New York, 1 tournament", "Texas, 2 tournaments", "Other / unknown, 1 tournament"]);
    expect(buttons.map((b) => b.getAttribute("aria-pressed"))).toEqual(["false", "true", "false"]);
    for (const b of buttons) {
      expect(b.type).toBe("button");
      expect(b.querySelector("[aria-hidden]")).not.toBeNull();
      expect(b.querySelector(".sr-only")?.hasAttribute("aria-hidden")).toBe(false);
    }
    expect(stateGroup(el)?.getAttribute("aria-label")).toBe("Filter by state");
    expect(el.querySelector("[data-tournament-heatmap]")).not.toBeNull();
  });

  it("selects several states and clears them with the reset button", async () => {
    const onChange = vi.fn();
    const el = await render(<StatePicker options={options} selected={["NY"]} onChange={onChange} defaultOpen />, null);
    const tx = stateButtons(el).find((b) => text(b).includes("Texas"));
    await click(tx!);
    expect(onChange).toHaveBeenLastCalledWith(["NY", "TX"]);
    const clear = [...el.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === "Clear states");
    await click(clear!);
    expect(onChange).toHaveBeenLastCalledWith([]);
  });

  it("offers no reset when nothing is selected and leaves buttons keyboard-focusable", async () => {
    const el = await render(<StatePicker options={options} selected={[]} onChange={() => {}} defaultOpen />, null);
    expect([...el.querySelectorAll("button")].some((b) => b.getAttribute("aria-label") === "Clear states")).toBe(false);
    for (const b of stateButtons(el)) expect(b.tabIndex).toBeGreaterThanOrEqual(0);
  });
});

describe("state picker on the Tournaments list", () => {
  const row = (id: number, name: string, state: string | null, city: string | null = null) => ({
    id: String(id),
    tournId: id,
    webname: null,
    name,
    location: city,
    state,
    country: null,
    start: "2027-01-10T00:00:00Z",
    end: "2027-01-11T00:00:00Z",
    fullDates: "Jan 10, 2027",
  });
  const upcoming = [row(1, "Alamo Classic", "TX"), row(2, "Empire Open", "NY"), row(3, "Lone Star Swing", null, "Dallas, TX"), row(4, "Mystery Meet", null)];

  const page = () =>
    render(
      <UpcomingTournamentsPage />,
      contextValue({
        client: clientWith((path) => (path.includes("/pages/invite/upcoming") ? upcoming : path.endsWith("/host/tourns") ? { tournaments: [] } : [])),
      }),
    );

  const names = (el: HTMLElement) =>
    [...el.querySelectorAll("[data-upcoming-row] a")].map((n) => n.textContent?.trim()).filter(Boolean);
  const openPicker = (el: HTMLElement) => click([...el.querySelectorAll("button[aria-expanded]")].find((b) => text(b).startsWith("States"))!);
  const press = async (el: HTMLElement, label: string) =>
    click(stateButtons(el).find((b) => text(b.querySelector(".sr-only")).startsWith(label))!);

  it("filters the list by one or several states and resets", async () => {
    const el = await page();
    await settle();
    expect(names(el)).toEqual(["Alamo Classic", "Empire Open", "Lone Star Swing", "Mystery Meet"]);
    await openPicker(el);
    expect(el.querySelector("[data-tournament-heatmap]")).not.toBeNull();
    await press(el, "Texas");
    expect(names(el)).toEqual(["Alamo Classic", "Lone Star Swing"]);
    await press(el, "New York");
    expect(names(el)).toEqual(["Alamo Classic", "Empire Open", "Lone Star Swing"]);
    await press(el, "Other / unknown");
    expect(names(el)).toHaveLength(4);
    await click([...el.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === "Clear states")!);
    expect(stateButtons(el).filter((b) => b.getAttribute("aria-pressed") === "true")).toHaveLength(0);
    expect(names(el)).toHaveLength(4);
  });

  it("narrows the picker's counts to the search", async () => {
    const el = await page();
    await settle();
    await openPicker(el);
    await type(el.querySelector('input[aria-label="Search tournaments"]'), "alamo");
    const labels = stateButtons(el).map((b) => text(b.querySelector(".sr-only")));
    expect(labels).toEqual(["Texas, 1 tournament"]);
  });

  it("places the States trigger and Clear button in the single controls row and expands the panel beneath it", async () => {
    const el = await page();
    await settle();
    const toolbar = el.querySelector("[data-tournaments-toolbar]") as HTMLElement;
    const controls = toolbar.querySelector("[data-tournaments-controls]") as HTMLElement;
    const statesToggle = [...controls.querySelectorAll("button[aria-expanded]")].find((b) =>
      text(b).startsWith("States"),
    ) as HTMLButtonElement | undefined;

    expect(statesToggle).toBeDefined();
    expect(toolbar.children).toHaveLength(1);
    expect(toolbar.firstElementChild).toBe(controls);

    // Every interactive control in the top row uses compact xs/h-7 sizing.
    const moreTools = controls.querySelector('button[aria-label="More Tools"]') as HTMLElement;
    const hostLink = controls.querySelector('a[aria-label="Host Tournament"]') as HTMLElement;
    const judges = controls.querySelector('button[aria-label="Judges"]') as HTMLElement;
    const circuit = controls.querySelector('button[aria-label="Filter by circuit"]') as HTMLElement;
    const results = [...controls.querySelectorAll("button")].find((b) => text(b).includes("Results")) as HTMLElement;
    const search = controls.querySelector('input[aria-label="Search tournaments"]') as HTMLElement;

    for (const control of [moreTools, hostLink, judges, statesToggle!, results, search]) {
      expect(control.className).toContain("h-7");
      expect(control.className).toContain("text-xs");
    }
    for (const button of [moreTools, hostLink, judges, statesToggle!, results]) {
      expect(button.className).toContain("min-h-0!");
    }
    expect(circuit.getAttribute("data-size")).toBe("xs");
    expect(circuit.className).toContain("data-[size=xs]:min-h-0!");
    // Root wrapper constrains to viewport width inside flex-col shells so mobile overflow-x-auto works.
    expect(toolbar.parentElement!.className).toContain("w-full");
    expect(toolbar.parentElement!.className).toContain("min-w-0");

    // Opening expands the chip grid + heatmap inside the toolbar but outside the scrollable controls row.
    await click(statesToggle!);
    const panelId = statesToggle!.getAttribute("aria-controls")!;
    const panel = toolbar.querySelector(`#${CSS.escape(panelId)}`) as HTMLElement;
    expect(panel).not.toBeNull();
    expect(controls.contains(panel)).toBe(false);
    expect(toolbar.children).toHaveLength(2);

    // Selecting a state shows the compact Clear button inside the controls row.
    await press(el, "Texas");
    const clear = controls.querySelector('button[aria-label="Clear states"]') as HTMLButtonElement | null;
    expect(clear).not.toBeNull();
    expect(clear!.className).toContain("h-7");
  });
});
