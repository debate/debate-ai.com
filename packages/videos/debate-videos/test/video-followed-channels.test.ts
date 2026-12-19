/**
 * @fileoverview Followed video channels: id slug, limit, follow/unfollow, and
 * how selecting one drives the My Playlists feed.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  CHANNEL_FOLLOW_LIMIT_MESSAGE,
  MAX_FOLLOWED_CHANNELS,
  VIDEO_FOLLOWED_CHANNELS_KEY,
  channelFollowId,
  followChannel,
  isAtChannelFollowLimit,
  isChannelFollowed,
  listFollowedChannels,
  normalizeFollowedChannels,
  setChannelFollowed,
  unfollowChannel,
} from "../src/state/videoFollowedChannels";
import {
  resolvePlaylistFeed,
  resolvePlaylistSelection,
} from "../src/state/videoPlaylists";
import { resetSignInPrompts, subscribeToSignInPrompts } from "@debate-ai/research-evidence/src/account-sync/sign-in-prompt";
import { setToolRecordSyncEnabled } from "@debate-ai/research-evidence/src/account-sync/tool-record-mirror";

const AT = () => new Date("2026-03-01T12:00:00.000Z");

function installLocalStorage(): void {
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
    clear: () => store.clear(),
  });
}

beforeEach(() => {
  installLocalStorage();
  vi.stubGlobal("window", undefined);
  vi.stubGlobal("StorageEvent", undefined);
  resetSignInPrompts();
  subscribeToSignInPrompts(() => {});
});

afterEach(() => {
  setToolRecordSyncEnabled(false);
  resetSignInPrompts();
  vi.unstubAllGlobals();
});

describe("channelFollowId", () => {
  it("slugs the display name under a ch_ prefix", () => {
    expect(channelFollowId("  Victory Briefs  ")).toBe("ch_victory-briefs");
    expect(channelFollowId("A & B!!!")).toBe("ch_a-b");
  });
});

describe("follow / unfollow", () => {
  it("follows a channel and lists it", () => {
    const result = followChannel("Victory Briefs", AT);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.channel).toMatchObject({
      id: "ch_victory-briefs",
      name: "Victory Briefs",
      followedAt: "2026-03-01T12:00:00.000Z",
    });
    expect(listFollowedChannels()).toEqual([result.channel]);
    expect(isChannelFollowed("victory briefs")).toBe(true);
  });

  it("is idempotent for the same channel", () => {
    followChannel("Victory Briefs", AT);
    const again = followChannel("Victory Briefs", AT);
    expect(again.ok && again.changed).toBe(false);
    expect(listFollowedChannels()).toHaveLength(1);
  });

  it("unfollows by id or name", () => {
    followChannel("Victory Briefs", AT);
    expect(unfollowChannel("ch_victory-briefs").ok).toBe(true);
    expect(listFollowedChannels()).toEqual([]);
    followChannel("Victory Briefs", AT);
    expect(setChannelFollowed("Victory Briefs", false).ok).toBe(true);
    expect(isChannelFollowed("Victory Briefs")).toBe(false);
  });

  it("blocks follows past the limit", () => {
    for (let i = 0; i < MAX_FOLLOWED_CHANNELS; i++) {
      const result = followChannel(`Channel ${i}`, AT);
      expect(result.ok).toBe(true);
    }
    expect(isAtChannelFollowLimit()).toBe(true);
    const blocked = followChannel("One more", AT);
    expect(blocked).toEqual({ ok: false, error: CHANNEL_FOLLOW_LIMIT_MESSAGE });
  });

  it("normalizes junk and keeps the last id copy", () => {
    expect(
      normalizeFollowedChannels([
        null,
        { id: "ch_a", name: "  Alpha  ", followedAt: "2026-01-01T00:00:00.000Z" },
        { name: "Beta" },
        { id: "ch_a", name: "Alpha Two", followedAt: "2026-02-01T00:00:00.000Z" },
        { id: "nope", name: "" },
      ]),
    ).toEqual([
      { id: "ch_beta", name: "Beta", followedAt: expect.any(String) },
      { id: "ch_a", name: "Alpha Two", followedAt: "2026-02-01T00:00:00.000Z" },
    ]);
  });

  it("writes the sync collection key", () => {
    followChannel("Victory Briefs", AT);
    const raw = localStorage.getItem(VIDEO_FOLLOWED_CHANNELS_KEY);
    expect(raw).toContain("Victory Briefs");
  });
});

describe("playlist selection for followed channels", () => {
  it("resolves a followed channel and feeds an exact channel filter", () => {
    const followed = followChannel("Victory Briefs", AT);
    expect(followed.ok).toBe(true);
    if (!followed.ok) return;
    const selection = resolvePlaylistSelection(
      followed.channel.id,
      [],
      followed.channels,
    );
    expect(selection).toMatchObject({
      kind: "channel",
      id: "ch_victory-briefs",
      name: "Victory Briefs",
    });
    expect(resolvePlaylistFeed(selection, [])).toEqual({
      ids: null,
      query: { channel: "Victory Briefs" },
      limit: null,
    });
  });
});
