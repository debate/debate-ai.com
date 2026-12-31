// @vitest-environment jsdom
/**
 * @fileoverview The qualification cutoff on Tournament results: who it marks
 * as qualified, and that it stays in step with the account. Runs the real page
 * and stores against a fake account.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { act } from "react";
import { TournamentResultsPanel } from "../../src/leaderboard/standings/TournamentResultsPanel";
import {
  getPersistedQualificationCutoff,
  getQualificationStatuses,
  parseQualificationCutoffInput,
  type QualificationCutoffSettings,
} from "../../src/state/qualificationCutoff";
import type { RankedTeamStanding } from "../../src/sync/ndca-standings";
import type { TournamentResultRecord } from "../../src/state/tournamentResults";
import { click, flush, mount, type, type Mounted } from "../helpers/mount";

const PENDING = "qualificationCutoff:pendingAccountChange";
const cut = (minPoints: number | null, maxQualifiers: number | null): QualificationCutoffSettings => ({ minPoints, maxQualifiers });

const standing = (teamId: string, totalPoints: number, tournamentsCounted = 1) =>
  ({ teamId, totalPoints, tournamentsCounted }) as RankedTeamStanding;

describe("getQualificationStatuses", () => {
  const board = [standing("A", 400), standing("B", 300), standing("C", 300), standing("D", 100), standing("E", 0, 0)];
  const statuses = (cutoff: QualificationCutoffSettings) => [...getQualificationStatuses(board, cutoff).values()];

  it("applies the points minimum, the number of teams, or both", () => {
    expect(statuses(cut(300, null))).toEqual(["qualified", "qualified", "qualified", "out", "unscored"]);
    expect(statuses(cut(null, 1))).toEqual(["qualified", "out", "out", "out", "unscored"]);
    expect(statuses(cut(350, 3))).toEqual(["qualified", "out", "out", "out", "unscored"]);
  });

  it("says when a team is level on points with the last one in", () => {
    expect(statuses(cut(null, 2))).toEqual(["qualified", "qualified", "tied", "out", "unscored"]);
  });

  it("never gives a place to a team with nothing scored", () => {
    expect(statuses(cut(null, 10)).at(-1)).toBe("unscored");
    expect(statuses(cut(0, null)).at(-1)).toBe("unscored");
  });

  it("copes with nobody qualifying and with no teams", () => {
    expect(statuses(cut(999, null))).toEqual(["out", "out", "out", "out", "unscored"]);
    expect(getQualificationStatuses([], cut(1, 1)).size).toBe(0);
  });
});

describe("parseQualificationCutoffInput", () => {
  it("reads either field alone, or both", () => {
    expect(parseQualificationCutoffInput("12.5", " ")).toEqual({ cutoff: cut(12.5, null) });
    expect(parseQualificationCutoffInput("", "4")).toEqual({ cutoff: cut(null, 4) });
    expect(parseQualificationCutoffInput("0", "4")).toEqual({ cutoff: cut(0, 4) });
  });

  it.each([
    ["", ""],
    ["-1", ""],
    ["abc", ""],
    ["Infinity", ""],
    ["", "0"],
    ["", "2.5"],
  ])("refuses %j and %j", (min, max) => {
    expect(parseQualificationCutoffInput(min, max)).toHaveProperty("error");
  });
});

/** The account server: who is signed in, each account's cutoff, and what is broken. */
const server = {
  user: "alex" as string | null,
  cutoffs: {} as Record<string, QualificationCutoffSettings | null>,
  failing: new Set<string>(),
  /** Held requests by method; each answers once its gate opens. */
  gates: {} as Record<string, Promise<void> | undefined>,
  /** Every cutoff sent, in order. */
  puts: [] as (QualificationCutoffSettings | null)[],
};

/** Holds settings requests by `method` until the returned function is called. */
function hold(method: string): () => void {
  let open!: () => void;
  server.gates[method] = new Promise<void>((resolve) => (open = resolve));
  return () => {
    server.gates[method] = undefined;
    open();
  };
}

async function fakeFetch(url: string, init?: RequestInit): Promise<Response> {
  const user = server.user;
  const method = init?.method ?? "GET";
  const reply = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: user ? { "X-Account-Id": user } : {} });
  if (!user) return reply({ error: "Sign in" }, 401);
  if (url !== "/api/settings") return reply([]);
  // As the account was when asked.
  const cutoff = server.cutoffs[user] ?? null;
  if (method === "PUT") server.puts.push(JSON.parse(String(init!.body)).qualificationCutoff);
  await server.gates[method];
  if (server.failing.has(method)) return reply({ error: "down" }, 503);
  if (method === "GET") return reply({ qualificationCutoff: cutoff });
  server.cutoffs[user] = JSON.parse(String(init!.body)).qualificationCutoff;
  return reply({ success: true });
}

