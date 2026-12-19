import { describe, expect, it, vi } from "vite-plus/test";
import {
  FOLLOWS_PATH,
  fetchFollowState,
  fetchMyFollows,
  followHref,
  isFollowKind,
  isProfileSlug,
  parseFollowBody,
  setProfileFollow,
} from "../src/leaderboard/follows/profile-follows";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe("validation", () => {
  it("knows the followable kinds", () => {
    expect(["team", "school", "publisher"].every(isFollowKind)).toBe(true);
    expect(isFollowKind("user")).toBe(false);
    expect(isFollowKind(undefined)).toBe(false);
  });

  it("accepts lowercase dash-joined slugs only", () => {
    expect(isProfileSlug("harker-lee-lin")).toBe(true);
    expect(isProfileSlug("Harker")).toBe(false);
    expect(isProfileSlug("a--b")).toBe(false);
    expect(isProfileSlug("-a")).toBe(false);
    expect(isProfileSlug("a".repeat(161))).toBe(false);
    expect(isProfileSlug(42)).toBe(false);
  });

  it("parses follow and unfollow bodies", () => {
    expect(parseFollowBody({ kind: "team", slug: "a-b", name: "  Team  ", follow: true })).toEqual({
      ok: true,
      kind: "team",
      slug: "a-b",
      name: "Team",
      follow: true,
    });
    expect(parseFollowBody({ kind: "school", slug: "a", follow: false })).toMatchObject({ ok: true, name: "", follow: false });
  });

  it("truncates long names to 200 characters", () => {
    const parsed = parseFollowBody({ kind: "team", slug: "a", name: "n".repeat(300), follow: true });
    expect(parsed.ok && parsed.name.length).toBe(200);
  });

  it.each([
    [null, "Expected a JSON body."],
    [{ kind: "x", slug: "a", follow: true }, 'kind must be "team", "school" or "publisher".'],
    [{ kind: "team", slug: "A B", follow: true }, "slug must be a profile URL segment."],
    [{ kind: "team", slug: "a", follow: "yes" }, "follow must be true or false."],
    [{ kind: "team", slug: "a", name: "  ", follow: true }, "name is required to follow."],
  ])("rejects %j", (body, error) => {
    expect(parseFollowBody(body)).toEqual({ ok: false, error });
  });
});

describe("followHref", () => {
  it("links publishers to the research pages and everything else to @handles", () => {
    expect(followHref({ kind: "publisher", slug: "camp-ddi" })).toBe("/research/publishers/camp-ddi");
    expect(followHref({ kind: "team", slug: "harker-lee" })).toBe("/@harker-lee");
    expect(followHref({ kind: "school", slug: "harker" })).toBe("/@harker");
  });
});

describe("client calls", () => {
  it("fetchFollowState queries by kind and slug", async () => {
    const impl = vi.fn(async () => json({ kind: "team", slug: "a", followers: 3, following: true, signedIn: true }));
    const state = await fetchFollowState("team", "a", impl as never);
    expect(state.followers).toBe(3);
    expect(impl).toHaveBeenCalledWith(`${FOLLOWS_PATH}?kind=team&slug=a`, { credentials: "same-origin" });
  });

  it("setProfileFollow PUTs the target with the follow flag", async () => {
    const impl = vi.fn(async () => json({ followers: 1, following: true }));
    await setProfileFollow({ kind: "school", slug: "harker", name: "Harker" }, true, impl as never);
    const [url, init] = impl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(FOLLOWS_PATH);
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body as string)).toEqual({ kind: "school", slug: "harker", name: "Harker", follow: true });
  });

  it("fetchMyFollows lists follows", async () => {
    const impl = vi.fn(async () => json({ follows: [], signedIn: false }));
    expect(await fetchMyFollows(impl as never)).toEqual({ follows: [], signedIn: false });
  });

  it("surfaces the server message or a follow-specific fallback on failure", async () => {
    await expect(fetchFollowState("team", "a", (async () => json({ error: "Sign in" }, 401)) as never)).rejects.toThrow("Sign in");
    const fail = (async () => json({}, 500)) as never;
    await expect(fetchFollowState("team", "a", fail)).rejects.toThrow("Couldn't load followers.");
    await expect(setProfileFollow({ kind: "team", slug: "a", name: "A" }, true, fail)).rejects.toThrow("Couldn't follow.");
    await expect(setProfileFollow({ kind: "team", slug: "a", name: "A" }, false, fail)).rejects.toThrow("Couldn't unfollow.");
    await expect(fetchMyFollows(fail)).rejects.toThrow("Couldn't load your follows.");
    await expect(fetchMyFollows((async () => new Response("null")) as never)).rejects.toThrow("Couldn't load your follows.");
  });
});
