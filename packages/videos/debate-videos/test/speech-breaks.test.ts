/**
 * @fileoverview The quiet breaks between a round's speeches, and when the
 * watch page's "Skip breaks" jumps over one.
 */

import { describe, expect, it } from "vite-plus/test";
import type { RoundSpeech } from "../src/lib/round-speeches";
import {
  BREAK_LEAD_IN_SECONDS,
  breakSkipTarget,
  firstSpeechStart,
  leadInSkipTarget,
  preferredSpeechStart,
  speechBreaks,
} from "../src/lib/speech-breaks";

function speech(key: string, startSeconds: number | null, endSeconds: number | null = null, isSpeech = true): RoundSpeech {
  return { key, label: key, heading: key, side: "aff", isSpeech, startSeconds, endSeconds, parts: {} };
}

const cue = (start: number, duration = 3) => ({ start, duration });

describe("speechBreaks", () => {
  it("uses a detected speech end", () => {
    expect(speechBreaks([speech("1AC", 0, 480), speech("1NC", 600)], [])).toEqual([{ start: 480, end: 600 }]);
  });

  it("ends a speech with its last caption when it has no end", () => {
    const cues = [cue(5), cue(200), cue(470, 5), cue(610)];
    expect(speechBreaks([speech("1AC", 0), speech("1NC", 600)], cues)).toEqual([{ start: 475, end: 600 }]);
  });

  it("ignores gaps shorter than the minimum", () => {
    expect(speechBreaks([speech("1AC", 0, 595), speech("1NC", 600)], [])).toEqual([]);
  });

  it("finds no break without an end or captions", () => {
    expect(speechBreaks([speech("1AC", 0), speech("1NC", 600)], null)).toEqual([]);
  });

  it("orders speeches by start and skips untimed ones and the decision", () => {
    const breaks = speechBreaks(
      [speech("1NC", 600, 900), speech("1AC", 0, 480), speech("CX", null), speech("Decision", 1000, null, false)],
      [],
    );
    expect(breaks).toEqual([{ start: 480, end: 600 }]);
  });
});

describe("breakSkipTarget", () => {
  const breaks = [{ start: 480, end: 600 }];

  it("jumps when playback runs into a break", () => {
    expect(breakSkipTarget(breaks, 479.6, 480.2)).toBe(600 - BREAK_LEAD_IN_SECONDS);
  });

  it("leaves a reader who sought into the break alone", () => {
    expect(breakSkipTarget(breaks, 120, 540)).toBeNull();
    expect(breakSkipTarget(breaks, 540, 540.5)).toBeNull();
  });

  it("does nothing outside a break or on a backwards seek", () => {
    expect(breakSkipTarget(breaks, 300, 300.5)).toBeNull();
    expect(breakSkipTarget(breaks, 700, 481)).toBeNull();
  });
});

describe("starting a round at its preferred speech", () => {
  it("finds the earliest timed speech", () => {
    expect(firstSpeechStart([speech("1AC", 95), speech("CX", 600), speech("1NC", null)])).toBe(95);
    expect(firstSpeechStart([speech("1AC", null), speech("1NC", 540)])).toBe(540);
    expect(firstSpeechStart([speech("1AC", null)])).toBeNull();
    // A round that already starts at 0:00 has nothing to skip.
    expect(firstSpeechStart([speech("1AC", 0)])).toBeNull();
  });

  it("picks first, last, 2nd-to-last, or 3rd-to-last among timed speeches", () => {
    const round = [
      speech("1AC", 95),
      speech("1NC", 600),
      speech("2AC", 1200),
      speech("2NC", 1800),
      speech("1AR", 2400),
      speech("2NR", 3000),
      speech("2AR", 3600),
    ];
    expect(preferredSpeechStart(round, "first")).toBe(95);
    expect(preferredSpeechStart(round, "last")).toBe(3600);
    expect(preferredSpeechStart(round, "second-last")).toBe(3000);
    expect(preferredSpeechStart(round, "third-last")).toBe(2400);
  });

  it("falls back toward the start when fewer speeches are timed", () => {
    const short = [speech("1AC", 95), speech("1NC", 600)];
    expect(preferredSpeechStart(short, "third-last")).toBe(95);
    expect(preferredSpeechStart(short, "second-last")).toBe(95);
    expect(preferredSpeechStart([speech("2AR", 3600)], "last")).toBe(3600);
    expect(preferredSpeechStart([speech("1AC", null)], "last")).toBeNull();
  });

  it("ignores non-speech sections when picking last speeches", () => {
    expect(
      preferredSpeechStart(
        [speech("1AC", 95), speech("2AR", 3600), speech("Decision", 4000, null, false)],
        "last",
      ),
    ).toBe(3600);
  });

  it("jumps from before the preferred speech, and not once it is there", () => {
    expect(leadInSkipTarget(95, 0)).toBe(95);
    expect(leadInSkipTarget(95, 40)).toBe(95);
    expect(leadInSkipTarget(95, 95 - BREAK_LEAD_IN_SECONDS)).toBeNull();
    expect(leadInSkipTarget(95, 300)).toBeNull();
    expect(leadInSkipTarget(null, 0)).toBeNull();
    expect(leadInSkipTarget(3600, 0)).toBe(3600);
  });
});