const result = (teamId: string, finish: TournamentResultRecord["finish"], schoolCount = 16): TournamentResultRecord => ({
  id: teamId,
  teamId,
  tournamentName: "Glenbrooks",
  date: "2026-11-21",
  division: "PF",
  bidLevel: 0,
  finish,
  prelimWins: 6,
  prelimLosses: 0,
  school: "Lexington",
  level: "high-school",
  entries: 125,
  schoolCount,
});

let mounted: Mounted | null = null;
const settle = async () => {
  for (let i = 0; i < 5; i++) await flush(() => new Promise((resolve) => setTimeout(resolve, 0)));
};
const open = async () => {
  mounted = await mount(<TournamentResultsPanel />);
  await settle();
};
const close = async () => {
  await mounted?.unmount();
  mounted = null;
};
/** Leaves the page and comes back, as a reload would. */
const reopen = async () => {
  await close();
  await open();
};

const page = () => mounted!.container;
const form = () => page().querySelector('form[aria-label="Qualification cutoff"]') as HTMLFormElement;
const fields = () => Array.from(form().querySelectorAll("input"));
const shown = () => fields().map((field) => field.value);
const button = (label: string) => Array.from(page().querySelectorAll("button")).find((b) => b.textContent === label);
const summary = () => page().querySelector('[data-testid="qualification-summary"]')?.textContent;
const unsent = () => page().textContent!.includes("hasn't reached your account");

