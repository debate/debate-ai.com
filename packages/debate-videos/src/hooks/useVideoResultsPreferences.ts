/**
 * @fileoverview React access to library results preferences (hidden styles
 * and lecture categories).
 *
 * @module hooks/useVideoResultsPreferences
 */

import { useCallback, useSyncExternalStore } from "react";
import type { DebateStyle } from "../types/videos";
import {
  DEFAULT_VIDEO_RESULTS_PREFERENCES,
  readVideoResultsPreferences,
  resetVideoResultsPreferences,
  setLectureCategoryHidden,
  setStyleHidden,
  subscribeToVideoResultsPreferences,
  type VideoResultsPreferences,
} from "../state/videoResultsPreferences";

const DEFAULT: Required<VideoResultsPreferences> = { ...DEFAULT_VIDEO_RESULTS_PREFERENCES };

/** Current results preferences, live across tabs. */
export function useVideoResultsPreferences(): {
  preferences: Required<VideoResultsPreferences>;
  hiddenStyles: Set<DebateStyle>;
  hiddenLectureCategories: Set<string>;
  setHidden: (style: DebateStyle, hidden: boolean) => void;
  setLectureCategoryHidden: (categoryKey: string, hidden: boolean) => void;
  reset: () => void;
} {
  const preferences = useSyncExternalStore(
    subscribeToVideoResultsPreferences,
    readVideoResultsPreferences,
    () => DEFAULT,
  );
  const setHidden = useCallback((style: DebateStyle, hidden: boolean) => {
    setStyleHidden(style, hidden);
  }, []);
  const setLectureHidden = useCallback((categoryKey: string, hidden: boolean) => {
    setLectureCategoryHidden(categoryKey, hidden);
  }, []);
  const reset = useCallback(() => {
    resetVideoResultsPreferences();
  }, []);
  // Derive the Sets in the hook body from the stable preferences snapshot —
  // do not allocate a fresh Set inside useSyncExternalStore's getSnapshot.
  const hiddenStyles = new Set(preferences.hiddenStyles);
  const hiddenLectureCategories = new Set(preferences.hiddenLectureCategories);
  return {
    preferences,
    hiddenStyles,
    hiddenLectureCategories,
    setHidden,
    setLectureCategoryHidden: setLectureHidden,
    reset,
  };
}
