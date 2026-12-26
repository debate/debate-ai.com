// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vite-plus/test";
import { UpcomingTournamentsPage } from "../src/ui/pages/UpcomingTournamentsPage";
import { click, clientWith, contextValue, render, settle, text, unmountAll } from "./helpers/dom";

afterEach(() => unmountAll());

const day = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();

describe("upcoming expandable rows", () => {
  it("expands a row with pairings and shows the latest schematic", async () => {
    const client = clientWith((path) => {
      if (path.includes("/host/demo")) return { tournId: 1, username: "demo" };
      if (path.includes("/rest/circuits/active")) return [];
      if (path.includes("/rest/tourns?")) return [];
      if (path.includes("/rest/tourns/9/invite")) {
        return {
          id: 9,
          name: "Live Classic",
          city: "Austin",
          state: "TX",
          Events: [
            { id: 1, abbr: "OO", name: "Original Oratory", type: "speech", metadata: { entryCount: 12 } },
            { id: 2, abbr: "LD", name: "Lincoln Douglas", type: "debate", metadata: { entryCount: 20 } },
            { id: 3, abbr: "PF", name: "Public Forum", type: "debate", metadata: { entryCount: 22 } },
            { id: 4, abbr: "CONG", name: "Congress", type: "congress", metadata: { entryCount: 9 } },
          ],
        };
      }
      if (path.includes("/events/LD/field")) {
        return {
          Entries: [{ School: { name: "Alpha High" } }, { School: { name: "Beta High" } }],
        };
      }
      if (path.includes("/events/PF/field")) {
        return {
          Entries: [{ School: { name: "Beta High" } }, { School: { name: "Gamma Prep" } }],
        };
      }
      if (path.endsWith("/pages/invite/upcoming")) {
        return [
          {
            id: "9",
            tournId: 9,
            webname: null,
            name: "Live Classic",
            location: "Austin",
            state: "TX",
            country: null,
            start: iso(Date.now() - day),
            end: iso(Date.now() + day),
            schoolCount: 40,
            events: ["OO", "LD", "PF"],
            eventTypes: ["debate", "speech"],
            online: 0,
            hybrid: 0,
            inPerson: 12,
          },
        ];
      }
      if (path.includes("/host/tourns")) return new Response("{}", { status: 401 });
      if (path.endsWith("/rounds")) {
        return [
          {
            id: 1,
            type: "prelim",
            name: 1,
            label: "Round 1",
            Event: { id: 2, name: "Lincoln Douglas", abbr: "LD", type: "debate" },
          },
          {
            id: 2,
            type: "prelim",
            name: 2,
            label: "Round 2",
            Event: { id: 2, name: "Lincoln Douglas", abbr: "LD", type: "debate" },
          },
        ];
      }
      if (path.endsWith("/results")) return {};
      if (path.includes("/pages/invite/9/LD/2")) {
        return {
          id: 2,
          name: 2,
          label: "Round 2",
          type: "prelim",
          tz: "America/Chicago",
          startTime: iso(Date.now() - 3_600_000),
          Event: { id: 2, name: "Lincoln Douglas", abbr: "LD", type: "debate" },
          Sections: {
            "1": {
              id: 11,
              letter: "A",
              flight: null,
              Room: { id: 1, name: "Room 1" },
              Entries: {
                "1": { id: 101, code: "Alpha", name: "Alpha", side: 1 },
                "2": { id: 102, code: "Beta", name: "Beta", side: 2 },
              },
              Judges: {},
            },
          },
        };
      }
      return [];
    });

    const el = await render(<UpcomingTournamentsPage />, contextValue({ client }));
    await settle(20);
    expect(text(el)).toContain("Live Classic");
    expect([...el.querySelectorAll("table[aria-label='Upcoming tournaments'] thead th")].map((th) => th.textContent)).toEqual([
      "Name",
      "Location",
      "Circuits",
      "Debate schools",
      "Debate teams",
      "Debate",
      "Speakers",
      "Speech",
      "Date",
    ]);
    expect(text(el)).toContain("Austin, TX");
    expect(el.querySelector("[data-grid-count='schools']")?.textContent).toBe("3");
    expect(el.querySelector("[data-grid-count='teams']")?.textContent).toBe("42");
    expect(el.querySelector("[data-grid-count='speakers']")?.textContent).toBe("21");
    expect(text(el)).toContain("LD, PF");
    expect(text(el)).toContain("OO, CONG");
    expect(el.querySelector("[data-tournament-mode]")).toBeNull();
    const expand = el.querySelector<HTMLButtonElement>("[data-upcoming-expand]");
    expect(expand).toBeTruthy();
    await click(expand);
    await settle(20);
    expect(el.querySelector("[data-upcoming-pairings]")).toBeTruthy();
    expect(text(el)).toContain("Lincoln Douglas");
    expect(text(el)).toContain("Room 1");
  });

  it("does not show Register on the main upcoming list (detail keeps it)", async () => {
    const client = clientWith((path) => {
      if (path.includes("/host/demo")) return { tournId: 1, username: "demo" };
      if (path.includes("/rest/circuits/active")) return [];
      if (path.includes("/rest/tourns?")) return [];
      if (path.endsWith("/pages/invite/upcoming")) {
        return [
          {
            id: "12",
            tournId: 12,
            webname: null,
            name: "List Only Invite",
            location: null,
            state: "NY",
            country: null,
            start: iso(Date.now() + 2 * day),
            end: iso(Date.now() + 3 * day),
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
    expect(text(el)).toContain("List Only Invite");
    const row = el.querySelector("[data-upcoming-row]");
    expect(row).toBeTruthy();
    expect(row!.textContent).not.toMatch(/\bRegister(?:ed)?\b/);
  });

  it("does not offer expand when neither pairings nor results exist", async () => {
    const client = clientWith((path) => {
      if (path.includes("/host/demo")) return { tournId: 1, username: "demo" };
      if (path.includes("/rest/circuits/active")) return [];
      if (path.includes("/rest/tourns?")) return [];
      if (path.endsWith("/pages/invite/upcoming")) {
        return [
          {
            id: "11",
            tournId: 11,
            webname: null,
            name: "Quiet Invitational",
            location: null,
            state: "CA",
            country: null,
            start: iso(Date.now() + 5 * day),
            end: iso(Date.now() + 6 * day),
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
    expect(text(el)).toContain("Quiet Invitational");
    expect(el.querySelector("[data-upcoming-expand]")).toBeNull();
  });

  it("lists Online instead of a city, and Hybrid with the city after it", async () => {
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
            name: "Virtual Open",
            location: "Austin",
            state: "TX",
            country: null,
            start: iso(Date.now() + 2 * day),
            end: iso(Date.now() + 3 * day),
            online: 30,
            hybrid: 0,
            inPerson: 0,
          },
          {
            id: "22",
            tournId: 22,
            webname: null,
            name: "Hybrid Open",
            location: "Chicago",
            state: "IL",
            country: null,
            start: iso(Date.now() + 4 * day),
            end: iso(Date.now() + 5 * day),
            online: 3,
            hybrid: 1,
            inPerson: 10,
          },
          {
            id: "23",
            tournId: 23,
            webname: null,
            name: "City Online Open",
            location: "Online",
            state: "NY",
            country: null,
            start: iso(Date.now() + 6 * day),
            end: iso(Date.now() + 7 * day),
            online: 0,
            hybrid: 0,
            inPerson: 1,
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
    const rows = [...el.querySelectorAll("[data-upcoming-row]")];
    expect(rows).toHaveLength(3);
    const online = rows[0].querySelector("[data-tournament-mode='online']");
    expect(online?.textContent).toContain("Online");
    expect(online?.firstElementChild?.tagName.toLowerCase()).toBe("svg");
    expect(rows[0].textContent).not.toContain("Austin");
    const hybrid = rows[1].querySelector("[data-tournament-mode='hybrid']");
    expect(hybrid?.textContent).toContain("Hybrid, Chicago, IL");
    expect(hybrid?.querySelector("svg")).toBeTruthy();
    expect(rows[2].querySelector("[data-tournament-mode='online']")?.textContent).toContain("Online");
    expect(rows[2].textContent).not.toContain("Online, NY");
  });
});
