// @vitest-environment jsdom
/**
 * @fileoverview Edge cases for the speech clip helpers: comparing sources,
 * odd timestamps and links, very long captions, and unreadable or hostile
 * saved clips.
 */

import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import {
  buildSpokenBlocks,
  loadSpeechMediaClip,
  parseTimestamp,
  parseYouTubeInput,
  sameMediaSource,
  saveSpeechMediaClip,
  scheduleSpeechSegments,
  speechSegmentKeys,
  suggestSpeechSegments,
  type CaptionSnippet,
} from "../src/recorder/youtube-speech-segments";

const ID = "dQw4w9WgXcQ";

describe("sameMediaSource", () => {
  it("matches the same video or the same audio file only", () => {
    const yt = { kind: "youtube", videoId: ID } as const;
    const audio = { kind: "audio", url: "https://x/a.mp3" } as const;
    expect(sameMediaSource(yt, { kind: "youtube", videoId: ID })).toBe(true);
    expect(sameMediaSource(yt, { kind: "youtube", videoId: "aaaaaaaaaaa" })).toBe(false);
    expect(sameMediaSource(audio, { kind: "audio", url: "https://x/a.mp3" })).toBe(true);
    expect(sameMediaSource(audio, { kind: "audio", url: "https://x/b.mp3" })).toBe(false);
    expect(sameMediaSource(yt, audio)).toBe(false);
    expect(sameMediaSource(null, yt)).toBe(false);
    expect(sameMediaSource(yt, undefined)).toBe(false);
  });
});

describe("parseTimestamp edge cases", () => {
  it.each([
    ["1h2m3s", 3723],
    ["90s", 90],
    ["2m", 120],
    ["1.5s", 1.5],
    ["1:02:03", 3723],
    ["62:03", 3723],
    ["75", 75],
    ["  1:30  ", 90],
    ["1:30.5", 90.5],
  ])("reads %s as %d seconds", (input, seconds) => {
    expect(parseTimestamp(input)).toBe(seconds);
  });

  it.each(["", "   ", "abc", "1:2:3:4", "1::3", "-5", "1m2", "h", "1:xx"])("rejects %j", (input) => {
    expect(parseTimestamp(input)).toBeNull();
  });
});

describe("parseYouTubeInput edge cases", () => {
  it("accepts a bare id and links without a scheme, on mobile and music hosts", () => {
    expect(parseYouTubeInput(ID)).toEqual({ videoId: ID, start: null });
    expect(parseYouTubeInput(`youtube.com/watch?v=${ID}&t=1m5s`)).toEqual({ videoId: ID, start: 65 });
    expect(parseYouTubeInput(`https://m.youtube.com/watch?v=${ID}&start=90`)).toEqual({ videoId: ID, start: 90 });
    expect(parseYouTubeInput(`https://music.youtube.com/watch?v=${ID}`)?.videoId).toBe(ID);
    expect(parseYouTubeInput(`https://www.youtube-nocookie.com/embed/${ID}?t=30`)).toEqual({ videoId: ID, start: 30 });
    expect(parseYouTubeInput(`https://youtube.com/live/${ID}`)?.videoId).toBe(ID);
    expect(parseYouTubeInput(`https://youtu.be/${ID}?t=10`)).toEqual({ videoId: ID, start: 10 });
  });

  it("ignores an unreadable t= value", () => {
    expect(parseYouTubeInput(`https://youtu.be/${ID}?t=soon`)).toEqual({ videoId: ID, start: null });
  });

  it("rejects links that name no valid video", () => {
    expect(parseYouTubeInput("https://youtu.be/")).toBeNull();
    expect(parseYouTubeInput("https://youtube.com/watch")).toBeNull();
    expect(parseYouTubeInput("https://youtube.com/embed/")).toBeNull();
    expect(parseYouTubeInput("https://youtube.com/embed/short")).toBeNull();
    expect(parseYouTubeInput("https://youtube.com/watch?v=waytoolongvideoid")).toBeNull();
    expect(parseYouTubeInput("https://vimeo.com/123456789")).toBeNull();
    expect(parseYouTubeInput("http://")).toBeNull();
    expect(parseYouTubeInput("")).toBeNull();
  });
});

describe("speechSegmentKeys and scheduling", () => {
  it("numbers repeated names and names CX after the last real speech", () => {
    expect(speechSegmentKeys([{ name: "1AC" }, { name: "CX" }, { name: "1NC" }, { name: "GCX" }, { name: "1AC" }, { name: "CX" }])).toEqual([
      "1AC",
      "CX after 1AC",
      "1NC",
      "GCX after 1NC",
      "1AC (2)",
      "CX after 1AC (2)",
    ]);
  });

  it("leaves a leading cross-examination under its own name", () => {
    expect(speechSegmentKeys([{ name: "CX" }])).toEqual(["CX"]);
  });

  it("caps the gap between speeches at 90 seconds and handles a single speech", () => {
    const segments = scheduleSpeechSegments([{ name: "A", time: 1 }, { name: "B", time: 1 }], 0, 30);
    expect(segments[1].start - segments[0].end).toBe(90);
    const solo = scheduleSpeechSegments([{ name: "A", time: 2 }], 5, 4);
    expect(solo).toEqual([{ key: "A", name: "A", start: 5, end: 125, expectedSeconds: 120 }]);
    expect(scheduleSpeechSegments([], 0)).toEqual([]);
  });
});

