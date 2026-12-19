// @vitest-environment jsdom
/**
 * @fileoverview Reading a shared playlist from the browser (for hosts without
 * the Worker) and the `SharedPlaylistView` both hosts render.
 */

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  fetchSharedPlaylist,
  fetchSharedPlaylistVideos,
  isSharedPlaylistId,
  parseSharedPlaylistBody,
} from "../src/state/sharedPlaylist";
import { SharedPlaylistView } from "../src/components/videos/playlists/SharedPlaylistView";
import { flush, mount, type Mounted } from "./helpers/mount";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const PLAYLIST = { id: "pl_abc", name: "Finals", videoIds: ["v1", "v2"], isPublic: true, ownerName: "Sam" };

let mounted: Mounted | null = null;

afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

describe("isSharedPlaylistId", () => {
  it("accepts only the ids the share API issues", () => {
    expect(isSharedPlaylistId("pl_abc123")).toBe(true);
    expect(isSharedPlaylistId("abc")).toBe(false);
    expect(isSharedPlaylistId("pl_../x")).toBe(false);
    expect(isSharedPlaylistId("")).toBe(false);
    expect(isSharedPlaylistId(undefined)).toBe(false);
  });
});

describe("parseSharedPlaylistBody", () => {
  it("keeps the public fields and the viewer's ownership", () => {
    expect(parseSharedPlaylistBody({ playlist: { ...PLAYLIST, createdAt: 1 }, viewer: { signedIn: true, isOwner: true } })).toEqual({
      playlist: PLAYLIST,
      viewer: { signedIn: true, isOwner: true },
    });
  });

  it("drops non-string video ids, blank owner names and defaults the viewer", () => {
    expect(parseSharedPlaylistBody({ playlist: { id: "pl_a", name: "N", videoIds: ["v1", 3, ""], ownerName: "  " } })).toEqual({
      playlist: { id: "pl_a", name: "N", videoIds: ["v1"], isPublic: false, ownerName: null },
      viewer: { signedIn: false, isOwner: false },
    });
  });

  it("rejects bodies that aren't a playlist", () => {
    expect(parseSharedPlaylistBody(null)).toBeNull();
    expect(parseSharedPlaylistBody({})).toBeNull();
    expect(parseSharedPlaylistBody({ playlist: { id: "pl_a", name: "N" } })).toBeNull();
    expect(parseSharedPlaylistBody({ playlist: { id: 1, name: "N", videoIds: [] } })).toBeNull();
  });
});

describe("fetchSharedPlaylist", () => {
  it("asks the API with the session cookie and returns the playlist", async () => {
    const fetchImpl = vi.fn(async () => json({ playlist: PLAYLIST, viewer: { signedIn: false, isOwner: false } }));
    await expect(fetchSharedPlaylist("pl_abc", fetchImpl)).resolves.toEqual({
      status: "ok",
      playlist: PLAYLIST,
      viewer: { signedIn: false, isOwner: false },
    });
    expect(fetchImpl).toHaveBeenCalledWith("/api/video-playlists/pl_abc", { credentials: "include" });
  });

  it("reports a 404 (missing or private) as not found", async () => {
    await expect(fetchSharedPlaylist("pl_abc", async () => json({ error: "No such playlist." }, 404))).resolves.toEqual({
      status: "not-found",
    });
  });

  it("never fetches an id the API can't know", async () => {
    const fetchImpl = vi.fn(async () => json({}));
    await expect(fetchSharedPlaylist("../admin", fetchImpl)).resolves.toEqual({ status: "not-found" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("reports server errors, network failures and malformed bodies as errors", async () => {
    await expect(fetchSharedPlaylist("pl_abc", async () => json({}, 500))).resolves.toEqual({ status: "error" });
    await expect(
      fetchSharedPlaylist("pl_abc", async () => {
        throw new TypeError("offline");
      }),
    ).resolves.toEqual({ status: "error" });
    await expect(fetchSharedPlaylist("pl_abc", async () => new Response("<html>", { status: 200 }))).resolves.toEqual({
      status: "error",
    });
    await expect(fetchSharedPlaylist("pl_abc", async () => json({ playlist: null }))).resolves.toEqual({ status: "error" });
  });
});

describe("fetchSharedPlaylistVideos", () => {
  it("keeps playlist order, drops missing videos and falls back to the id for a blank title", async () => {
    const fetchImpl = vi.fn(async () => json({ videos: [{ id: "v3", title: " " }, { id: "v1", title: "Round one" }] }));
    await expect(fetchSharedPlaylistVideos(["v1", "v2", "v3"], fetchImpl)).resolves.toEqual([
      { id: "v1", title: "Round one" },
      { id: "v3", title: "v3" },
    ]);
    expect(fetchImpl).toHaveBeenCalledWith("/api/videos?ids=v1%2Cv2%2Cv3&limit=3&offset=0");
  });

  it("pages ids 100 at a time", async () => {
    const ids = Array.from({ length: 150 }, (_, i) => `v${i}`);
    const fetchImpl = vi.fn(async () => json({ videos: [] }));
    await fetchSharedPlaylistVideos(ids, fetchImpl);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(String((fetchImpl.mock.calls[1] as unknown[])[0])).toContain("limit=50");
  });

  it("throws when a page fails", async () => {
    await expect(fetchSharedPlaylistVideos(["v1"], async () => json({}, 500))).rejects.toThrow("Failed to load videos");
  });
});

describe("SharedPlaylistView", () => {
  it("lists the videos with watch links", async () => {
    vi.stubGlobal("fetch", async () => json({ videos: [{ id: "v2", title: "Semis" }, { id: "v1", title: "Finals round" }] }));
    mounted = await mount(<SharedPlaylistView playlist={PLAYLIST} isOwner={false} />);
    await flush();
    const text = mounted.container.textContent ?? "";
    expect(text).toContain("Finals");
    expect(text).toContain("2 videos · by Sam");
    expect(text).not.toContain("Open in My Playlists");
    expect(text).not.toContain("This playlist is private");
    const links = [...mounted.container.querySelectorAll("ol a")].map((a) => a.getAttribute("href"));
    expect(links).toEqual(["/videos/watch/v1", "/videos/watch/v2"]);
  });

  it("shows an owner the private notice and the My Playlists link", async () => {
    vi.stubGlobal("fetch", async () => json({ videos: [] }));
    mounted = await mount(<SharedPlaylistView playlist={{ ...PLAYLIST, isPublic: false }} isOwner />);
    await flush();
    const text = mounted.container.textContent ?? "";
    expect(text).toContain("This playlist is private.");
    expect(text).toContain("Make this playlist public");
    expect(text).toContain("you own this playlist");
    expect(mounted.container.querySelector('a[href="/videos/favorites?playlist=pl_abc"]')).not.toBeNull();
    expect(text).toContain("None of the videos in this playlist are available.");
  });

  it("says when the playlist is empty without fetching", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    mounted = await mount(<SharedPlaylistView playlist={{ ...PLAYLIST, videoIds: [] }} isOwner={false} />);
    expect(mounted.container.textContent).toContain("This playlist has no videos yet.");
    expect(mounted.container.textContent).toContain("0 videos");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("says when the titles couldn't load", async () => {
    vi.stubGlobal("fetch", async () => json({}, 500));
    mounted = await mount(<SharedPlaylistView playlist={PLAYLIST} isOwner={false} />);
    await flush();
    expect(mounted.container.querySelector('[role="alert"]')?.textContent).toBe("Couldn’t load the videos in this playlist.");
  });
});
