/** @vitest-environment jsdom */
/**
 * @fileoverview The shared playlist page for hosts without the Worker: it
 * reads `/api/video-playlists/<id>` with the session cookie and renders the
 * same `SharedPlaylistView` the web app's server page does.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({ params: {} as Record<string, string | undefined> }));

vi.mock("next/navigation", () => ({ useParams: () => mocks.params, usePathname: () => "/" }));

import SharedPlaylistRoute from "../../../src/routes/_client/SharedPlaylistRoute";
import { bodyText, cleanup, flush, jsonResponse, mount } from "../../helpers/dom";

const PLAYLIST = { id: "pl_abc", name: "Finals to rewatch", videoIds: ["v1"], isPublic: false, ownerName: "Sam" };

let fetchSpy: ReturnType<typeof vi.fn>;

function answer(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  fetchSpy = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => handler(String(input), init));
  vi.stubGlobal("fetch", fetchSpy);
}

beforeEach(() => {
  mocks.params = { id: "pl_abc" };
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("SharedPlaylistRoute", () => {
  it("shows the owner their private playlist from the API", async () => {
    answer((url) =>
      url.startsWith("/api/video-playlists/")
        ? jsonResponse({ playlist: PLAYLIST, viewer: { signedIn: true, isOwner: true } })
        : jsonResponse({ videos: [{ id: "v1", title: "Yale finals" }] }),
    );
    mount(<SharedPlaylistRoute />);
    expect(bodyText()).toContain("Loading playlist…");
    await flush();
    expect(fetchSpy).toHaveBeenCalledWith("/api/video-playlists/pl_abc", { credentials: "include" });
    const text = bodyText();
    expect(text).toContain("Finals to rewatch");
    expect(text).toContain("This playlist is private.");
    expect(text).toContain("Open in My Playlists");
    expect(document.querySelector('a[href="/videos/watch/v1"]')?.textContent).toContain("Yale finals");
  });

  it("says not found for a missing or someone else's private playlist", async () => {
    answer(() => jsonResponse({ error: "No such playlist." }, 404));
    mount(<SharedPlaylistRoute />);
    await flush();
    expect(bodyText()).toContain("Playlist not found");
    expect(bodyText()).toContain("If it is yours, sign in to see it.");
  });

  it("doesn't call the API for an id it can't know", async () => {
    answer(() => jsonResponse({}));
    mocks.params = { id: "not-a-playlist" };
    mount(<SharedPlaylistRoute />);
    await flush();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(bodyText()).toContain("Playlist not found");
  });

  it("says when the playlist couldn't load", async () => {
    answer(() => {
      throw new TypeError("offline");
    });
    mount(<SharedPlaylistRoute />);
    await flush();
    expect(document.querySelector('[role="alert"]')?.textContent).toContain("Couldn’t load this playlist.");
  });
});
