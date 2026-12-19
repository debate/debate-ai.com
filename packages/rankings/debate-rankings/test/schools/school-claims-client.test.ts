/**
 * @fileoverview The school-claim API client: each call's request shape, the
 * server's `error` message surfacing as the thrown message, and the fallback
 * text when the body is not JSON. Also the length limits parseClaimBody and
 * parseMemberBody enforce.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  ADMIN_SCHOOL_CLAIMS_PATH,
  MAX_EXPLANATION_LENGTH,
  MAX_MEMBER_NAME_LENGTH,
  MAX_SCHOOL_NAME_LENGTH,
  MIN_EXPLANATION_LENGTH,
  SCHOOL_CLAIMS_PATH,
  addSchoolMember,
  fetchMySchoolClaims,
  fetchPendingSchoolClaims,
  fetchSchoolNames,
  fetchSchoolPage,
  parseClaimBody,
  parseMemberBody,
  removeSchoolMember,
  reviewSchoolClaim,
  setSchoolLocation,
  setSchoolLogo,
  submitSchoolClaim,
  updateSchoolClaim,
  withdrawSchoolClaim,
} from "../../src/schools/school-claims";

const fetchMock = vi.fn();
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("claim client calls", () => {
  it("fetchMySchoolClaims reads uncached", async () => {
    fetchMock.mockResolvedValue(json({ claims: [], schools: [] }));
    expect(await fetchMySchoolClaims()).toEqual({ claims: [], schools: [] });
    expect(fetchMock).toHaveBeenCalledWith(SCHOOL_CLAIMS_PATH, { cache: "no-store" });
  });

  it("fetchSchoolNames returns the `all` list", async () => {
    fetchMock.mockResolvedValue(json({ all: ["Harker", "Lexington"] }));
    expect(await fetchSchoolNames()).toEqual(["Harker", "Lexington"]);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/schools");
  });

  it("submitSchoolClaim POSTs the body as JSON", async () => {
    fetchMock.mockResolvedValue(json({ claim: { id: "c1" }, delivery: "logged" }));
    const body = { schoolName: "Harker", isNewSchool: false, role: "coach" as const, schoolEmail: "a@harker.org" };
    expect(await submitSchoolClaim(body)).toEqual({ claim: { id: "c1" }, delivery: "logged" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(SCHOOL_CLAIMS_PATH);
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ "Content-Type": "application/json" });
    expect(JSON.parse(init.body)).toEqual(body);
  });

  it("updateSchoolClaim PATCHes the encoded claim id", async () => {
    fetchMock.mockResolvedValue(json({ claim: { id: "a/b" } }));
    await updateSchoolClaim("a/b", { action: "verify", code: "123456" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${SCHOOL_CLAIMS_PATH}/a%2Fb`);
    expect(init.method).toBe("PATCH");
    expect(JSON.parse(init.body)).toEqual({ action: "verify", code: "123456" });
  });

  it("withdrawSchoolClaim DELETEs", async () => {
    fetchMock.mockResolvedValue(json({ ok: true }));
    await withdrawSchoolClaim("c 1");
    expect(fetchMock).toHaveBeenCalledWith(`${SCHOOL_CLAIMS_PATH}/c%201`, { method: "DELETE" });
  });

  it("moderator calls hit the admin path", async () => {
    fetchMock.mockResolvedValueOnce(json({ claims: [] }));
    expect(await fetchPendingSchoolClaims()).toEqual({ claims: [] });
    expect(fetchMock.mock.calls[0]).toEqual([ADMIN_SCHOOL_CLAIMS_PATH, { cache: "no-store" }]);
    fetchMock.mockResolvedValueOnce(json({ claim: { id: "c1" } }));
    await reviewSchoolClaim({ id: "c1", decision: "reject", note: "no" });
    const [url, init] = fetchMock.mock.calls[1];
    expect(url).toBe(ADMIN_SCHOOL_CLAIMS_PATH);
    expect(init.method).toBe("PATCH");
    expect(JSON.parse(init.body)).toEqual({ id: "c1", decision: "reject", note: "no" });
  });
});

describe("school page client calls", () => {
  it("fetchSchoolPage, setSchoolLocation and setSchoolLogo share the school's page path", async () => {
    fetchMock.mockImplementation(async () => json({ slug: "harker" }));
    await fetchSchoolPage("harker");
    const pageUrl = fetchMock.mock.calls[0][0] as string;
    expect(pageUrl).toContain("harker");
    expect(fetchMock.mock.calls[0][1]).toEqual({ cache: "no-store" });

    await setSchoolLocation("harker", { city: "San Jose", state: "CA" });
    expect(fetchMock.mock.calls[1][0]).toBe(pageUrl);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ city: "San Jose", state: "CA" });

    await setSchoolLogo("harker", null);
    expect(JSON.parse(fetchMock.mock.calls[2][1].body)).toEqual({ logo: null });
    expect(fetchMock.mock.calls[2][1].method).toBe("PATCH");
  });

  it("roster calls add with POST and remove by encoded id", async () => {
    fetchMock.mockImplementation(async () => json({ slug: "harker" }));
    await addSchoolMember("harker", { kind: "team", name: "Lee & Kim" });
    const [addUrl, addInit] = fetchMock.mock.calls[0];
    expect(addUrl).toMatch(/\/members$/);
    expect(addInit.method).toBe("POST");
    await removeSchoolMember("harker", "m 1&x");
    expect(fetchMock.mock.calls[1][0]).toMatch(/\/members\?id=m%201%26x$/);
    expect(fetchMock.mock.calls[1][1]).toEqual({ method: "DELETE" });
  });
});

describe("error handling", () => {
  it("throws the server's error message", async () => {
    fetchMock.mockResolvedValue(json({ error: "School is taken." }, 409));
    await expect(fetchMySchoolClaims()).rejects.toThrow("School is taken.");
  });

  it("falls back to a call-specific message when the failure has no error text", async () => {
    fetchMock.mockResolvedValue(json({}, 500));
    await expect(fetchSchoolNames()).rejects.toThrow("Couldn't load the school list.");
    await expect(withdrawSchoolClaim("x")).rejects.toThrow("Couldn't withdraw your claim.");
  });

  it("falls back when the body is not JSON, and when an OK response has a null body", async () => {
    fetchMock.mockResolvedValueOnce(new Response("<html>bad gateway</html>", { status: 502 }));
    await expect(fetchPendingSchoolClaims()).rejects.toThrow("Couldn't load school claims.");
    fetchMock.mockResolvedValueOnce(new Response("null", { status: 200 }));
    await expect(reviewSchoolClaim({ id: "1", decision: "approve" })).rejects.toThrow("Couldn't review the claim.");
  });
});

describe("parseClaimBody limits", () => {
  const base = { schoolName: "Harker", role: "coach" };

  it("rejects non-object bodies", () => {
    expect(parseClaimBody(null)).toEqual({ ok: false, error: "Expected a JSON body." });
    expect(parseClaimBody("x")).toEqual({ ok: false, error: "Expected a JSON body." });
  });

  it("rejects overlong school names", () => {
    const result = parseClaimBody({ ...base, schoolName: "a".repeat(MAX_SCHOOL_NAME_LENGTH + 1), explanation: "x".repeat(30) });
    expect(result).toEqual({ ok: false, error: `School names are at most ${MAX_SCHOOL_NAME_LENGTH} characters.` });
  });

  it("enforces the explanation bounds", () => {
    expect(parseClaimBody({ ...base, explanation: "x".repeat(MAX_EXPLANATION_LENGTH + 1) })).toMatchObject({
      ok: false,
      error: expect.stringContaining("at most"),
    });
    expect(parseClaimBody({ ...base, explanation: "x".repeat(MIN_EXPLANATION_LENGTH - 1) })).toMatchObject({
      ok: false,
      error: expect.stringContaining("at least"),
    });
    expect(parseClaimBody({ ...base, explanation: "x".repeat(MIN_EXPLANATION_LENGTH) })).toMatchObject({ ok: true });
  });
});

describe("parseMemberBody", () => {
  it("rejects non-object bodies and unknown kinds", () => {
    expect(parseMemberBody(undefined)).toMatchObject({ ok: false });
    expect(parseMemberBody({ kind: "coach", name: "x" })).toMatchObject({ ok: false, error: expect.stringContaining("kind") });
  });

  it("collapses whitespace in names and rejects empty or overlong ones", () => {
    expect(parseMemberBody({ kind: "student", name: "  Ada   Lovelace " })).toEqual({
      ok: true,
      kind: "student",
      name: "Ada Lovelace",
      email: null,
    });
    expect(parseMemberBody({ kind: "student", name: "   " })).toEqual({ ok: false, error: "Enter a name." });
    expect(parseMemberBody({ kind: "team", name: "n".repeat(MAX_MEMBER_NAME_LENGTH + 1) })).toMatchObject({ ok: false });
  });

  it("lowercases valid emails and rejects malformed ones", () => {
    expect(parseMemberBody({ kind: "student", name: "Ada", email: " ADA@Example.com " })).toMatchObject({ email: "ada@example.com" });
    expect(parseMemberBody({ kind: "student", name: "Ada", email: "nope" })).toMatchObject({ ok: false });
  });
});
