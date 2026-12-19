/**
 * @fileoverview Codec for library results preferences (hidden styles).
 */

import { describe, expect, it } from "vite-plus/test";
import {
  VIDEO_RESULTS_PREFERENCES_RECORD_ID,
  decodeVideoResultsPreferences,
  encodeVideoResultsPreferences,
  mergeVideoResultsPreferences,
} from "../../src/account-sync/video-results-preferences-codec";

describe("video-results-preferences-codec", () => {
  it("decodes a preferences object into one record", () => {
    expect(decodeVideoResultsPreferences({ hiddenStyles: [2, 99, 3] })).toEqual([
      { id: VIDEO_RESULTS_PREFERENCES_RECORD_ID, hiddenStyles: [2, 3] },
    ]);
    expect(
      decodeVideoResultsPreferences({
        hiddenLectureCategories: ["topic_lectures", "Nope!", "demo_debates"],
      }),
    ).toEqual([
      {
        id: VIDEO_RESULTS_PREFERENCES_RECORD_ID,
        hiddenLectureCategories: ["topic_lectures", "demo_debates"],
      },
    ]);
    expect(decodeVideoResultsPreferences({ newBadgesSeenThroughMs: 1_700_000_000_000 })).toEqual([
      { id: VIDEO_RESULTS_PREFERENCES_RECORD_ID, newBadgesSeenThroughMs: 1_700_000_000_000 },
    ]);
    expect(decodeVideoResultsPreferences({})).toEqual([]);
  });

  it("encodes records back to the storage object", () => {
    expect(
      encodeVideoResultsPreferences([
        { id: VIDEO_RESULTS_PREFERENCES_RECORD_ID, hiddenStyles: [1, 4] },
      ]),
    ).toEqual({ hiddenStyles: [1, 4] });
    expect(
      encodeVideoResultsPreferences([
        {
          id: VIDEO_RESULTS_PREFERENCES_RECORD_ID,
          hiddenStyles: [2],
          hiddenLectureCategories: ["theory"],
          newBadgesSeenThroughMs: 99,
        },
      ]),
    ).toEqual({
      hiddenStyles: [2],
      hiddenLectureCategories: ["theory"],
      newBadgesSeenThroughMs: 99,
    });
    expect(encodeVideoResultsPreferences([])).toBeNull();
  });

  it("merges preferring the remote hide set and the furthest seen-through", () => {
    expect(
      mergeVideoResultsPreferences({ hiddenStyles: [2] }, { hiddenStyles: [3] }),
    ).toEqual({ id: VIDEO_RESULTS_PREFERENCES_RECORD_ID, hiddenStyles: [3] });
    expect(
      mergeVideoResultsPreferences(
        { hiddenLectureCategories: ["topic_lectures"] },
        { hiddenLectureCategories: ["demo_debates"] },
      ),
    ).toEqual({
      id: VIDEO_RESULTS_PREFERENCES_RECORD_ID,
      hiddenLectureCategories: ["demo_debates"],
    });
    expect(
      mergeVideoResultsPreferences(
        { newBadgesSeenThroughMs: 100 },
        { newBadgesSeenThroughMs: 50, hiddenStyles: [1] },
      ),
    ).toEqual({
      id: VIDEO_RESULTS_PREFERENCES_RECORD_ID,
      hiddenStyles: [1],
      newBadgesSeenThroughMs: 100,
    });
  });
});
