import { describe, expect, it, vi } from "vite-plus/test";
import { createTournamentsClient, TournamentsApiError } from "../src/ui/client";

type Handler = (url: URL, init: RequestInit | undefined) => unknown | Response | Promise<unknown | Response>;

function api(handlers: Record<string, Handler>) {
  const calls: string[] = [];
  const impl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), "http://x.test");
    calls.push(url.pathname + url.search);
    const handler = Object.entries(handlers).find(([prefix]) => url.pathname.startsWith(prefix))?.[1];
    if (!handler) return new Response(JSON.stringify({ detail: "no route" }), { status: 404 });
    const out = await handler(url, init);
    return out instanceof Response ? out : new Response(JSON.stringify(out), { status: 200 });
  });
  return { impl: impl as unknown as typeof fetch, calls };
}

const fail = (status: number, body: unknown = { detail: `status ${status}` }) => new Response(JSON.stringify(body), { status });

const tourn = (id: number, name: string, start: string | null, extra: Record<string, unknown> = {}) => ({ id, name, start, ...extra });

describe("request errors", () => {
  it("uses the body's detail, then its message, then the status", async () => {
    const { impl } = api({
      "/a/rest/tourns/1/rounds": () => fail(500, { detail: "boom" }),
      "/a/rest/tourns/2/rounds": () => fail(500, { message: "msg" }),
      "/a/rest/tourns/3/rounds": () => new Response("<html>", { status: 502 }),
    });
    const client = createTournamentsClient("/a/", impl);
    await expect(client.rounds(1)).rejects.toMatchObject({ status: 500, message: "boom" });
    await expect(client.rounds(2)).rejects.toMatchObject({ message: "msg" });
    await expect(client.rounds(3)).rejects.toMatchObject({ status: 502, message: "Request failed (502)" });
    await expect(client.rounds(3)).rejects.toBeInstanceOf(TournamentsApiError);
  });
});

describe("invite and source routing", () => {
  const live = { liveApiBase: "/live" };

  it("reads the hosted invite first and remembers where it was found", async () => {
    const { impl, calls } = api({ "/a/rest/tourns/5/invite": () => tourn(5, "Spring Open", "2026-03-01 00:00:00") });
    const client = createTournamentsClient("/a", impl, live);
    await client.invite(5);
    await client.invite(5);
    expect(client.sourceOf(5)).toBe("hosted");
    expect(calls.every((c) => c.startsWith("/a/"))).toBe(true);
    expect(client.slugOf(5)).toMatchObject({ year: 2026 });
  });

  it("falls back to live Tabroom when this site does not have the tournament", async () => {
    const { impl, calls } = api({
      "/a/rest/tourns/6/invite": () => fail(404),
      "/live/rest/tourns/6/invite": () => tourn(6, "Away Classic", "2026-04-01 00:00:00"),
      "/live/rest/tourns/6/rounds": () => [],
    });
    const client = createTournamentsClient("/a", impl, live);
    await client.invite(6);
    expect(client.sourceOf(6)).toBe("tabroom");
    await client.rounds(6);
    expect(calls.at(-1)).toBe("/live/rest/tourns/6/rounds");
  });

  it("does not fall back on a network failure", async () => {
    const impl = vi.fn(async () => {
      throw new TypeError("offline");
    }) as unknown as typeof fetch;
    const client = createTournamentsClient("/a", impl, live);
    await expect(client.invite(7)).rejects.toBeInstanceOf(TypeError);
  });

  it("resolves the source through the invite before a first read of a live tournament", async () => {
    const { impl, calls } = api({
      "/a/rest/tourns/8/invite": () => tourn(8, "Home Open", "2026-05-01 00:00:00"),
      "/a/rest/tourns/8/events/LD/field": () => ({ entries: [] }),
    });
    const client = createTournamentsClient("/a", impl, live);
    await client.field(8, "LD");
    expect(calls).toEqual(["/a/rest/tourns/8/invite", "/a/rest/tourns/8/events/LD/field"]);
  });

  it("reports everything as hosted without a live proxy", () => {
    const client = createTournamentsClient("/a", api({}).impl);
    expect(client.sourceOf(99)).toBe("hosted");
  });

  it("keeps the first tournament seen under a name and gives later ones no slug", () => {
    const client = createTournamentsClient("/a", api({}).impl);
    client.remember(1, { name: "Same Open", start: "2026-01-01 00:00:00" });
    client.remember(2, { name: "Same Open", start: "2026-02-01 00:00:00" });
    client.remember(3, { name: null, start: null });
    expect(client.slugOf(1)).toBeDefined();
    expect(client.slugOf(2)).toBeUndefined();
    expect(client.slugOf(3)).toBeUndefined();
  });
});