describe("buildSpokenBlocks edge cases", () => {
  it("drops blank and non-finite captions, orders them, and keeps a longer earlier end", () => {
    const blocks = buildSpokenBlocks([
      { text: "later", start: 20, duration: 2 },
      { text: "  ", start: 1, duration: 1 },
      { text: "bad", start: Number.NaN, duration: 1 },
      { text: "long", start: 0, duration: 10 },
      { text: "inside", start: 2, duration: 1 },
      { text: "negative", start: 11, duration: -5 },
    ]);
    expect(blocks).toEqual([
      { start: 0, end: 11, text: "long inside negative" },
      { start: 20, end: 22, text: "later" },
    ]);
  });
});

describe("suggestSpeechSegments edge cases", () => {
  it("has no suggestion without speeches or captions", () => {
    expect(suggestSpeechSegments([{ text: "hi", start: 0, duration: 1 }], [])).toBeNull();
    expect(suggestSpeechSegments([], [{ name: "1AC", time: 1 }])).toBeNull();
  });

  it("places speeches with no set length without penalising their length", () => {
    const snippets: CaptionSnippet[] = [
      { text: "one", start: 0, duration: 30 },
      { text: "two", start: 60, duration: 30 },
    ];
    const segments = suggestSpeechSegments(snippets, [{ name: "A", time: 0 }, { name: "B", time: 0 }]);
    expect(segments).toEqual([
      { key: "A", name: "A", start: 0, end: 30, expectedSeconds: 0 },
      { key: "B", name: "B", start: 60, end: 90, expectedSeconds: 0 },
    ]);
  });

  it("widens the silence threshold for a very long caption track until it fits", () => {
    const snippets: CaptionSnippet[] = [];
    // Four stretches of 100 captions 4s apart (each its own block at the default 3s gap), 60s apart.
    for (let group = 0; group < 4; group++) {
      for (let i = 0; i < 100; i++) {
        snippets.push({ text: `g${group} w${i}`, start: group * 1000 + i * 4, duration: 2 });
      }
    }
    const segments = suggestSpeechSegments(snippets, [
      { name: "1AC", time: 7 },
      { name: "1NC", time: 7 },
      { name: "2AC", time: 7 },
      { name: "2NC", time: 7 },
    ]);
    expect(segments).toHaveLength(4);
    expect(segments!.map((s) => Math.floor(s.start / 1000))).toEqual([0, 1, 2, 3]);
  });
});

describe("saved speech clips", () => {
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });
  const KEY = "debate-youtube-speech-1AC";

  it("loads nothing for a missing, corrupt or malformed clip", () => {
    expect(loadSpeechMediaClip("1AC")).toBeNull();
    localStorage.setItem(KEY, "{corrupt");
    expect(loadSpeechMediaClip("1AC")).toBeNull();
    for (const clip of [
      { source: { kind: "youtube", videoId: "short" }, start: 0, end: 5 },
      { source: { kind: "audio", url: "" }, start: 0, end: 5 },
      { source: { kind: "video", url: "x" }, start: 0, end: 5 },
      { source: null, start: 0, end: 5 },
      { source: { kind: "audio", url: "https://x/a.mp3" }, start: "0", end: 5 },
      { source: { kind: "audio", url: "https://x/a.mp3" }, start: 0, end: null },
    ]) {
      localStorage.setItem(KEY, JSON.stringify(clip));
      expect(loadSpeechMediaClip("1AC")).toBeNull();
    }
    localStorage.setItem(KEY, "null");
    expect(loadSpeechMediaClip("1AC")).toBeNull();
  });

  it("announces a save or a clear with the speech key", () => {
    const saved = vi.fn();
    window.addEventListener("debate-speech-clip-saved", saved);
    saveSpeechMediaClip("1AC", { source: { kind: "audio", url: "https://x/a.mp3" }, title: "round.mp3", start: 1, end: 2 });
    expect(JSON.parse(localStorage.getItem(KEY)!)).toMatchObject({ title: "round.mp3", start: 1, end: 2 });
    expect(typeof JSON.parse(localStorage.getItem(KEY)!).savedAt).toBe("string");
    saveSpeechMediaClip("1AC", null);
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(saved).toHaveBeenCalledTimes(2);
    expect((saved.mock.calls[1][0] as CustomEvent).detail).toEqual({ speechKey: "1AC" });
    window.removeEventListener("debate-speech-clip-saved", saved);
  });

  it("doesn't throw when storage is blocked", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(() => saveSpeechMediaClip("1AC", { source: { kind: "audio", url: "u" }, start: 0, end: 1 })).not.toThrow();
    expect(loadSpeechMediaClip("1AC")).toBeNull();
  });
});
