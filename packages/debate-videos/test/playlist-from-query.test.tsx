// @vitest-environment jsdom
/**
 * @fileoverview `/videos/favorites?playlist=<id>` — the link that opens one
 * playlist on My Playlists, private ones included. Pins how a query value
 * resolves to a playlist and that the page applies it on My Playlists, waits
 * for a playlist that has not synced to this device yet, and writes later
 * dropdown picks back into the URL so a reload restores them.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  FAVORITES_PLAYLIST_ID,
  PLAYLIST_QUERY_PARAM,
  playlistIdFromQuery,
  videoPlaylistLibraryPath,
  type VideoPlaylist,
} from "../src/state/videoPlaylists";
import { PREMADE_PLAYLISTS } from "../src/data/premade-playlists";
import { usePlaylistFromQuery, type PlaylistFromQueryOptions } from "../src/hooks/usePlaylistFromQuery";
import { mount, type Mounted } from "./helpers/mount";

const EPOCH = new Date(0).toISOString();

function playlist(id: string, name = id): VideoPlaylist {
  return { id, name, videoIds: [], createdAt: EPOCH, updatedAt: EPOCH };
}

const MINE = [playlist("pl_private", "Aff cases"), playlist("pl/odd id&x", "Odd")];
const PREMADE_ID = PREMADE_PLAYLISTS[0]!.id;

describe("videoPlaylistLibraryPath", () => {
  it("links My Playlists with the playlist in the query", () => {
    expect(videoPlaylistLibraryPath("pl_private")).toBe(`/videos/favorites?${PLAYLIST_QUERY_PARAM}=pl_private`);
  });

  it("encodes ids so they round-trip through URLSearchParams", () => {
    const path = videoPlaylistLibraryPath("pl/odd id&x");
    expect(path).toBe("/videos/favorites?playlist=pl%2Fodd%20id%26x");
    const raw = new URL(path, "https://example.test").searchParams.get(PLAYLIST_QUERY_PARAM);
    expect(playlistIdFromQuery(raw, MINE)).toBe("pl/odd id&x");
  });
});

describe("playlistIdFromQuery", () => {
  it("resolves the user's own playlist, a pre-made one and Favorites", () => {
    expect(playlistIdFromQuery("pl_private", MINE)).toBe("pl_private");
    expect(playlistIdFromQuery(PREMADE_ID, [])).toBe(PREMADE_ID);
    expect(playlistIdFromQuery(FAVORITES_PLAYLIST_ID, [])).toBe(FAVORITES_PLAYLIST_ID);
  });

  it("trims surrounding whitespace", () => {
    expect(playlistIdFromQuery("  pl_private ", MINE)).toBe("pl_private");
  });

  it("returns null rather than falling back to Favorites for an unknown id", () => {
    expect(playlistIdFromQuery("pl_elsewhere", MINE)).toBeNull();
  });

  it("returns null for a missing, blank or oversized value", () => {
    expect(playlistIdFromQuery(null, MINE)).toBeNull();
    expect(playlistIdFromQuery(undefined, MINE)).toBeNull();
    expect(playlistIdFromQuery("   ", MINE)).toBeNull();
    expect(playlistIdFromQuery("x".repeat(201), [playlist("x".repeat(201))])).toBeNull();
  });
});

describe("usePlaylistFromQuery", () => {
  let mounted: Mounted | null = null;

  afterEach(async () => {
    await mounted?.unmount();
    mounted = null;
  });

  function Probe(props: PlaylistFromQueryOptions) {
    usePlaylistFromQuery(props);
    return null;
  }

  function options(overrides: Partial<PlaylistFromQueryOptions> = {}): PlaylistFromQueryOptions {
    return {
      raw: "pl_private",
      enabled: true,
      selectedId: FAVORITES_PLAYLIST_ID,
      userPlaylists: MINE,
      select: vi.fn(),
      writeUrl: vi.fn(),
      ...overrides,
    };
  }

  it("selects the linked playlist and leaves the URL alone when it already matches after select", async () => {
    const opts = options();
    mounted = await mount(<Probe {...opts} />);
    expect(opts.select).toHaveBeenCalledExactlyOnceWith("pl_private");
    expect(opts.writeUrl).not.toHaveBeenCalled();
  });

  it("does not rewrite the URL when the linked playlist is already selected", async () => {
    const opts = options({ selectedId: "pl_private" });
    mounted = await mount(<Probe {...opts} />);
    expect(opts.select).not.toHaveBeenCalled();
    expect(opts.writeUrl).not.toHaveBeenCalled();
  });

  it("applies a link once, so later re-renders leave the user's pick alone until it changes", async () => {
    const opts = options();
    mounted = await mount(<Probe {...opts} />);
    await mounted.rerender(<Probe {...opts} userPlaylists={[...MINE]} />);
    expect(opts.select).toHaveBeenCalledOnce();
  });

  it("does nothing off My Playlists, then applies once the page becomes My Playlists", async () => {
    const opts = options({ enabled: false });
    mounted = await mount(<Probe {...opts} />);
    expect(opts.select).not.toHaveBeenCalled();
    await mounted.rerender(<Probe {...opts} enabled />);
    expect(opts.select).toHaveBeenCalledExactlyOnceWith("pl_private");
  });

  it("waits for a playlist that has not synced yet, and keeps the parameter meanwhile", async () => {
    const opts = options({ raw: "pl_new", userPlaylists: MINE });
    mounted = await mount(<Probe {...opts} />);
    expect(opts.select).not.toHaveBeenCalled();
    expect(opts.writeUrl).not.toHaveBeenCalled();

    await mounted.rerender(<Probe {...opts} userPlaylists={[...MINE, playlist("pl_new")]} />);
    expect(opts.select).toHaveBeenCalledExactlyOnceWith("pl_new");
    expect(opts.writeUrl).not.toHaveBeenCalled();
  });

  it("writes the current selection when the URL has no playlist parameter", async () => {
    const opts = options({ raw: null, selectedId: "pl_private" });
    mounted = await mount(<Probe {...opts} />);
    expect(opts.select).not.toHaveBeenCalled();
    expect(opts.writeUrl).toHaveBeenCalledExactlyOnceWith("pl_private");
  });

  it("writes a later dropdown pick into the URL after the link has been applied", async () => {
    const opts = options({ selectedId: "pl_private" });
    mounted = await mount(<Probe {...opts} />);
    expect(opts.writeUrl).not.toHaveBeenCalled();

    await mounted.rerender(<Probe {...opts} selectedId={PREMADE_ID} />);
    expect(opts.select).not.toHaveBeenCalled();
    expect(opts.writeUrl).toHaveBeenCalledExactlyOnceWith(PREMADE_ID);
  });

  it("applies a second, different link", async () => {
    const opts = options({ selectedId: "pl_private" });
    mounted = await mount(<Probe {...opts} />);
    await mounted.rerender(<Probe {...opts} raw={PREMADE_ID} />);
    expect(opts.select).toHaveBeenCalledExactlyOnceWith(PREMADE_ID);
  });
});