describe("upcoming", () => {
  const row = (tournId: number, name: string) => ({ id: `${tournId}-u`, tournId, name, start: "2026-09-01 00:00:00", end: "2026-09-02 00:00:00" });

  it("merges hosted and live lists, tagging sources and dropping duplicates", async () => {
    const { impl } = api({
      "/a/host/demo": () => ({ tournId: 1, username: "demo" }),
      "/a/pages/invite/upcoming": () => [row(1, "Demo"), row(2, "Shared")],
      "/live/pages/invite/upcoming": () => [row(2, "Shared"), row(3, "Live Only")],
    });
    const client = createTournamentsClient("/a", impl, { liveApiBase: "/live" });
    const rows = await client.upcoming();
    expect(rows.map((r) => [r.tournId, r.source])).toEqual([
      [1, "hosted"],
      [2, "hosted"],
      [3, "tabroom"],
    ]);
    expect(client.sourceOf(3)).toBe("tabroom");
  });

  it("still lists live tournaments when the hosted list fails, and ignores a non-list answer", async () => {
    const { impl } = api({
      "/a/host/demo": () => fail(500),
      "/a/pages/invite/upcoming": () => fail(500),
      "/live/pages/invite/upcoming": () => [row(3, "Live Only")],
    });
    const rows = await createTournamentsClient("/a", impl, { liveApiBase: "/live" }).upcoming();
    expect(rows.map((r) => r.tournId)).toEqual([3]);

    const odd = api({ "/a/host/demo": () => ({}), "/a/pages/invite/upcoming": () => ({ not: "a list" }) });
    expect(await createTournamentsClient("/a", odd.impl).upcoming()).toEqual([]);
  });

  it("throws the hosted error when nothing else can answer", async () => {
    const { impl } = api({ "/a/host/demo": () => fail(500), "/a/pages/invite/upcoming": () => fail(503, { detail: "down" }) });
    await expect(createTournamentsClient("/a", impl).upcoming()).rejects.toMatchObject({ status: 503 });
    await expect(createTournamentsClient("/a", impl, { liveApiBase: "/live" }).upcoming()).rejects.toMatchObject({ status: 503 });
  });
});

describe("pastTournaments", () => {
  const now = new Date("2026-06-15T00:00:00Z");

  it("lists hosted and live results newest first, with fallbacks for missing fields", async () => {
    const { impl } = api({
      "/a/rest/tourns": () => [tourn(1, "Old", "2026-05-01 00:00:00", { end: "2026-05-02 00:00:00", city: "Austin", state: "TX", country: "US", webname: "old" }), tourn(2, "Dup", null)],
      "/live/rest/tourns": () => [tourn(2, "Dup", null), tourn(3, "New", "2026-06-01 00:00:00")],
    });
    const rows = await createTournamentsClient("/a", impl, { liveApiBase: "/live" }).pastTournaments({ now });
    expect(rows.map((r) => r.tournId)).toEqual([3, 1, 2]);
    expect(rows.find((r) => r.tournId === 1)).toMatchObject({ location: "Austin", state: "TX", country: "US", webname: "old", source: "hosted", id: "1-past" });
    expect(rows.find((r) => r.tournId === 3)).toMatchObject({ webname: null, location: null, state: null, country: null, end: "", source: "tabroom" });
    expect(rows.find((r) => r.tournId === 2)).toMatchObject({ start: "", source: "hosted" });
  });

  it("pages until a short page and stops on a body that is not a list", async () => {
    const page = Array.from({ length: 500 }, (_, i) => tourn(i + 1, `T${i}`, "2026-06-01 00:00:00"));
    const { impl, calls } = api({
      "/a/rest/tourns": (url) => (url.searchParams.get("offset") === "0" ? page : url.searchParams.get("offset") === "500" ? [tourn(900, "Last", "2026-06-02 00:00:00")] : {}),
    });
    const rows = await createTournamentsClient("/a", impl).pastTournaments({ now });
    expect(rows).toHaveLength(501);
    expect(calls).toHaveLength(2);

    const odd = api({ "/a/rest/tourns": () => ({}) });
    expect(await createTournamentsClient("/a", odd.impl).pastTournaments({ now })).toEqual([]);
  });

  it("skips a source that has no id for the requested circuit and sends the id to the others", async () => {
    const { impl, calls } = api({ "/a/rest/tourns": () => [tourn(1, "A", "2026-06-01 00:00:00")], "/live/rest/tourns": () => [tourn(9, "B", "2026-06-01 00:00:00")] });
    const circuit = { abbr: "TOC", name: "TOC", state: null, country: null, tournCount: 1, ids: { hosted: 42 } };
    const rows = await createTournamentsClient("/a", impl, { liveApiBase: "/live" }).pastTournaments({ now, circuit });
    expect(rows.map((r) => r.tournId)).toEqual([1]);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain("circuit=42");
  });

  it("keeps one source's rows when the other fails, and throws when all fail", async () => {
    const { impl } = api({ "/a/rest/tourns": () => fail(500), "/live/rest/tourns": () => [tourn(3, "Live", "2026-06-01 00:00:00")] });
    const rows = await createTournamentsClient("/a", impl, { liveApiBase: "/live" }).pastTournaments({ now });
    expect(rows.map((r) => r.tournId)).toEqual([3]);
    const bad = api({ "/a/rest/tourns": () => fail(500) });
    await expect(createTournamentsClient("/a", bad.impl).pastTournaments({ now })).rejects.toMatchObject({ status: 500 });
  });

  it("lists only recent results by completion date", async () => {
    const { impl } = api({
      "/a/rest/tourns": () => [
        tourn(1, "Done", "2026-06-10 00:00:00", { end: "2026-06-12 00:00:00" }),
        tourn(2, "Too old", "2026-05-01 00:00:00", { end: "2026-05-02 00:00:00" }),
        tourn(3, "Future", "2026-06-20 00:00:00", { end: "2026-06-21 00:00:00" }),
        tourn(4, "No dates", null),
        tourn(5, "Start only", "2026-06-14 00:00:00"),
      ],
    });
    const rows = await createTournamentsClient("/a", impl).recentResults({ now });
    expect(rows.map((r) => r.tournId)).toEqual([5, 1]);
  });
});

