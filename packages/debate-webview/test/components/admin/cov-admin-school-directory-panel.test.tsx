/** @vitest-environment jsdom */
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { SchoolDirectoryPanel } from "../../../src/components/admin/schools/SchoolDirectoryPanel";
import {
  bodyText,
  button,
  change,
  cleanup,
  clickAsync,
  flush,
  installDomShims,
  mockFetch,
  mount,
} from "../../helpers/dom";

const API = "/api/admin/school-directory";

function school(over: Record<string, unknown> = {}) {
  return {
    handle: "emory",
    name: "Emory University",
    level: "college",
    firstYear: 2020,
    lastYear: 2026,
    ranked: true,
    missing: ["logo"],
    aliases: ["Emory", "Emory U"],
    ...over,
  };
}

const REPORT = {
  builtAt: "2026-05-06T07:08:09.000Z",
  total: 1234,
  counts: { college: 34, highSchool: 1200 },
  missing: [
    school(),
    school({ handle: "lex-high", name: "Lexington High", level: "highSchool", firstYear: 2024, lastYear: 2024, ranked: false, missing: ["name", "logo"], aliases: [] }),
    school({ handle: "mount-vernon", name: "Mount Vernon", level: "highSchool", firstYear: 2022, lastYear: 2025, ranked: false, missing: ["name"], aliases: ["MV"] }),
  ],
  similar: [
    {
      key: "lex",
      schools: [
        { handle: "lexington", name: "Lexington", lastYear: 2025 },
        { handle: "lex-high", name: "Lexington High", lastYear: 2024 },
      ],
    },
  ],
};

const rows = () => [...document.querySelectorAll("tbody tr")].map((tr) => tr.textContent!);
const filterInput = () => document.querySelector("input[placeholder='Filter by name']") as HTMLInputElement;

