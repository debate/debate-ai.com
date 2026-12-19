// @vitest-environment jsdom
/**
 * @fileoverview Dismissed result New badges and the shared clear-id set.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  VIDEO_CLEARED_NEW_KEY,
  clearAllNewBadgeDismissals,
  clearNewBadgeForVideo,
  clearNewBadgesForVideos,
  clearedNewVideoIds,
  idsClearingNewBadges,
  listClearedNewVideos,
  restoreNewBadgeForVideo,
} from "../src/state/videoNewBadgeDismissals";
import {
  clearWatchHistory,
  recordWatchProgress,
  resetWatchHistoryCache,
} from "../src/state/videoWatchHistory";
import { collectClearableNewVideoIds } from "../src/components/videos/search/LibraryResultsControls";
import { resetVideoIndexForTests } from "../src/state/videoIndexCache";
import {
  DEFAULT_VIDEO_RESULTS_PREFERENCES,
  VIDEO_RESULTS_PREFERENCES_KEY,
  markAllNewBadgesSeen,
  readVideoResultsPreferences,
  resetVideoResultsPreferences,
  setLectureCategoryHidden,
  setStyleHidden,
  writeVideoResultsPreferences,
} from "../src/state/videoResultsPreferences";
import { isRecentlyPublished, publishedMsForDate, NEW_VIDEO_WINDOW_MS } from "../src/data/video-rows";

vi.mock("@debate-ai/research-evidence/src/account-sync/tool-record-mirror", () => ({
  mirrorToolRecordSave: vi.fn(),
  mirrorToolRecordDelete: vi.fn(),
  mirrorToolRecordsClear: vi.fn(),
}));
vi.mock("@debate-ai/research-evidence/src/account-sync/sign-in-prompt", () => ({
  requireSignIn: vi.fn(),
}));

beforeEach(() => {
  localStorage.clear();
  clearWatchHistory();
  resetWatchHistoryCache();
  resetVideoIndexForTests();
  resetVideoResultsPreferences();
});

afterEach(() => {
  localStorage.clear();
});

describe("videoNewBadgeDismissals", () => {
  it("stores a dismissed video id", () => {
    const at = () => new Date("2026-12-12T12:00:00.000Z");
    expect(clearNewBadgeForVideo("abc", at)).toEqual([
      { videoId: "abc", clearedAt: "2026-12-12T12:00:00.000Z" },
    ]);
    expect(listClearedNewVideos()).toHaveLength(1);
    expect(clearedNewVideoIds().has("abc")).toBe(true);
    expect(localStorage.getItem(VIDEO_CLEARED_NEW_KEY)).toContain("abc");
  });

  it("is idempotent for the same id", () => {
    clearNewBadgeForVideo("abc");
    clearNewBadgeForVideo("abc");
    expect(listClearedNewVideos()).toHaveLength(1);
  });

  it("clears many ids at once", () => {
    clearNewBadgesForVideos(["a", "b", "a", ""]);
    expect([...clearedNewVideoIds()].sort()).toEqual(["a", "b"]);
  });

  it("restores and clears all", () => {
    clearNewBadgesForVideos(["a", "b"]);
    restoreNewBadgeForVideo("a");
    expect([...clearedNewVideoIds()]).toEqual(["b"]);
    clearAllNewBadgeDismissals();
    expect(listClearedNewVideos()).toEqual([]);
  });

  it("unions dismissed ids with watched ids for category clears", () => {
    clearNewBadgeForVideo("dismissed");
    recordWatchProgress({
      videoId: "watched",
      positionSeconds: 120,
      durationSeconds: 600,
    });
    const ids = idsClearingNewBadges();
    expect(ids.has("dismissed")).toBe(true);
    expect(ids.has("watched")).toBe(true);
    expect(ids.has("other")).toBe(false);
  });
});

describe("videoResultsPreferences", () => {
  it("defaults to no hidden styles and no seen-through watermark", () => {
    expect(readVideoResultsPreferences()).toEqual(DEFAULT_VIDEO_RESULTS_PREFERENCES);
  });

  it("hides and restores styles without dropping the Clear-all watermark", () => {
    markAllNewBadgesSeen(1_700_000_000_000);
    setStyleHidden(2, true);
    setStyleHidden(3, true);
    expect(readVideoResultsPreferences().hiddenStyles).toEqual([2, 3]);
    expect(readVideoResultsPreferences().newBadgesSeenThroughMs).toBe(1_700_000_000_000);
    expect(localStorage.getItem(VIDEO_RESULTS_PREFERENCES_KEY)).toContain("2");
    setStyleHidden(2, false);
    expect(readVideoResultsPreferences().hiddenStyles).toEqual([3]);
    expect(readVideoResultsPreferences().newBadgesSeenThroughMs).toBe(1_700_000_000_000);
    resetVideoResultsPreferences();
    expect(readVideoResultsPreferences().hiddenStyles).toEqual([]);
    expect(readVideoResultsPreferences().newBadgesSeenThroughMs).toBe(0);
  });

  it("hides and restores lecture categories without dropping styles or the watermark", () => {
    markAllNewBadgesSeen(1_700_000_000_000);
    setStyleHidden(2, true);
    setLectureCategoryHidden("topic_lectures", true);
    setLectureCategoryHidden("critique___critical_theory", true);
    expect(readVideoResultsPreferences().hiddenStyles).toEqual([2]);
    expect(readVideoResultsPreferences().hiddenLectureCategories).toEqual([
      "topic_lectures",
      "critique___critical_theory",
    ]);
    expect(readVideoResultsPreferences().newBadgesSeenThroughMs).toBe(1_700_000_000_000);
    setLectureCategoryHidden("topic_lectures", false);
    expect(readVideoResultsPreferences().hiddenLectureCategories).toEqual([
      "critique___critical_theory",
    ]);
    resetVideoResultsPreferences();
    expect(readVideoResultsPreferences().hiddenLectureCategories).toEqual([]);
  });

  it("drops unknown styles on write", () => {
    writeVideoResultsPreferences({ hiddenStyles: [2, 99 as never, 3] });
    expect(readVideoResultsPreferences().hiddenStyles).toEqual([2, 3]);
  });

  it("drops unknown lecture category keys on write", () => {
    writeVideoResultsPreferences({
      hiddenLectureCategories: ["topic_lectures", "not_a_real_shelf", "demo_debates"],
    });
    expect(readVideoResultsPreferences().hiddenLectureCategories).toEqual([
      "topic_lectures",
      "demo_debates",
    ]);
  });
});

describe("collectClearableNewVideoIds", () => {
  it("falls back to visible ids when the index is empty", () => {
    expect(collectClearableNewVideoIds(["x", "y", "x"])).toEqual(["x", "y"]);
  });
});

describe("isRecentlyPublished for result badges", () => {
  it("matches the 14-day window", () => {
    const now = publishedMsForDate("2026-12-12");
    expect(NEW_VIDEO_WINDOW_MS).toBe(14 * 24 * 60 * 60 * 1000);
    expect(isRecentlyPublished(now - NEW_VIDEO_WINDOW_MS + 1000, now)).toBe(true);
    expect(isRecentlyPublished(now - NEW_VIDEO_WINDOW_MS - 1000, now)).toBe(false);
  });
});
