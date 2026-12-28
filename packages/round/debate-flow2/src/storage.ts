import { createBlankRound, repairRoundData } from "./model";
import { PREP_SECONDS } from "./speeches";
import type { RoundData, SavedProgress, SaveWarningKind, SheetTab } from "./types";

export const STORAGE_KEY_ROUND = "flow2-round-v1";
export const STORAGE_KEY_UNREADABLE_BACKUP = "flow2-round-v1-unreadable-backup";
export const STORAGE_KEY_REVISION = "flow2-round-v1-revision";
export const STORAGE_KEY_PROGRESS = "flow2-progress-v1";

export const DEFAULT_PROGRESS: SavedProgress = {
  step: 0,
  tab: "Pro",
  focus_mode: true,
  speech_secs: 240,
  pro_prep_secs: PREP_SECONDS,
  con_prep_secs: PREP_SECONDS,
};

export interface LoadedRoundState {
  round: RoundData;
  progress: SavedProgress;
  revision: number;
  warning: SaveWarningKind;
}

function getLocalStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readRevision(): number {
  const ls = getLocalStorage();
  if (!ls) return 0;
  try {
    const raw = ls.getItem(STORAGE_KEY_REVISION);
    const parsed = raw ? Number.parseInt(raw, 10) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

export function loadProgress(): SavedProgress {
  const ls = getLocalStorage();
  if (!ls) return { ...DEFAULT_PROGRESS };
  try {
    const raw = ls.getItem(STORAGE_KEY_PROGRESS);
    if (!raw) return { ...DEFAULT_PROGRESS };
    const parsed = JSON.parse(raw) as Partial<SavedProgress>;
    const tab: SheetTab =
      parsed.tab === "Con" || parsed.tab === "Both" ? parsed.tab : "Pro";
    return {
      step:
        typeof parsed.step === "number" && Number.isFinite(parsed.step)
          ? Math.max(0, Math.min(10, Math.floor(parsed.step)))
          : 0,
      tab,
      focus_mode: typeof parsed.focus_mode === "boolean" ? parsed.focus_mode : true,
      speech_secs:
        typeof parsed.speech_secs === "number" && Number.isFinite(parsed.speech_secs)
          ? Math.max(0, Math.floor(parsed.speech_secs))
          : 240,
      pro_prep_secs:
        typeof parsed.pro_prep_secs === "number" && Number.isFinite(parsed.pro_prep_secs)
          ? Math.max(0, Math.min(PREP_SECONDS, Math.floor(parsed.pro_prep_secs)))
          : PREP_SECONDS,
      con_prep_secs:
        typeof parsed.con_prep_secs === "number" && Number.isFinite(parsed.con_prep_secs)
          ? Math.max(0, Math.min(PREP_SECONDS, Math.floor(parsed.con_prep_secs)))
          : PREP_SECONDS,
    };
  } catch {
    return { ...DEFAULT_PROGRESS };
  }
}

export function loadRoundFromStorage(): LoadedRoundState {
  const progress = loadProgress();
  const revision = readRevision();
  const ls = getLocalStorage();
  if (!ls) {
    return { round: createBlankRound(), progress, revision, warning: null };
  }

  let raw: string | null = null;
  try {
    raw = ls.getItem(STORAGE_KEY_ROUND);
  } catch {
    return { round: createBlankRound(), progress, revision, warning: null };
  }

  if (!raw) {
    return { round: createBlankRound(), progress, revision, warning: null };
  }

  try {
    const parsed = JSON.parse(raw) as unknown;
    const repaired = repairRoundData(parsed);
    if (repaired) {
      return { round: repaired, progress, revision, warning: null };
    }
  } catch {
    // Fall through to unreadable backup handling below
  }

  try {
    ls.setItem(STORAGE_KEY_UNREADABLE_BACKUP, raw);
    return {
      round: createBlankRound(),
      progress,
      revision,
      warning: "unreadable-backed-up",
    };
  } catch {
    return {
      round: createBlankRound(),
      progress,
      revision,
      warning: "unreadable-no-backup",
    };
  }
}

export interface SaveRoundResult {
  ok: boolean;
  revision: number;
  conflict?: boolean;
}

export function saveRoundToStorage(
  round: RoundData,
  expectedRevision: number,
  force = false,
): SaveRoundResult {
  const ls = getLocalStorage();
  if (!ls) return { ok: false, revision: expectedRevision };

  try {
    const currentRev = readRevision();
    if (!force && currentRev > expectedRevision) {
      return { ok: false, revision: currentRev, conflict: true };
    }
    const nextRev = Math.max(currentRev, expectedRevision) + 1;
    ls.setItem(STORAGE_KEY_ROUND, JSON.stringify(round));
    ls.setItem(STORAGE_KEY_REVISION, String(nextRev));
    return { ok: true, revision: nextRev };
  } catch {
    return { ok: false, revision: expectedRevision };
  }
}

export function saveProgressToStorage(progress: SavedProgress): boolean {
  const ls = getLocalStorage();
  if (!ls) return false;
  try {
    ls.setItem(STORAGE_KEY_PROGRESS, JSON.stringify(progress));
    return true;
  } catch {
    return false;
  }
}
