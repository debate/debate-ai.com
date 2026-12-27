// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vite-plus/test";
import { RecentResultsSection } from "../src/ui/pages/RecentResults";
import { UpcomingTournamentsPage } from "../src/ui/pages/UpcomingTournamentsPage";
import {
  TOURNAMENT_CIRCUITS_CELL_CLASS,
  TOURNAMENT_CIRCUITS_TEXT_CLASS,
  TOURNAMENT_NAME_CELL_CLASS,
  TOURNAMENT_NAME_LINK_CLASS,
} from "../src/ui/tournament-grid-cells";
import { TOURNAMENT_GRID_DEFAULT_WIDTHS } from "../src/ui/tournament-grid";
import type { UpcomingTournament } from "../src/ui/client";
import { clientWith, contextValue, render, settle, unmountAll } from "./helpers/dom";

afterEach(unmountAll);

const LONG_NAME = "FREE: The YDRC December Online Debate Invitational Championship";

const day = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();

function expectWrappedName(link: Element | null, name: string) {
  expect(link).toBeTruthy();
  expect(link!.textContent).toBe(name);
  expect(link!.className).toContain("whitespace-normal");
  expect(link!.className).toContain("break-words");
  expect(link!.className).not.toContain("truncate");
  expect(link!.className).not.toContain("whitespace-nowrap");
  for (const token of TOURNAMENT_NAME_LINK_CLASS.split(" ")) {
    expect(link!.className).toContain(token);
  }
}

function expectBoundedNameCell(cell: Element | null) {
  expect(cell).toBeTruthy();
  expect(cell!.className).toContain("overflow-hidden");
  expect(cell!.className).toContain("max-w-[200px]");
  expect(cell!.className).toContain("min-w-0");
  for (const token of TOURNAMENT_NAME_CELL_CLASS.split(" ")) {
    expect(cell!.className).toContain(token);
  }
}

describe("tournament listing name wrap", () => {
  it("keeps the wrap class tokens off truncate/nowrap", () => {
    expect(TOURNAMENT_NAME_LINK_CLASS).toContain("whitespace-normal");
    expect(TOURNAMENT_NAME_LINK_CLASS).toContain("break-words");
    expect(TOURNAMENT_NAME_LINK_CLASS).not.toContain("truncate");
    expect(TOURNAMENT_NAME_CELL_CLASS).toContain("overflow-hidden");
    expect(TOURNAMENT_NAME_CELL_CLASS).toContain("w-[200px]");
  });

  it("wraps a long upcoming tournament name inside the Name cell", async () => {
    const client = clientWith((path) => {
      if (path.includes("/host/demo")) return { tournId: 1, username: "demo" };
      if (path.includes("/rest/circuits/active")) return [];
      if (path.includes("/rest/tourns?")) return [];
      if (path.endsWith("/pages/invite/upcoming")) {
        return [
          {
            id: "21",
            tournId: 21,
            webname: null,
            name: LONG_NAME,
            location: "Hong Kong",
            state: null,
            country: null,
            start: iso(Date.now() + 2 * day),
            end: iso(Date.now() + 3 * day),
            circuits: ["NatCir"],
          },
        ];
      }
      if (path.includes("/host/tourns")) return new Response("{}", { status: 401 });
      if (path.endsWith("/rounds")) return [];
      if (path.endsWith("/results")) return {};
      return [];
    });

    const el = await render(<UpcomingTournamentsPage />, contextValue({ client }));
    await settle(20);
    const row = el.querySelector("[data-upcoming-row]");
    const cell = row?.querySelector("td");
    const link = row?.querySelector("a");
    expectWrappedName(link ?? null, LONG_NAME);
    expectBoundedNameCell(cell ?? null);
    expect(link?.getAttribute("title")).toBe(LONG_NAME);
    expect(el.textContent).toContain("Hong Kong");
    // Circuit tags are now in a separate column, not stacked under the name.
    const circuits = row?.querySelectorAll("td")[2];
    expect(circuits?.className).toBe(TOURNAMENT_CIRCUITS_CELL_CLASS);
    const tags = circuits?.querySelector("span");
    expect(tags?.textContent).toBe("NatCir");
    expect(tags?.className).toBe(TOURNAMENT_CIRCUITS_TEXT_CLASS);
  });

  it("keeps the Circuits column narrow and clamped to three lines", () => {
    expect(TOURNAMENT_GRID_DEFAULT_WIDTHS.circuits).toBeLessThanOrEqual(64);
    expect(TOURNAMENT_CIRCUITS_TEXT_CLASS).toContain("line-clamp-3");
    expect(TOURNAMENT_CIRCUITS_TEXT_CLASS).toContain("whitespace-normal");
    expect(TOURNAMENT_CIRCUITS_TEXT_CLASS).toContain("break-words");
    expect(TOURNAMENT_CIRCUITS_CELL_CLASS).toContain("overflow-hidden");
  });

  it("wraps a long recent-results tournament name inside the Name cell", async () => {
    const tourn: UpcomingTournament = {
      id: "1-past",
      tournId: 40372,
      webname: null,
      name: LONG_NAME,
      location: "Los Angeles",
      state: "CA",
      country: "US",
      start: "2026-11-20 14:00:00",
      end: "2026-11-22 23:00:00",
      fullDates: "Nov 20, 2026 – Nov 22, 2026",
      source: "hosted",
      schoolCount: 48,
      debateSchoolCount: 3,
      events: "OPLD, PF",
      listedEvents: [
        { abbr: "OPLD", type: "debate", entryCount: 20 },
        { abbr: "PF", type: "debate", entryCount: 18 },
      ],
    };
    const client = clientWith(() => []);
    const el = await render(<RecentResultsSection tourns={[tourn]} state="ready" />, contextValue({ client }));
    await settle();
    const row = el.querySelector("tr[data-depth='0']");
    const cell = row?.querySelector("td");
    const link = row?.querySelector("a");
    expectWrappedName(link ?? null, LONG_NAME);
    expect(cell?.className).toContain("overflow-hidden");
    expect(cell?.className).toContain("min-w-0");
    expect(link?.getAttribute("title")).toBe(LONG_NAME);
  });
});