beforeAll(installDomShims);
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("SchoolDirectoryPanel", () => {
  it("loads the report: summary line, default 'No name' filter, counts and similar names", async () => {
    mockFetch([{ method: "GET", match: API, respond: REPORT }]);
    mount(<SchoolDirectoryPanel />);
    await flush();
    const text = bodyText();
    expect(text).toContain("1,234 schools (34 colleges, 1,200 high schools)");
    expect(text).toContain(`built ${new Date(REPORT.builtAt).toLocaleString()}`);
    expect(button("No name (2)")).toBeTruthy();
    expect(button("No logo (2)")).toBeTruthy();
    expect(button("All (3)")).toBeTruthy();
    // Default filter: only schools missing a name.
    expect(rows()).toHaveLength(2);
    expect(rows()[0]).toContain("Lexington High");
    expect(rows()[0]).toContain("@lex-high");
    expect(rows()[0]).toContain("High school");
    expect(rows()[0]).toContain("2024");
    expect(rows()[0]).not.toContain("2024–2024");
    expect(rows()[1]).toContain("2022–2025");

    const similar = [...document.querySelectorAll("li")].map((li) => li.textContent);
    expect(similar).toEqual(["Lexington @lexington · 2025Lexington High @lex-high · 2024"]);
    expect(document.querySelector("a[href='/@lexington']")).not.toBeNull();
  });

  it("switches between the missing-info filters and shows badges, ranked flag and aliases", async () => {
    mockFetch([{ method: "GET", match: API, respond: REPORT }]);
    mount(<SchoolDirectoryPanel />);
    await flush();
    await clickAsync(button("No logo (2)"));
    expect(rows()).toHaveLength(2);
    expect(rows().some((r) => r.includes("Emory University"))).toBe(true);
    const emory = rows().find((r) => r.includes("Emory University"))!;
    expect(emory).toContain("College");
    expect(emory).toContain("ranked now");
    expect(emory).toContain("Emory · Emory U");
    expect(emory).toContain("No logo");

    await clickAsync(button("All (3)"));
    expect(rows()).toHaveLength(3);
    expect(rows().filter((r) => r.includes("ranked now"))).toHaveLength(1);
    expect(document.querySelector("a[href='/@emory']")!.textContent).toBe("Emory University");
  });

  it("filters by name or handle, case-insensitively, and shows the empty state", async () => {
    mockFetch([{ method: "GET", match: API, respond: REPORT }]);
    mount(<SchoolDirectoryPanel />);
    await flush();
    await clickAsync(button("All (3)"));
    change(filterInput(), " MOUNT ");
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toContain("Mount Vernon");
    change(filterInput(), "lex-high");
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toContain("Lexington High");
    change(filterInput(), "nothing-like-this");
    expect(rows()).toHaveLength(0);
    expect(bodyText()).toContain("Nothing missing here.");
  });

  it("shows 'not built yet' when the report has no build time", async () => {
    mockFetch([{ method: "GET", match: API, respond: { ...REPORT, builtAt: null } }]);
    mount(<SchoolDirectoryPanel />);
    await flush();
    expect(bodyText()).toContain("· not built yet");
  });

  it("shows empty-similar-names text when there are none", async () => {
    mockFetch([{ method: "GET", match: API, respond: { ...REPORT, similar: [] } }]);
    mount(<SchoolDirectoryPanel />);
    await flush();
    expect(bodyText()).toContain("No similar names.");
  });

  it("caps the table at 100 rows until Show all", async () => {
    const many = Array.from({ length: 130 }, (_, i) => school({ handle: `school-${i}`, name: `School ${i}`, missing: ["name"], aliases: [] }));
    mockFetch([{ method: "GET", match: API, respond: { ...REPORT, missing: many } }]);
    mount(<SchoolDirectoryPanel />);
    await flush();
    expect(rows()).toHaveLength(100);
    await clickAsync(button("Show all 130"));
    expect(rows()).toHaveLength(130);
    expect(bodyText()).not.toContain("Show all");
  });

  it("does not offer Show all at or below 100 rows", async () => {
    const hundred = Array.from({ length: 100 }, (_, i) => school({ handle: `s${i}`, name: `S ${i}`, missing: ["name"], aliases: [] }));
    mockFetch([{ method: "GET", match: API, respond: { ...REPORT, missing: hundred } }]);
    mount(<SchoolDirectoryPanel />);
    await flush();
    expect(rows()).toHaveLength(100);
    expect(bodyText()).not.toContain("Show all");
  });

  it("Rebuild now POSTs, shows Working… while busy, then swaps in the new report", async () => {
    let release!: (r: unknown) => void;
    const { calls } = mockFetch([
      { method: "POST", match: API, respond: () => new Promise((resolve) => (release = resolve)) },
      { method: "GET", match: API, respond: REPORT },
    ]);
    mount(<SchoolDirectoryPanel />);
    await flush();
    await clickAsync(button("Rebuild now"));
    expect(calls.at(-1)!.method).toBe("POST");
    expect(button("Working…").disabled).toBe(true);
    const { act } = await import("react");
    await act(async () => release({ ...REPORT, total: 5, counts: { college: 1, highSchool: 4 }, missing: [] }));
    await flush();
    expect(bodyText()).toContain("5 schools (1 colleges, 4 high schools)");
    expect(bodyText()).toContain("Nothing missing here.");
    expect(button("Rebuild now").disabled).toBe(false);
  });

  it("shows the server's error, and a status fallback when there is none", async () => {
    mockFetch([{ method: "GET", match: API, respond: { error: "Admins only" }, status: 403 }]);
    mount(<SchoolDirectoryPanel />);
    await flush();
    expect(bodyText()).toContain("Admins only");
    expect(bodyText()).not.toContain("schools (");
    cleanup();

    mockFetch([{ method: "GET", match: API, respond: new Response("down", { status: 503 }) }]);
    mount(<SchoolDirectoryPanel />);
    await flush();
    expect(bodyText()).toContain("Request failed (503)");
  });

  it("clears an earlier error once a retry succeeds", async () => {
    let n = 0;
    mockFetch([
      { method: "GET", match: API, respond: () => (++n === 1 ? new Response("{}", { status: 500 }) : REPORT) },
      { method: "POST", match: API, respond: REPORT },
    ]);
    mount(<SchoolDirectoryPanel />);
    await flush();
    expect(bodyText()).toContain("Request failed (500)");
    await clickAsync(button("Rebuild now"));
    expect(bodyText()).not.toContain("Request failed");
    expect(bodyText()).toContain("1,234 schools");
  });
});