describe("activeCircuits", () => {
  it("merges circuits across sources by abbreviation, busiest first", async () => {
    const { impl } = api({
      "/a/rest/circuits/active": () => [
        { id: 1, abbr: "toc", name: "TOC", state: "KY", tournCount: 3 },
        { id: 2, abbr: "  ", name: "Blank" },
        { id: 3, abbr: "NCFL", name: "", tournCount: 3 },
        { id: 4, abbr: "ZZ", name: "Small" },
      ],
      "/live/rest/circuits/active": () => [{ id: 10, abbr: "TOC", name: "Tournament of Champions", country: "US", tournCount: 4 }],
    });
    const circuits = await createTournamentsClient("/a", impl, { liveApiBase: "/live" }).activeCircuits();
    expect(circuits.map((c) => [c.abbr, c.tournCount])).toEqual([
      ["toc", 7],
      ["NCFL", 3],
      ["ZZ", 0],
    ]);
    expect(circuits[0].ids).toEqual({ hosted: 1, tabroom: 10 });
    expect(circuits[1].name).toBe("NCFL");
    expect(circuits[0]).toMatchObject({ state: "KY", country: null });
  });

  it("pages through full pages, and ignores a failing or non-list source", async () => {
    const full = Array.from({ length: 100 }, (_, i) => ({ id: i, abbr: `C${i}`, name: `C${i}`, tournCount: 1 }));
    const { impl, calls } = api({
      "/a/rest/circuits/active": (url) => (url.searchParams.get("offset") === "0" ? full : [{ id: 500, abbr: "LAST", name: "Last" }]),
      "/live/rest/circuits/active": () => fail(500),
    });
    const circuits = await createTournamentsClient("/a", impl, { liveApiBase: "/live" }).activeCircuits();
    expect(circuits).toHaveLength(101);
    expect(calls.filter((c) => c.startsWith("/a/"))).toHaveLength(2);

    const odd = api({ "/a/rest/circuits/active": () => ({}) });
    expect(await createTournamentsClient("/a", odd.impl).activeCircuits()).toEqual([]);
  });
});