async function submit(min: string, max: string) {
  await type(fields()[0], min);
  await type(fields()[1], max);
  await act(async () => {
    form().dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
  await settle();
}

beforeEach(() => {
  localStorage.clear();
  Object.assign(server, { user: "alex", cutoffs: {}, failing: new Set(), gates: {}, puts: [] });
  vi.stubGlobal("fetch", vi.fn(fakeFetch));
});
afterEach(async () => {
  await close();
  vi.unstubAllGlobals();
});

describe("the cutoff on the standings page", () => {
  beforeEach(() => {
    // 575, 450 and 350 points, and one that can't be scored.
    localStorage.setItem(
      "tournamentResults",
      JSON.stringify([result("AA", "champion"), result("BB", "finalist"), result("CC", "quarterfinalist"), result("DD", "champion", 5)]),
    );
  });
  const column = () =>
    Array.from(page().querySelectorAll('table[aria-label="Standings"] tbody tr')).map((row) => row.lastElementChild!.textContent);

  it("marks who qualifies once a cutoff is saved, and stops when it is removed", async () => {
    await open();
    expect(page().textContent).not.toContain("Qualifies");
    expect(button("Remove cutoff")).toBeUndefined();

    await submit("400", "");
    expect(column()).toEqual(["Qualified", "Qualified", "Not yet", "Unscored"]);
    expect(summary()).toBe("2 of 4 teams qualify.");
    expect(server.cutoffs.alex).toEqual(cut(400, null));

    await click(button("Remove cutoff")!);
    await settle();
    expect(page().textContent).not.toContain("Qualifies");
    expect(shown()).toEqual(["", ""]);
    expect(server.cutoffs.alex).toBeNull();
    expect(getPersistedQualificationCutoff()).toBeNull();
  });

  it("refuses a cutoff it can't use, and sends nothing", async () => {
    await open();
    await submit("", "0");
    expect(form().parentElement!.querySelector('[role="alert"]')!.textContent).toContain("whole number");
    expect(server.puts).toEqual([]);
    expect(getPersistedQualificationCutoff()).toBeNull();
  });
});

describe("the cutoff and the account", () => {
  it("shows a cutoff saved on another device, and one removed there", async () => {
    server.cutoffs.alex = cut(100, 8);
    await open();
    expect(shown()).toEqual(["100", "8"]);
    expect(getPersistedQualificationCutoff()).toEqual(cut(100, 8));

    server.cutoffs.alex = null;
    await reopen();
    expect(shown()).toEqual(["", ""]);
    expect(server.puts).toEqual([]);
  });

  it("keeps what is being typed when the account answers late", async () => {
    server.cutoffs.alex = cut(100, 8);
    const release = hold("GET");
    await open();
    await type(fields()[0], "250");
    release();
    await settle();
    expect(shown()).toEqual(["250", ""]);
  });

  it("keeps a cutoff saved while the account was loading", async () => {
    server.cutoffs.alex = cut(100, 8);
    const release = hold("GET");
    await open();
    await submit("250", "");
    release();
    await settle();
    expect(shown()).toEqual(["250", ""]);
    expect(server.cutoffs.alex).toEqual(cut(250, null));
    expect(localStorage.getItem(PENDING)).toBeNull();
  });

  it("says when a save failed, and sends it with Try again", async () => {
    await open();
    server.failing.add("PUT");
    await submit("250", "");
    expect(unsent()).toBe(true);

    server.failing.clear();
    await click(button("Try again")!);
    await settle();
    expect(unsent()).toBe(false);
    expect(server.cutoffs.alex).toEqual(cut(250, null));
  });

  it("sends a failed save when the browser is back online", async () => {
    await open();
    server.failing.add("PUT");
    await submit("250", "");
    server.failing.clear();
    await flush(() => void window.dispatchEvent(new Event("online")));
    await settle();
    expect(server.cutoffs.alex).toEqual(cut(250, null));
    expect(unsent()).toBe(false);
  });

  it("keeps a failed save or removal on the next visit, and sends it", async () => {
    server.cutoffs.alex = cut(100, 8);
    await open();
    server.failing.add("PUT");
    await submit("250", "");
    server.failing.clear();
    await reopen();
    expect(shown()).toEqual(["250", ""]);
    expect(server.cutoffs.alex).toEqual(cut(250, null));

    server.failing.add("PUT");
    await click(button("Remove cutoff")!);
    await settle();
    server.failing.clear();
    await reopen();
    expect(shown()).toEqual(["", ""]);
    expect(server.cutoffs.alex).toBeNull();
  });

  it("gives way when another device has saved since the failed save", async () => {
    server.cutoffs.alex = cut(100, 8);
    await open();
    server.failing.add("PUT");
    await submit("250", "");
    await submit("300", "");
    server.failing.clear();
    server.puts = [];
    server.cutoffs.alex = cut(50, 2);
    await reopen();
    expect(shown()).toEqual(["50", "2"]);
    expect(server.puts).toEqual([]);
    expect(localStorage.getItem(PENDING)).toBeNull();
  });

  it("ends on the latest of two quick saves", async () => {
    await open();
    const release = hold("PUT");
    await submit("250", "");
    await submit("300", "");
    release();
    await settle();
    expect(server.puts).toEqual([cut(250, null), cut(300, null)]);
    expect(server.cutoffs.alex).toEqual(cut(300, null));
  });

  it("doesn't send one person's unsent cutoff to the next", async () => {
    await open();
    server.failing.add("PUT");
    await submit("250", "");
    server.failing.clear();

    server.user = "blair";
    await reopen();
    expect(shown()).toEqual(["", ""]);
    expect(server.cutoffs.blair).toBeUndefined();

    server.user = "alex";
    await reopen();
    expect(server.cutoffs.alex).toEqual(cut(250, null));
  });

  it("still saves while the page is open when storage is blocked", async () => {
    await open();
    const blocked = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    await submit("250", "");
    blocked.mockRestore();
    expect(server.cutoffs.alex).toEqual(cut(250, null));
    expect(shown()).toEqual(["250", ""]);
  });
});

describe("a cutoff saved while signed out", () => {
  beforeEach(async () => {
    server.user = null;
    await open();
    await submit("250", "");
    server.user = "alex";
  });

  it("stays in the browser and goes to the account on sign-in", async () => {
    expect(server.puts).toEqual([]);
    expect(unsent()).toBe(false);
    expect(page().textContent).toContain("Saved in this browser until you sign in.");
    await reopen();
    expect(server.cutoffs.alex).toEqual(cut(250, null));
  });

  it("gives way to a cutoff the account already has", async () => {
    server.cutoffs.alex = cut(100, 8);
    await reopen();
    expect(shown()).toEqual(["100", "8"]);
    expect(server.puts).toEqual([]);
  });

  it("isn't sent once it was removed again", async () => {
    await click(button("Remove cutoff")!);
    await reopen();
    expect(shown()).toEqual(["", ""]);
    expect(server.puts).toEqual([]);
  });
});
