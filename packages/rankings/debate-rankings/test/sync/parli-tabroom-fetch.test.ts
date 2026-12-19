/**
 * @fileoverview fetchParliRoundsSeason against a fake Tabroom: the calendar
 * and postings are read, unreadable or empty tournaments are skipped with a
 * reason, flaky requests are retried, and a login adds ballots.
 */
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  NPDL_CIRCUIT_ID,
  fetchParliRoundsSeason,
  postingsIndexUrl,
  roundPostingUrl,
} from "../../src/sync/parli-tabroom-rounds";

const CALENDAR = `<h4>2026-2027 Calendar</h4><table><tbody>
<tr><td><a href="/index/tourn/index.mhtml?tourn_id=39001">Cal Parli Invitational</a></td><td>Berkeley, CA</td><td>Sat Nov 14–15, 2026</td><td>PD</td></tr>
<tr><td><a href="/index/tourn/index.mhtml?tourn_id=39002">Halloween Open</a></td><td>Boston, MA</td><td>Fri Oct 30–Nov 1, 2026</td><td>PD</td></tr>
<tr><td><a href="/index/tourn/index.mhtml?tourn_id=39003">Cancelled Classic</a></td><td>Reno, NV</td><td>Sat Nov 7, 2026</td><td>PD</td></tr>
<tr><td><a href="/index/tourn/index.mhtml?tourn_id=39004">Future Fest</a></td><td>Austin, TX</td><td>Sat Dec 12, 2026</td><td>PD</td></tr>
<tr><td><a href="/index/tourn/index.mhtml?tourn_id=39005">Broken Invitational</a></td><td>Miami, FL</td><td>Sat Nov 8, 2026</td><td>PD</td></tr>
<tr><td><a href="/index/tourn/index.mhtml?tourn_id=39006">Novice Only</a></td><td>Tulsa, OK</td><td>Sat Nov 9, 2026</td><td>PD</td></tr>
</tbody></table>`;

const postings = (tourn: string, eventName: string, roundIds: [string, string][]) => `<select id="eventSelector"><option value="5001">${eventName}</option></select>
<div id="5001">${roundIds
  .map(([id, label]) => `<a href="/index/tourn/postings/round.mhtml?tourn_id=${tourn}&round_id=${id}">OP\n ${label}\n</a>`)
  .join("")}</div>`;

const ROUND = `<table><tbody>
<tr><td>Room 4</td><td><a href="/x?entry_id=1">Nueva AW</a></td><td><a href="/x?entry_id=2">Carlmont SC</a></td><td><a href="/x?judge_id=9">Berg, Zach</a></td></tr>
</tbody></table>`;

const reply = (body: string, init: { status?: number; url?: string } = {}) => {
  const res = new Response(body, { status: init.status ?? 200 });
  if (init.url) Object.defineProperty(res, "url", { value: init.url });
  return res;
};

const NOW = new Date("2026-11-20T12:00:00Z");