describe("resolve", () => {
  it("answers from tournaments already seen", async () => {
    const client = createTournamentsClient("/a", api({}).impl);
    client.remember(4, { name: "Seen Open", start: "2026-02-01 00:00:00" });
    expect(await client.resolve(2026, "seen-open")).toBe(4);
  });

  it("finds a name in the upcoming list before scanning the year", async () => {
    const { impl, calls } = api({
      "/a/host/demo": () => ({}),
      "/a/pages/invite/upcoming": () => [{ id: "7-u", tournId: 7, name: "Upcoming Open", start: "2026-09-01 00:00:00", end: "2026-09-02 00:00:00" }],
    });
    expect(await createTournamentsClient("/a", impl).resolve(2026, "upcoming-open")).toBe(7);
    expect(calls.some((c) => c.startsWith("/a/rest/tourns"))).toBe(false);
  });

  it("scans each source's year in pages, hosted first, and finds the name", async () => {
    const full = Array.from({ length: 500 }, (_, i) => tourn(i + 1, `Filler ${i}`, "2026-01-01 00:00:00"));
    const { impl } = api({
      "/a/host/demo": () => fail(500),
      "/a/pages/invite/upcoming": () => fail(500),
      "/a/rest/tourns": () => fail(404),
      "/live/pages/invite/upcoming": () => [],
      "/live/rest/tourns": (url) => (url.searchParams.get("offset") === "0" ? full : [tourn(777, "Deep Open", "2026-03-01 00:00:00")]),
    });
    const client = createTournamentsClient("/a", impl, { liveApiBase: "/live" });
    expect(await client.resolve(2026, "Deep-Open")).toBe(777);
    expect(client.sourceOf(777)).toBe("tabroom");
  });

  it("gives up with a 404 naming the slug and year when no source has it", async () => {
    const { impl } = api({
      "/a/host/demo": () => ({}),
      "/a/pages/invite/upcoming": () => [],
      "/a/rest/tourns": (url) => (url.searchParams.has("offset") ? ({} as unknown) : []),
    });
    await expect(createTournamentsClient("/a", impl).resolve(2026, "ghost")).rejects.toMatchObject({ status: 404, message: expect.stringContaining("ghost") });
  });

  it("stops scanning after the page limit", async () => {
    const full = Array.from({ length: 500 }, (_, i) => tourn(i + 1, `Filler ${i}`, "2026-01-01 00:00:00"));
    const { impl, calls } = api({ "/a/host/demo": () => ({}), "/a/pages/invite/upcoming": () => [], "/a/rest/tourns": () => full });
    await expect(createTournamentsClient("/a", impl).resolve(2026, "never")).rejects.toMatchObject({ status: 404 });
    expect(calls.filter((c) => c.startsWith("/a/rest/tourns"))).toHaveLength(12);
  });

  it("surfaces a network failure while scanning rather than a false 404", async () => {
    const impl = vi.fn(async (input: RequestInfo | URL) => {
      const path = new URL(String(input), "http://x.test").pathname;
      if (path.startsWith("/a/rest/tourns")) throw new TypeError("offline");
      return new Response(JSON.stringify(path.includes("upcoming") ? [] : {}), { status: 200 });
    }) as unknown as typeof fetch;
    await expect(createTournamentsClient("/a", impl).resolve(2026, "x")).rejects.toBeInstanceOf(TypeError);
  });

  it("rethrows an abort that happened during the upcoming lookup", async () => {
    const controller = new AbortController();
    const impl = vi.fn(async () => {
      controller.abort();
      throw new DOMException("aborted", "AbortError");
    }) as unknown as typeof fetch;
    await expect(createTournamentsClient("/a", impl).resolve(2026, "x", controller.signal)).rejects.toBeInstanceOf(DOMException);
  });
});

describe("hostedJudgeProfile", () => {
  it("combines the paradigm text and judging record from this site's API", async () => {
    const { impl } = api({
      "/a/rest/paradigms/9/record": () => [{ Tourn: { id: 1, name: "T" }, vote: "Aff" }],
      "/a/rest/paradigms/9": () => ({ id: 9, name: "Pat", paradigm: "<p>Fast</p><p>Clear</p>", lastReviewed: "May", certifications: [{ label: "Cert" }] }),
    });
    const profile = await createTournamentsClient("/a", impl).hostedJudgeProfile(9);
    expect(profile).toMatchObject({ personId: 9, name: "Pat", paradigmText: "Fast\n\nClear", lastReviewed: "May", source: "hosted", paradigmHtml: null });
    expect(profile!.record).toHaveLength(1);
    expect(profile!.certifications).toEqual([{ label: "Cert", description: null }]);
  });

  it("is null when neither answers, and tolerates a missing paradigm when the record is a list", async () => {
    const none = api({ "/a/rest/paradigms": () => fail(401) });
    expect(await createTournamentsClient("/a", none.impl).hostedJudgeProfile(9)).toBeNull();
    const onlyRecord = api({ "/a/rest/paradigms/9/record": () => [], "/a/rest/paradigms/9": () => fail(404) });
    expect(await createTournamentsClient("/a", onlyRecord.impl).hostedJudgeProfile(9)).toMatchObject({ name: "", paradigmText: null, lastReviewed: null, record: [], certifications: [] });
  });
});

