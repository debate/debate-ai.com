/**
 * Shared labels for the admin usage summary strip (Users / Overview).
 * `key` matches `/api/admin/users` totals fields.
 */

export const USAGE_SUMMARY_COLUMNS = [
  { key: "videosWatched", label: "Videos", hint: "Videos watched" },
  { key: "docs", label: "Docs", hint: "REASON editor documents" },
  { key: "flows", label: "Flows", hint: "Saved flows" },
  { key: "rounds", label: "Rounds", hint: "Saved rounds" },
  { key: "wordCountRounds", label: "Words", hint: "Saved word-count rounds" },
  { key: "judgeDecisions", label: "Judging", hint: "Saved judge decisions" },
  { key: "speeches", label: "Speeches", hint: "Speech documents sent" },
  { key: "practiceRounds", label: "vs AI", hint: "Practice-vs-AI rounds" },
  { key: "drills", label: "Drills", hint: "Saved drill sets" },
] as const;

export const USAGE_SUMMARY_TILES = [
  { key: "users", label: "Users" },
  { key: "sessions", label: "Sessions" },
  { key: "activity", label: "Saved items" },
  ...USAGE_SUMMARY_COLUMNS.map(({ key, label }) => ({ key, label })),
] as const;

export type UsageSummaryTileKey = (typeof USAGE_SUMMARY_TILES)[number]["key"];
