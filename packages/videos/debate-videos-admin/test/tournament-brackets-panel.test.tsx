/** @vitest-environment jsdom */
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";
import {
  TournamentBracketsPanel,
  formatTournamentBracketsProgress,
} from "../src/components/TournamentBracketsPanel";
import { bodyText, button, cleanup, clickAsync, flush, installDomShims, mockFetch, mount } from "./helpers/dom";

beforeAll(() => {
  installDomShims();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const ENDPOINT = "/api/admin/videos/tournament-brackets";

describe("formatTournamentBracketsProgress", () => {
  it("summarizes a finished run", () => {
    expect(
      formatTournamentBracketsProgress({
        checked: 20,
        statuses: { matched: 18, not_found: 2 },
        remaining: 0,
        finished: true,
        stopped: false,
      }),
    ).toBe("Done: 20 checked — 18 matched, 2 not found.");
  });
});

describe("TournamentBracketsPanel", () => {
  it("runs batches until nothing remains", async () => {
    const batches = [
      { checked: 10, statuses: { matched: 8, not_found: 2 }, remaining: 10, total: 20 },
      { checked: 10, statuses: { matched: 10 }, remaining: 0, total: 20 },
    ];
    const { calls } = mockFetch([{ method: "POST", match: ENDPOINT, respond: () => batches.shift() }]);
    mount(<TournamentBracketsPanel />);
    await clickAsync(button("Match tournament brackets"));
    expect(calls).toHaveLength(2);
    expect(bodyText()).toContain("Done: 20 checked — 18 matched, 2 not found.");
  });

  it("lists matched rounds", async () => {
    mockFetch([
      {
        method: "GET",
        match: `${ENDPOINT}?status=matched`,
        respond: {
          total: 1,
          rows: [{ videoId: "abc", title: "Shirley final", tournament: "Shirley", roundLevel: "Finals", seasonYear: 2027, status: "matched", source: "college", tournamentId: 2014 }],
        },
      },
    ]);
    mount(<TournamentBracketsPanel />);
    await clickAsync(button("Matched"));
    await flush();
    expect(bodyText()).toContain("Shirley");
    expect(bodyText()).toContain("college #2014");
  });

  it("rechecks every round, including ones already checked", async () => {
    const { calls } = mockFetch([
      { method: "POST", match: ENDPOINT, respond: () => ({ checked: 0, statuses: {}, remaining: 0, total: 20 }) },
    ]);
    mount(<TournamentBracketsPanel />);
    await clickAsync(button("Recheck all"));
    expect(calls).toHaveLength(1);
    expect((calls[0]!.body as { since: number }).since).toBeGreaterThan(0);
  });
});
