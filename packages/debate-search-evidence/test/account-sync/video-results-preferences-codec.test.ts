/**
 * @fileoverview Codec for library results preferences (hidden styles).
 */

import { describe, expect, it } from "vitest";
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
    expect(decodeVideoResultsPreferences({})).toEqual([]);
  });

  it("encodes records back to the storage object", () => {
    expect(
      encodeVideoResultsPreferences([
        { id: VIDEO_RESULTS_PREFERENCES_RECORD_ID, hiddenStyles: [1, 4] },
      ]),
    ).toEqual({ hiddenStyles: [1, 4] });
    expect(encodeVideoResultsPreferences([])).toBeNull();
  });

  it("merges preferring the remote hide set when present", () => {
    expect(
      mergeVideoResultsPreferences({ hiddenStyles: [2] }, { hiddenStyles: [3] }),
    ).toEqual({ id: VIDEO_RESULTS_PREFERENCES_RECORD_ID, hiddenStyles: [3] });
  });
});
