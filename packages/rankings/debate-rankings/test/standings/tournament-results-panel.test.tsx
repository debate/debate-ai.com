// @vitest-environment jsdom
/**
 * @fileoverview Coaching → Tournament results: on load it adopts the
 * account's results and uploads this browser's, signed out it stays local and
 * says so, and logging, importing and removing a result reach the account.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { act } from "react";
import { TournamentResultsPanel, buildTournamentResultOpenHref } from "../../src/leaderboard/standings/TournamentResultsPanel";
import { listTournamentResults, type TournamentResultRecord } from "../../src/state/tournamentResults";
import { click, flush, mount, type, type Mounted } from "../helpers/mount";

const result = (id: string, overrides: Partial<TournamentResultRecord> = {}): TournamentResultRecord => ({
  id,
  teamId: "Lexington AB",
  tournamentName: "Glenbrooks",
  date: "2026-11-21",
  division: "PF",
  bidLevel: 2,
  finish: "quarterfinalist",
  prelimWins: 5,
  prelimLosses: 2,
  school: "Lexington",
  level: "high-school",
  entries: 125,
  schoolCount: 16,
  ...overrides,
});

const fetchMock = vi.fn();
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let mounted: Mounted | null = null;

/** Routes the GET to `account`; every PUT / DELETE succeeds. */
function serve(account: unknown, status = 200) {
  fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => {
    if (!init?.method) return json(account, status);
    return json({ success: true });
  });
}

const calls = (method: string) =>
  fetchMock.mock.calls.filter(([, init]) => (init as RequestInit | undefined)?.method === method).map(([url]) => String(url));

async function render(highlightId?: string) {
  mounted = await mount(<TournamentResultsPanel highlightId={highlightId} />);
  await flush();
  await flush();
  return mounted.container;
}

const text = (el: Element) => el.textContent ?? "";
const input = (c: HTMLElement, label: string) =>
  Array.from(c.querySelectorAll("label")).find((l) => l.textContent?.startsWith(label))!.querySelector("input, select") as
    | HTMLInputElement
    | HTMLSelectElement;

