/**
 * @fileoverview Pure group-watch helpers: drafts, join codes, playback clock,
 * calendar grouping, and who may open a session.
 */
import { describe, expect, it } from "vite-plus/test";
import {
  buildGroupWatchOpenHref,
  canAccessGroupWatchSession,
  countSessionsByDate,
  expectedPlaybackPosition,
  newJoinCode,
  normalizeGroupWatchMessage,
  parseGroupWatchCreateDraft,
  parsePlaybackPatch,
  sessionsOnDate,
  shouldSeekToHost,
  type GroupWatchSession,
} from "../src/lib/group-watch";
import {
  YOUTUBE_EMBED_ORIGIN,
  groupWatchEmbedUrl,
  isYoutubePlayerMessage,
  parseYoutubeInfoMessage,
} from "../src/lib/youtube-watch-sync";

const VIDEO = "dQw4w9WgXcQ";

function session(overrides: Partial<GroupWatchSession> = {}): GroupWatchSession {
  return {
    id: "s1",
    hostUserId: "host",
    hostName: "Host",
    organizationId: "org-1",
    title: "Lecture night",
    videoId: VIDEO,
    videoTitle: "Intro lecture",
    videoKind: "lecture",
    status: "scheduled",
    scheduledDate: "2026-12-21",
    scheduledTime: "16:30",
    playing: false,
    positionSeconds: 0,
    playbackUpdatedAt: 1,
    createdAt: Date.UTC(2026, 11, 20),
    updatedAt: Date.UTC(2026, 11, 20),
    ...overrides,
  };
}

describe("parseGroupWatchCreateDraft", () => {
  it("accepts a live lecture session", () => {
    const result = parseGroupWatchCreateDraft({
      title: "  Squad lecture  ",
      videoId: VIDEO,
      videoTitle: "Intro",
      videoKind: "lecture",
      start: "now",
    });
    expect(result).toEqual({
      ok: true,
      draft: {
        title: "Squad lecture",
        videoId: VIDEO,
        videoTitle: "Intro",
        videoKind: "lecture",
        start: "now",
      },
    });
  });

  it("requires a calendar date when planning ahead", () => {
    expect(
      parseGroupWatchCreateDraft({
        title: "Round night",
        videoId: VIDEO,
        videoTitle: "Finals",
        videoKind: "round",
        start: "later",
      }).ok,
    ).toBe(false);
    const ok = parseGroupWatchCreateDraft({
      title: "Round night",
      videoId: VIDEO,
      videoTitle: "Finals",
      videoKind: "round",
      start: "later",
      scheduledDate: "2026-12-21",
      scheduledTime: "19:00",
    });
    expect(ok.ok).toBe(true);
  });

  it("rejects a non-YouTube id and an empty title", () => {
    expect(parseGroupWatchCreateDraft({ title: "", videoId: VIDEO, videoKind: "lecture" }).ok).toBe(false);
    expect(parseGroupWatchCreateDraft({ title: "X", videoId: "nope", videoKind: "lecture" }).ok).toBe(false);
  });
});

describe("playback sync", () => {
  it("advances a playing clock with wall time and leaves a pause still", () => {
    expect(expectedPlaybackPosition({ playing: true, positionSeconds: 10, playbackUpdatedAt: 1_000 }, 3_000)).toBe(12);
    expect(expectedPlaybackPosition({ playing: false, positionSeconds: 10, playbackUpdatedAt: 1_000 }, 3_000)).toBe(10);
  });

  it("seeks only when drift is past the threshold", () => {
    expect(shouldSeekToHost(10, 11)).toBe(false);
    expect(shouldSeekToHost(10, 12)).toBe(true);
  });

  it("accepts a host playback patch and rejects a negative time", () => {
    expect(parsePlaybackPatch({ playing: true, positionSeconds: 4.2 })).toEqual({
      ok: true,
      playing: true,
      positionSeconds: 4.2,
    });
    expect(parsePlaybackPatch({ playing: true, positionSeconds: -1 }).ok).toBe(false);
  });
});