function fakeTabroom(overrides: Record<string, () => Response | Promise<Response>> = {}) {
  const calls: { url: string; headers: Record<string, string> }[] = [];
  const impl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, headers: (init?.headers ?? {}) as Record<string, string> });
    for (const [needle, make] of Object.entries(overrides)) if (url.includes(needle)) return make();
    if (url.includes("calendar.mhtml")) return reply(CALENDAR);
    if (url === postingsIndexUrl("39001")) return reply(postings("39001", "Open Parli", [["7001", "Round 1"], ["7002", "Semis"]]));
    if (url === postingsIndexUrl("39002")) return reply(postings("39002", "Open Parli", [["7101", "Round 1"]]));
    if (url === postingsIndexUrl("39005")) return reply("down", { status: 404 });
    if (url === postingsIndexUrl("39006")) return reply(postings("39006", "Novice Parli", [["7201", "Round 1"]]));
    if (url.includes("round.mhtml")) return reply(ROUND);
    return reply("not found", { status: 404 });
  });
  return { impl: impl as unknown as typeof fetch, calls, mock: impl };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("fetchParliRoundsSeason", () => {
  it("syncs started tournaments oldest first and records skips with their reasons", async () => {
    const { impl } = fakeTabroom();
    const log = vi.fn();
    const season = await fetchParliRoundsSeason({ fetchImpl: impl, delayMs: 0, now: NOW, log });
    expect(season).toMatchObject({ season: "2026-27", circuitId: NPDL_CIRCUIT_ID, results: "public", fetchedAt: NOW.toISOString() });
    expect(season.tournaments.map((t) => t.id)).toEqual(["39002", "39001"]);
    const cal = season.tournaments[1];
    expect(cal).toMatchObject({ name: "Cal Parli Invitational", start: "2026-11-14", end: "2026-11-15", location: "Berkeley, CA" });
    expect(cal.events[0].rounds.map((r) => [r.label, r.elim])).toEqual([
      ["Round 1", false],
      ["Semis", true],
    ]);
    expect(cal.events[0].rounds[0].pairings[0]).toMatchObject({ gov: "Nueva AW", opp: "Carlmont SC" });
    const skipped = Object.fromEntries(season.skipped.map((s) => [s.id, s.reason]));
    expect(skipped["39003"]).toBe("cancelled");
    expect(skipped["39004"]).toBe("not started");
    expect(skipped["39005"]).toMatch(/^unreadable: HTTP 404/);
    expect(skipped["39006"]).toBe("no varsity parli pairings posted");
    expect(log).toHaveBeenCalledWith(expect.stringContaining("+ Cal Parli Invitational"));
  });

  it("limits the sync to the named tournaments", async () => {
    const { impl } = fakeTabroom();
    const season = await fetchParliRoundsSeason({ fetchImpl: impl, delayMs: 0, now: NOW, only: ["39001"] });
    expect(season.tournaments.map((t) => t.id)).toEqual(["39001"]);
    expect(season.skipped).toEqual([]);
  });

  it("reports a tournament with no postings at all", async () => {
    const { impl } = fakeTabroom({ [postingsIndexUrl("39001")]: () => reply("<p>nothing</p>") });
    const season = await fetchParliRoundsSeason({ fetchImpl: impl, delayMs: 0, now: NOW, only: ["39001"] });
    expect(season.tournaments).toEqual([]);
    expect(season.skipped).toEqual([{ id: "39001", name: "Cal Parli Invitational", reason: "no pairings posted" }]);
  });

  it("keeps a tournament's other rounds when one round page fails", async () => {
    const { impl } = fakeTabroom({ "round_id=7002": () => reply("gone", { status: 403 }) });
    const log = vi.fn();
    const season = await fetchParliRoundsSeason({ fetchImpl: impl, delayMs: 0, now: NOW, only: ["39001"], log });
    expect(season.tournaments[0].events[0].rounds.map((r) => r.label)).toEqual(["Round 1"]);
    expect(log).toHaveBeenCalledWith(expect.stringContaining("! Cal Parli Invitational / Open Parli / Semis: HTTP 403"));
  });

  it("fails when the calendar names no season", async () => {
    const { impl } = fakeTabroom({ "calendar.mhtml": () => reply("<p>no heading</p>") });
    await expect(fetchParliRoundsSeason({ fetchImpl: impl, delayMs: 0, now: NOW })).rejects.toThrow(
      "could not read the season from the circuit calendar",
    );
  });

  it("treats a redirect to the login page as final, without retrying", async () => {
    const { impl, mock } = fakeTabroom({
      [postingsIndexUrl("39001")]: () => reply("Login to Tabroom", { url: "https://www.tabroom.com/user/login/login.mhtml" }),
    });
    const season = await fetchParliRoundsSeason({ fetchImpl: impl, delayMs: 0, now: NOW, only: ["39001"] });
    expect(season.skipped[0].reason).toContain("login required");
    expect(mock.mock.calls.filter(([u]) => String(u) === postingsIndexUrl("39001"))).toHaveLength(1);
  });

  it("retries a transient server error with backoff and then succeeds", async () => {
    vi.useFakeTimers();
    let attempts = 0;
    const { impl } = fakeTabroom({
      [postingsIndexUrl("39001")]: () => {
        attempts++;
        return attempts < 3 ? reply("busy", { status: 503 }) : reply(postings("39001", "Open Parli", [["7001", "Round 1"]]));
      },
    });
    const pending = fetchParliRoundsSeason({ fetchImpl: impl, delayMs: 0, now: NOW, only: ["39001"] });
    await vi.advanceTimersByTimeAsync(5000);
    const season = await pending;
    expect(attempts).toBe(3);
    expect(season.tournaments).toHaveLength(1);
  });

  it("gives up after three failed attempts", async () => {
    vi.useFakeTimers();
    const { impl, mock } = fakeTabroom({ [postingsIndexUrl("39001")]: () => reply("busy", { status: 503 }) });
    const pending = fetchParliRoundsSeason({ fetchImpl: impl, delayMs: 0, now: NOW, only: ["39001"] });
    await vi.advanceTimersByTimeAsync(10_000);
    const season = await pending;
    expect(season.skipped[0].reason).toBe(`unreadable: HTTP 503 for ${postingsIndexUrl("39001")}`);
    expect(mock.mock.calls.filter(([u]) => String(u) === postingsIndexUrl("39001"))).toHaveLength(3);
  });

  it("wraps non-Error failures from fetch", async () => {
    const impl = (async (input: string | URL | Request) => {
      if (String(input).includes("calendar")) return reply(CALENDAR);
      throw "socket closed";
    }) as unknown as typeof fetch;
    vi.useFakeTimers();
    const pending = fetchParliRoundsSeason({ fetchImpl: impl, delayMs: 0, now: NOW, only: ["39001"] });
    await vi.advanceTimersByTimeAsync(10_000);
    expect((await pending).skipped[0].reason).toBe("unreadable: socket closed");
  });

  describe("with a Tabroom login", () => {
    const apiRounds = JSON.stringify([
      { id: 7001, name: 1, Event: { id: 5001, abbr: "OP" } },
      { id: 7002, name: 2, Event: { id: 5001, abbr: null } },
    ]);
    const results = JSON.stringify({
      Sections: {
        "1": {
          Entries: {
            a: { code: "Nueva AW", side: 1, Ballots: { j1: { winloss: "W" } } },
            b: { code: "Carlmont SC", side: 2, Ballots: { j1: { winloss: "L" } } },
          },
        },
      },
    });

    it("sends the cookie to the API and fills in winners from ballots", async () => {
      const { impl, calls } = fakeTabroom({
        "/rest/tourns/39001/rounds": () => reply(apiRounds),
        "/pages/invite/39001/OP/1/results": () => reply(results),
      });
      const season = await fetchParliRoundsSeason({ fetchImpl: impl, delayMs: 0, now: NOW, only: ["39001"], cookie: "TabroomToken=abc" });
      expect(season.results).toBe("ballots");
      expect(season.tournaments[0].events[0].rounds[0].pairings[0]).toMatchObject({
        winner: "gov",
        votes: "1-0",
        resultSource: "ballots",
      });
      expect(calls.find((c) => c.url.includes("/rest/tourns/"))?.headers).toMatchObject({ Cookie: "TabroomToken=abc", Accept: "application/json" });
    });

    it("logs and carries on when a round's ballots or the whole API fail", async () => {
      const log = vi.fn();
      const roundFail = fakeTabroom({
        "/rest/tourns/39001/rounds": () => reply(apiRounds),
        "/pages/invite/": () => reply("not json"),
      });
      const a = await fetchParliRoundsSeason({ fetchImpl: roundFail.impl, delayMs: 0, now: NOW, only: ["39001"], cookie: "c", log });
      expect(a.tournaments).toHaveLength(1);
      expect(log).toHaveBeenCalledWith(expect.stringContaining("! ballots for Open Parli / Round 1"));

      const apiFail = fakeTabroom({ "/rest/tourns/39001/rounds": () => reply("no", { status: 404 }) });
      const b = await fetchParliRoundsSeason({ fetchImpl: apiFail.impl, delayMs: 0, now: NOW, only: ["39001"], cookie: "c", log });
      expect(b.tournaments).toHaveLength(1);
      expect(log).toHaveBeenCalledWith(expect.stringContaining("! ballots for tournament 39001"));
    });
  });
});

describe("posting URLs", () => {
  it("point at Tabroom's public postings", () => {
    expect(postingsIndexUrl("1")).toBe("https://www.tabroom.com/index/tourn/postings/index.mhtml?tourn_id=1");
    expect(roundPostingUrl("1", "2")).toBe("https://www.tabroom.com/index/tourn/postings/round.mhtml?tourn_id=1&round_id=2");
  });
});