async function choose(select: HTMLSelectElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set;
  await flush(() => {
    setter?.call(select, value);
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

async function submit(form: HTMLFormElement) {
  await act(async () => {
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
  await flush();
}

beforeEach(() => {
  localStorage.clear();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
  vi.unstubAllGlobals();
});

describe("TournamentResultsPanel", () => {
  it("adopts the account's results and uploads this browser's on load", async () => {
    localStorage.setItem("tournamentResults", JSON.stringify([result("local-1", { teamId: "Local AB" })]));
    serve([result("acct-1", { teamId: "Account CD", finish: "champion" }), { id: "junk" }]);
    const c = await render();

    expect(text(c.querySelector('[data-testid="tournament-results-account"]')!)).toContain("saved to your account");
    expect(listTournamentResults().map((r) => r.id)).toEqual(["local-1", "acct-1"]);
    expect(calls("PUT")).toEqual(["/api/tournament-results/local-1"]);

    const rows = Array.from(c.querySelectorAll('table[aria-label="Standings"] tbody tr')).map(text);
    expect(rows[0]).toContain("Account CD");
    expect(rows[1]).toContain("Local AB");
    expect(text(c.querySelector("#results-heading")!)).toBe("Results (2)");
  });

  it("stays in this browser when signed out", async () => {
    localStorage.setItem("tournamentResults", JSON.stringify([result("local-1")]));
    serve({ error: "Sign in" }, 401);
    const c = await render();

    expect(text(c)).toContain("Saved in this browser only");
    expect(calls("PUT")).toEqual([]);
    expect(c.querySelectorAll('ul[aria-label="Tournament results"] li')).toHaveLength(1);
  });

  it("says so when the account can't be reached", async () => {
    serve({ error: "down" }, 500);
    const c = await render();
    expect(text(c)).toContain("Couldn't reach your account");
    expect(text(c)).toContain("Log a result to rank your teams.");
  });

  it("logs a result and saves it to the account", async () => {
    serve([]);
    const c = await render();

    await type(input(c, "Team") as HTMLInputElement, "Westminster MS");
    await type(input(c, "School") as HTMLInputElement, "Westminster");
    await type(input(c, "Tournament") as HTMLInputElement, "Greenhill");
    await type(input(c, "Date") as HTMLInputElement, "2026-09-20");
    await type(input(c, "Division") as HTMLInputElement, "PF");
    await choose(input(c, "Finish") as HTMLSelectElement, "finalist");
    await type(input(c, "Entries") as HTMLInputElement, "125");
    await type(input(c, "Schools attending") as HTMLInputElement, "16");
    await type(input(c, "Prelim wins") as HTMLInputElement, "6");
    await submit(c.querySelector('form[aria-label="Log a result"]') as HTMLFormElement);

    const saved = listTournamentResults();
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      teamId: "Westminster MS",
      school: "Westminster",
      finish: "finalist",
      prelimWins: 6,
      prelimLosses: 0,
      entries: 125,
      schoolCount: 16,
    });
    // 125 × 2.0 × 1.0 × 1.8 = 450
    expect(text(c.querySelector('table[aria-label="Standings"]')!)).toContain("450");
    expect(text(c.querySelector('table[aria-label="School points"]')!)).toContain("Westminster");
    expect(text(c.querySelector('table[aria-label="Tournament rankings"]')!)).toContain("Greenhill");
    expect(text(c.querySelector('table[aria-label="Tournament rankings"]')!)).toContain("450");
    expect(calls("PUT")).toEqual([`/api/tournament-results/${encodeURIComponent(saved[0].id)}`]);
    expect(text(c.querySelector('[role="status"]')!)).toContain("saved to your account");
    expect(text(c.querySelector('ul[aria-label="Tournament results"]')!)).toContain("Finalist");
  });

  it("refuses an incomplete result", async () => {
    serve([]);
    const c = await render();
    await submit(c.querySelector('form[aria-label="Log a result"]') as HTMLFormElement);
    expect(text(c.querySelector('[role="alert"]')!)).toContain("Fill in team, school");
    expect(listTournamentResults()).toEqual([]);
    expect(calls("PUT")).toEqual([]);
  });

  it("imports a CSV, reports skipped rows and uploads what it imported", async () => {
    serve([]);
    const c = await render();
    const csv = [
      "teamId,tournamentName,date,division,finish,bidLevel,prelimWins,prelimLosses",
      "Lex AB,Glenbrooks,2026-11-21,Varsity,champion,2,7,0",
      "Lex CD,Glenbrooks,2026-11-21,Varsity,winner,2,4,3",
    ].join("\n");
    await type(c.querySelector('textarea[aria-label="Results CSV"]') as HTMLTextAreaElement, csv);
    const importButton = Array.from(c.querySelectorAll("button")).find((b) => text(b) === "Import")!;
    await click(importButton);
    await flush();

    expect(text(c.querySelector('[role="status"]')!)).toMatch(/Imported 1 result\. Skipped 1/);
    expect(listTournamentResults()).toHaveLength(1);
    expect(calls("PUT")).toHaveLength(1);
  });

  it("removes a result here and from the account", async () => {
    localStorage.setItem("tournamentResults", JSON.stringify([result("r-1")]));
    serve([result("r-1")]);
    const c = await render();
    await click(c.querySelector('button[aria-label="Remove Lexington AB at Glenbrooks"]')!);
    await flush();

    expect(listTournamentResults()).toEqual([]);
    expect(calls("DELETE")).toEqual(["/api/tournament-results/r-1"]);
    expect(text(c)).toContain("No results yet.");
  });

  it("only removes locally when signed out", async () => {
    localStorage.setItem("tournamentResults", JSON.stringify([result("r-1")]));
    serve({}, 401);
    const c = await render();
    await click(c.querySelector('button[aria-label="Remove Lexington AB at Glenbrooks"]')!);
    expect(listTournamentResults()).toEqual([]);
    expect(calls("DELETE")).toEqual([]);
  });

  it("highlights and scrolls to the linked result", async () => {
    localStorage.setItem("tournamentResults", JSON.stringify([result("r-1"), result("r-2", { teamId: "Other" })]));
    serve({}, 401);
    const c = await render("r-2");
    const highlighted = c.querySelectorAll("[data-highlighted]");
    expect(highlighted).toHaveLength(1);
    expect(text(highlighted[0])).toContain("Other");
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
  });
});

describe("buildTournamentResultOpenHref", () => {
  it("links the page with the result id encoded", () => {
    expect(buildTournamentResultOpenHref("a b/c")).toBe("/coaching/standings?result=a%20b%2Fc");
  });
});
