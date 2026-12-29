// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  EMPTY_MY_RANKED_TEAMS,
  MY_RANKED_TEAMS_EVENT,
  MY_TEAM_ROLES,
  fetchAccountMyRankedTeams,
  getMyRankedTeams,
  normalizeMyRankedTeamsPatch,
  parseMyRankedTeams,
  putAccountMyRankedTeams,
  saveMyRankedTeams,
  serializeMyRankedTeams,
  validateMyRankedTeams,
} from "../src/leaderboard/my-ranked-teams/my-ranked-teams";

const saved = { role: "coach" as const, partner: "Sam", teams: { cpd: "northwestern-nahm-tarnas" } };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

beforeEach(() => {
  localStorage.clear();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("validation edge cases", () => {
  it("rejects non-objects, arrays and a non-object teams map", () => {
    expect(validateMyRankedTeams(null)).toMatchObject({ ok: false });
    expect(validateMyRankedTeams([])).toMatchObject({ ok: false });
    expect(validateMyRankedTeams({ role: "coach", partner: "", teams: [] })).toMatchObject({ ok: false, error: expect.stringContaining("teams") });
    expect(validateMyRankedTeams({ role: "coach", partner: "", teams: null })).toMatchObject({ ok: false });
  });

  it("rejects a non-string or overlong partner", () => {
    expect(validateMyRankedTeams({ role: "coach", partner: 5, teams: {} })).toMatchObject({ ok: false, error: expect.stringContaining("partner") });
    expect(validateMyRankedTeams({ role: "coach", partner: "x".repeat(161), teams: {} })).toMatchObject({ ok: false });
  });

  it("rejects non-string and overlong team slugs", () => {
    expect(validateMyRankedTeams({ ...saved, teams: { cpd: 4 } })).toMatchObject({ ok: false });
    expect(validateMyRankedTeams({ ...saved, teams: { cpd: "a".repeat(161) } })).toMatchObject({ ok: false });
  });

  it("lists every role once", () => {
    expect(MY_TEAM_ROLES.map((r) => r.id)).toEqual(["debater", "coach", "assistant"]);
  });

  it("reports validation errors through the settings patch", () => {
    const patch = normalizeMyRankedTeamsPatch({ myRankedTeams: { role: "nope" } });
    expect(patch.valid).toEqual({});
    expect(patch.errors).toHaveLength(1);
    expect(normalizeMyRankedTeamsPatch({ myRankedTeams: saved }).valid).toEqual({ myRankedTeams: saved });
    expect(normalizeMyRankedTeamsPatch(null)).toEqual({ valid: {}, errors: [] });
  });
});

describe("serialization", () => {
  it("round-trips and tolerates absent or corrupt column values", () => {
    expect(serializeMyRankedTeams(null)).toBeNull();
    expect(parseMyRankedTeams(serializeMyRankedTeams(saved))).toEqual(saved);
    expect(parseMyRankedTeams(null)).toBeNull();
    expect(parseMyRankedTeams("")).toBeNull();
    expect(parseMyRankedTeams("{not json")).toBeNull();
    expect(parseMyRankedTeams('{"role":"x"}')).toBeNull();
  });
});

describe("local storage copy", () => {
  it("returns the empty value until something is saved", () => {
    expect(getMyRankedTeams()).toBe(EMPTY_MY_RANKED_TEAMS);
  });

  it("saves, reads back and announces the change", () => {
    const listener = vi.fn();
    window.addEventListener(MY_RANKED_TEAMS_EVENT, listener);
    saveMyRankedTeams(saved);
    window.removeEventListener(MY_RANKED_TEAMS_EVENT, listener);
    expect(getMyRankedTeams()).toEqual(saved);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("ignores a corrupt stored value", () => {
    localStorage.setItem("myRankedTeams", "garbage");
    expect(getMyRankedTeams()).toBe(EMPTY_MY_RANKED_TEAMS);
  });

  it("survives blocked storage and still announces the change", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const listener = vi.fn();
    window.addEventListener(MY_RANKED_TEAMS_EVENT, listener);
    expect(() => saveMyRankedTeams(saved)).not.toThrow();
    window.removeEventListener(MY_RANKED_TEAMS_EVENT, listener);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(getMyRankedTeams()).toBe(EMPTY_MY_RANKED_TEAMS);
  });
});

describe("account copy", () => {
  it("fetches a valid saved value and whose account it is", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ myRankedTeams: saved }), { headers: { "X-Account-Id": "u1" } })),
    );
    expect(await fetchAccountMyRankedTeams()).toEqual({ accountId: "u1", value: saved });
  });

  it("has no value when the account has none or an invalid one", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({})));
    expect(await fetchAccountMyRankedTeams()).toEqual({ accountId: null, value: null });
    vi.stubGlobal("fetch", vi.fn(async () => json({ myRankedTeams: { role: "bad" } })));
    expect(await fetchAccountMyRankedTeams()).toEqual({ accountId: null, value: null });
  });

  it("is null when signed out, and rejects when failing or offline", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({}, 401)));
    expect(await fetchAccountMyRankedTeams()).toBeNull();
    vi.stubGlobal("fetch", vi.fn(async () => json({}, 503)));
    await expect(fetchAccountMyRankedTeams()).rejects.toThrow("503");
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("offline"))));
    await expect(fetchAccountMyRankedTeams()).rejects.toThrow("offline");
  });

  it("PUTs the value and reports the status, or 0 without an answer", async () => {
    const impl = vi.fn(async () => json({}));
    vi.stubGlobal("fetch", impl);
    expect(await putAccountMyRankedTeams(saved)).toBe(200);
    const [url, init] = impl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/settings");
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body as string)).toEqual({ myRankedTeams: saved });
    vi.stubGlobal("fetch", vi.fn(async () => json({}, 401)));
    expect(await putAccountMyRankedTeams(saved)).toBe(401);
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("offline"))));
    expect(await putAccountMyRankedTeams(saved)).toBe(0);
  });
});