describe("access and calendar", () => {
  it("lets the host, an org teammate, a joined member, or a join code in", () => {
    const row = session();
    expect(
      canAccessGroupWatchSession({
        session: row,
        userId: "host",
        sessionJoinCode: "ABC123",
      }),
    ).toBe(true);
    expect(
      canAccessGroupWatchSession({
        session: row,
        userId: "teammate",
        organizationMemberIds: new Set(["host", "teammate"]),
        sessionJoinCode: "ABC123",
      }),
    ).toBe(true);
    expect(
      canAccessGroupWatchSession({
        session: row,
        userId: "stranger",
        organizationMemberIds: new Set(["host"]),
        sessionJoinCode: "ABC123",
      }),
    ).toBe(false);
    expect(
      canAccessGroupWatchSession({
        session: row,
        userId: "stranger",
        joinCode: "abc123",
        sessionJoinCode: "ABC123",
      }),
    ).toBe(true);
  });

  it("groups planned sessions on their calendar day", () => {
    const planned = session();
    const live = session({ id: "s2", scheduledDate: null, createdAt: new Date(2026, 11, 20, 9).getTime() });
    expect(sessionsOnDate([planned, live], "2026-12-21").map((item) => item.id)).toEqual(["s1"]);
    expect(countSessionsByDate([planned, live])["2026-12-21"]).toBe(1);
  });

  it("builds a session href and a six-character join code", () => {
    expect(buildGroupWatchOpenHref("abc", "ZZ99YY")).toBe("/practice/watch/abc?code=ZZ99YY");
    expect(newJoinCode(() => 0.1)).toHaveLength(6);
  });

  it("trims discussion messages", () => {
    expect(normalizeGroupWatchMessage("  clash  ")).toBe("clash");
    expect(normalizeGroupWatchMessage("")).toBeNull();
  });
});

describe("youtube watch sync", () => {
  it("builds a follower embed without native controls", () => {
    expect(groupWatchEmbedUrl(VIDEO, { controls: false, origin: "https://debate-ai.com" })).toContain("controls=0");
    expect(groupWatchEmbedUrl(VIDEO, { controls: true })).toContain("controls=1");
  });

  it("reads currentTime from an infoDelivery message", () => {
    expect(parseYoutubeInfoMessage(JSON.stringify({ event: "infoDelivery", info: { currentTime: 12, playerState: 1 } }))).toEqual({
      currentTime: 12,
      playerState: 1,
    });
    expect(parseYoutubeInfoMessage("nope")).toBeNull();
  });

  it("embeds from the origin player messages are checked against", () => {
    expect(new URL(groupWatchEmbedUrl(VIDEO, { controls: true })).origin).toBe(YOUTUBE_EMBED_ORIGIN);
  });

  it("trusts only messages from the session iframe's window on the YouTube origin", () => {
    const player = {} as Window;
    const iframe = { contentWindow: player } as HTMLIFrameElement;
    expect(isYoutubePlayerMessage({ source: player, origin: YOUTUBE_EMBED_ORIGIN }, iframe)).toBe(true);
    expect(isYoutubePlayerMessage({ source: {} as Window, origin: YOUTUBE_EMBED_ORIGIN }, iframe)).toBe(false);
    expect(isYoutubePlayerMessage({ source: player, origin: "https://evil.example" }, iframe)).toBe(false);
    expect(isYoutubePlayerMessage({ source: player, origin: "https://www.youtube-nocookie.com" }, iframe)).toBe(false);
    expect(isYoutubePlayerMessage({ source: null, origin: YOUTUBE_EMBED_ORIGIN }, iframe)).toBe(false);
  });

  it("trusts nothing while the iframe or its window is missing", () => {
    const event = { source: null, origin: YOUTUBE_EMBED_ORIGIN };
    expect(isYoutubePlayerMessage(event, null)).toBe(false);
    expect(isYoutubePlayerMessage(event, { contentWindow: null } as HTMLIFrameElement)).toBe(false);
  });
});
