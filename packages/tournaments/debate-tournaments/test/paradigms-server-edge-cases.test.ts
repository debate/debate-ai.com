import { describe, expect, it, vi } from "vite-plus/test";
import { fetchTabroomJudge, searchTabroomParadigms, tabroomCookie } from "../src/paradigms-server";

const credentials = { token: "secret" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const asFetch = (fn: (url: string, init?: RequestInit) => Response | Promise<Response>) =>
  vi.fn(async (url: string | URL | Request, init?: RequestInit) => fn(String(url), init)) as unknown as typeof fetch;
const isRecord = (url: string) => url.endsWith("/record");
const isApi = (url: string) => url.includes("api.tabroom.com");

describe("tabroomCookie", () => {
  it("treats a token with a stray percent sign as raw", () => {
    expect(tabroomCookie({ token: "100%real" })).toBe("TabroomToken=100%25real");
  });
});

describe("fetchTabroomJudge via the API", () => {
  it.each([0, -3, 1.5, Number.NaN])("answers not-found for the id %s without asking Tabroom", async (id) => {
    const fetchImpl = asFetch(() => json({}));
    expect(await fetchTabroomJudge(id, { credentials, fetchImpl })).toEqual({ ok: false, reason: "not-found" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("is unauthorized when only the record endpoint refuses, after the page offers nothing better", async () => {
    const fetchImpl = asFetch((url) => (isRecord(url) ? json({}, 403) : json({ id: 1 })));
    expect(await fetchTabroomJudge(1, { credentials, fetchImpl })).toMatchObject({ ok: false, reason: "unauthorized" });
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it("reports a judge with neither paradigm nor record as not-found without trying the page", async () => {
    const fetchImpl = asFetch((url) => (isRecord(url) ? json([]) : json({ id: 3, name: "Empty" }, 404)));
    expect(await fetchTabroomJudge(3, { credentials, fetchImpl })).toEqual({ ok: false, reason: "not-found" });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("builds a profile from a record alone, blank paradigm and all", async () => {
    const fetchImpl = asFetch((url) =>
      isRecord(url) ? json([{ Tourn: { id: 4, name: "Bronx" }, vote: "Aff", record: "2-0" }]) : json({ title: "none" }, 404),
    );
    const result = await fetchTabroomJudge(4, { credentials, fetchImpl });
    expect(result.ok && result.profile).toMatchObject({
      personId: 4,
      name: "",
      paradigmHtml: null,
      lastReviewed: null,
      certifications: [],
      source: "tabroom-api",
    });
    expect(result.ok && result.profile.record).toHaveLength(1);
  });

  it("keeps a paradigm whose sanitized text is empty as null, and carries certifications", async () => {
    const fetchImpl = asFetch((url) =>
      isRecord(url)
        ? json({}, 404)
        : json({ id: 5, name: "Cert", paradigm: "<script>alert(1)</script>", certifications: [{ label: "Level 1" }] }),
    );
    const result = await fetchTabroomJudge(5, { credentials, fetchImpl });
    expect(result.ok && result.profile).toMatchObject({ name: "Cert", paradigmHtml: null, record: [], certifications: [{ label: "Level 1", description: null }] });
  });

  it("answers not-found when the API says both endpoints are missing", async () => {
    const fetchImpl = asFetch(() => json({}, 404));
    expect(await fetchTabroomJudge(6, { credentials, fetchImpl })).toMatchObject({ ok: false, reason: "not-found" });
  });

  it("copes with bodies that are not JSON", async () => {
    const fetchImpl = asFetch((url) => (isRecord(url) ? new Response("<html>", { status: 200 }) : new Response("oops", { status: 200 })));
    expect(await fetchTabroomJudge(7, { credentials, fetchImpl })).toEqual({ ok: false, reason: "not-found" });
  });
});

describe("fetchTabroomJudge falling back to the page", () => {
  const page = '<html><body><h4>Jane Roe</h4><div class="paradigm"><p>Speed is fine.</p></div></body></html>';

  it("reports the API's failure when the API is down and the page is too", async () => {
    const fetchImpl = asFetch((url) => (isApi(url) ? json({}, 500) : new Response("down", { status: 503 })));
    const result = await fetchTabroomJudge(8, { credentials, fetchImpl });
    expect(result).toMatchObject({ ok: false, reason: "unreachable", detail: "Tabroom API answered 500" });
  });

  it("returns the first error when every request throws", async () => {
    const down = asFetch(() => {
      throw new Error("socket closed");
    });
    expect(await fetchTabroomJudge(9, { credentials, fetchImpl: down })).toEqual({ ok: false, reason: "unreachable", detail: "socket closed" });
  });

  it("uses the page after the API fails with a network error", async () => {
    const fetchImpl = asFetch((url) => {
      if (isApi(url)) throw new Error("api offline");
      return new Response(page, { status: 200 });
    });
    const result = await fetchTabroomJudge(10, { credentials, fetchImpl });
    expect(result.ok && result.profile.source).toBe("tabroom-page");
    expect(result.ok && result.profile.certifications).toEqual([]);
  });

  it("returns the API's failure when the page 404s too", async () => {
    const fetchImpl = asFetch((url) => (isApi(url) ? json({}, 500) : new Response("gone", { status: 404 })));
    expect(await fetchTabroomJudge(11, { credentials, fetchImpl })).toMatchObject({ ok: false, reason: "unreachable" });
  });

  it("returns the API's failure when the page has nothing in it", async () => {
    const fetchImpl = asFetch((url) => (isApi(url) ? json({}, 502) : new Response("<html><body></body></html>", { status: 200 })));
    expect(await fetchTabroomJudge(12, { credentials, fetchImpl })).toMatchObject({ ok: false, reason: "unreachable", detail: "Tabroom API answered 502" });
  });

  it("treats a redirect to the login URL as unauthorized and returns the API's failure", async () => {
    const fetchImpl = asFetch((url) => {
      if (isApi(url)) return json({}, 500);
      const res = new Response("<html></html>", { status: 200 });
      Object.defineProperty(res, "url", { value: "https://www.tabroom.com/user/login/login.mhtml" });
      return res;
    });
    expect(await fetchTabroomJudge(13, { credentials, fetchImpl })).toMatchObject({ ok: false, reason: "unreachable" });
  });
});

describe("searchTabroomParadigms", () => {
  it("refuses without a session", async () => {
    const fetchImpl = asFetch(() => json([]));
    expect(await searchTabroomParadigms("x", {}, { fetchImpl })).toMatchObject({ ok: false, reason: "unauthorized" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("clamps the page size and offset, and sends the search term", async () => {
    const seen: URL[] = [];
    const fetchImpl = asFetch((url) => {
      seen.push(new URL(url));
      return json([]);
    });
    await searchTabroomParadigms("lee", { limit: 500, offset: -4 }, { credentials, fetchImpl });
    await searchTabroomParadigms("", { limit: 0 }, { credentials, fetchImpl });
    await searchTabroomParadigms("", { limit: 25, offset: 50 }, { credentials, fetchImpl });
    expect(seen.map((u) => [u.searchParams.get("search"), u.searchParams.get("limit"), u.searchParams.get("offset")])).toEqual([
      ["lee", "100", "0"],
      ["", "1", "0"],
      ["", "25", "50"],
    ]);
  });

  it("defaults missing hit fields and drops rows without a numeric id", async () => {
    const fetchImpl = asFetch(() => json([{ id: 1 }, { id: 2, name: 5, tournJudged: "9" }, { id: "3" }, null, 4]));
    expect(await searchTabroomParadigms("", {}, { credentials, fetchImpl })).toEqual({
      ok: true,
      hits: [
        { id: 1, name: "", tournJudged: 0 },
        { id: 2, name: "", tournJudged: 0 },
      ],
    });
  });

  it("reports auth refusals, other statuses, non-list bodies and network errors", async () => {
    expect(await searchTabroomParadigms("", {}, { credentials, fetchImpl: asFetch(() => json({}, 401)) })).toMatchObject({ ok: false, reason: "unauthorized", detail: "Tabroom API answered 401" });
    expect(await searchTabroomParadigms("", {}, { credentials, fetchImpl: asFetch(() => json({}, 403)) })).toMatchObject({ reason: "unauthorized" });
    expect(await searchTabroomParadigms("", {}, { credentials, fetchImpl: asFetch(() => json([], 500)) })).toMatchObject({ reason: "unreachable", detail: "Tabroom API answered 500" });
    expect(await searchTabroomParadigms("", {}, { credentials, fetchImpl: asFetch(() => json({ not: "a list" })) })).toMatchObject({ reason: "unreachable" });
    expect(
      await searchTabroomParadigms("", {}, {
        credentials,
        fetchImpl: asFetch(() => {
          throw new Error("timeout");
        }),
      }),
    ).toEqual({ ok: false, reason: "unreachable", detail: "timeout" });
  });
});
