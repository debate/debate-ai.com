/**
 * @fileoverview React access to library results preferences (hidden styles).
 *
 * @module hooks/useVideoResultsPreferences
 */

import { useCallback, useSyncExternalStore } from "react";
import type { DebateStyle } from "../types/videos";
import {
  DEFAULT_VIDEO_RESULTS_PREFERENCES,
  readVideoResultsPreferences,
  resetVideoResultsPreferences,
  setStyleHidden,
  subscribeToVideoResultsPreferences,
  type VideoResultsPreferences,
} from "../state/videoResultsPreferences";

const DEFAULT: Required<VideoResultsPreferences> = { ...DEFAULT_VIDEO_RESULTS_PREFERENCES };

/** Current results preferences, live across tabs. */
export function useVideoResultsPreferences(): {
  preferences: Required<VideoResultsPreferences>;
  hiddenStyles: Set<DebateStyle>;
  setHidden: (style: DebateStyle, hidden: boolean) => void;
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
  const reset = useCallback(() => {
    resetVideoResultsPreferences();
  }, []);
  // Derive the Set in the hook body from the stable preferences snapshot —
  // do not allocate a fresh Set inside useSyncExternalStore's getSnapshot.
  const hiddenStyles = new Set(preferences.hiddenStyles);
  return {
    preferences,
    hiddenStyles,
    setHidden,
    reset,
  };
}