describe("round fallback", () => {
  const path = "/a/pages/invite/1/LD/Final";

  it("falls back to the results path on a 404 and rethrows the original error when that fails too", async () => {
    const ok = api({ [`${path}/results`]: () => ({ id: 1 }), [path]: () => fail(404) });
    expect(await createTournamentsClient("/a", ok.impl).round(1, "LD", "Final")).toEqual({ id: 1 });
    const bad = api({ [path]: () => fail(404, { detail: "first" }) });
    await expect(createTournamentsClient("/a", bad.impl).round(1, "LD", "Final")).rejects.toMatchObject({ message: "first" });
  });

  it("does not fall back on other statuses", async () => {
    const { impl, calls } = api({ [path]: () => fail(500) });
    await expect(createTournamentsClient("/a", impl).round(1, "LD", "Final")).rejects.toMatchObject({ status: 500 });
    expect(calls).toHaveLength(1);
  });
});

describe("sidebar", () => {
  it("is null without a live proxy or for a hosted tournament", async () => {
    expect(await createTournamentsClient("/a", api({}).impl).sidebar(1)).toBeNull();
    const { impl } = api({ "/a/rest/tourns/1/invite": () => tourn(1, "H", "2026-01-01 00:00:00") });
    expect(await createTournamentsClient("/a", impl, { liveApiBase: "/live" }).sidebar(1)).toBeNull();
  });

  it("fetches a live tournament's sidebar once, and retries after a failed read", async () => {
    let attempts = 0;
    const { impl } = api({
      "/a/rest/tourns/2/invite": () => fail(404),
      "/live/rest/tourns/2/invite": () => tourn(2, "L", "2026-01-01 00:00:00"),
      "/live/sidebar/2": () => (++attempts === 1 ? fail(500) : { groups: [], pastEditions: null, deadlines: [], tz: null }),
    });
    const client = createTournamentsClient("/a", impl, { liveApiBase: "/live" });
    expect(await client.sidebar(2)).toBeNull();
    await Promise.resolve();
    expect(await client.sidebar(2)).toMatchObject({ groups: [] });
    await client.sidebar(2);
    expect(attempts).toBe(2);
  });
});

describe("simple endpoints", () => {
  it("builds file urls only for files with a name", () => {
    const client = createTournamentsClient("/a", api({}).impl);
    expect(client.fileUrl(5, { id: 1, filename: "a b.pdf" })).toBe("https://s3.amazonaws.com/tabroom-files/tourns/5/postings/1/a%20b.pdf");
    expect(client.fileUrl(5, { id: 1, filename: null })).toBeNull();
  });

  it("creates a tournament as hosted and remembers its slug", async () => {
    const { impl } = api({ "/a/host/tourns": () => ({ tournament: { id: 12, name: "Mine Open", start: "2026-10-01 00:00:00" } }) });
    const client = createTournamentsClient("/a", impl, { liveApiBase: "/live" });
    await client.createTournament({ name: "Mine Open" } as never);
    expect(client.sourceOf(12)).toBe("hosted");
    expect(client.slugOf(12)).toBeDefined();
  });

  it("posts demo edits and resets, and reads demo sections and admin data", async () => {
    const seen: Array<[string, string | undefined, unknown]> = [];
    const { impl } = api({
      "/a/host/demo/edit": (url, init) => (seen.push([url.pathname, init?.method, init?.body]), { ok: true }),
      "/a/host/demo/reset": (url, init) => (seen.push([url.pathname, init?.method, undefined]), { tournId: 1, seeded: true }),
      "/a/host/demo/rounds/3/sections": () => ({ sections: [{ id: 1 }] }),
      "/a/host/tourns/1/admin": () => ({ admin: true }),
      "/a/host/tourns": (_url, init) => (init?.method === "DELETE" ? { ok: true, id: 4 } : { tournaments: [] }),
      "/a/tab/tourns/1/timeslots": () => [{ id: 1 }],
      "/a/tab/tourns/1/categories": () => [{ id: 2 }],
    });
    const client = createTournamentsClient("/a", impl);
    await client.editDemo({ kind: "x" } as never);
    await client.resetDemo();
    expect(seen).toEqual([
      ["/a/host/demo/edit", "POST", JSON.stringify({ kind: "x" })],
      ["/a/host/demo/reset", "POST", undefined],
    ]);
    expect(await client.demoSections(3)).toEqual([{ id: 1 }]);
    expect(await client.admin(1)).toEqual({ admin: true });
    expect(await client.myTournaments()).toEqual({ tournaments: [] });
    expect(await client.deleteTournament(4)).toEqual({ ok: true, id: 4 });
    expect(await client.setup(1)).toEqual({ timeslots: [{ id: 1 }], categories: [{ id: 2 }] });
  });
});
