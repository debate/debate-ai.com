/**
 * Shared labels for the admin usage summary strip (Users / Overview).
 * `key` matches `/api/admin/users` totals fields.
 */

export const USAGE_SUMMARY_COLUMNS = [
  {
    key: "videosWatched",
    label: "Videos",
    hint: "Videos watched",
    description: "Total video watch events across all accounts.",
  },
  {
    key: "docs",
    label: "Docs",
    hint: "REASON editor documents",
    description: "REASON / Debate Editor documents saved by users.",
  },
  {
    key: "flows",
    label: "Flows",
    hint: "Saved flows",
    description: "Saved flow sheets from live or practice rounds.",
  },
  {
    key: "rounds",
    label: "Rounds",
    hint: "Saved rounds",
    description: "Saved round workspaces (FIAT / round records).",
  },
  {
    key: "wordCountRounds",
    label: "Words",
    hint: "Saved word-count rounds",
    description: "Rounds that include a saved word-count speech log.",
  },
  {
    key: "judgeDecisions",
    label: "Judging",
    hint: "Saved judge decisions",
    description: "Saved AI or human judge decision records.",
  },
  {
    key: "speeches",
    label: "Speeches",
    hint: "Speech documents sent",
    description: "Speech documents shared or sent in-round.",
  },
  {
    key: "practiceRounds",
    label: "vs AI",
    hint: "Practice-vs-AI rounds",
    description: "Full practice rounds completed against the AI opponent.",
  },
  {
    key: "drills",
    label: "Drills",
    hint: "Saved drill sets",
    description: "Saved practice drill sets.",
  },
] as const;

export const USAGE_SUMMARY_TILES = [
  {
    key: "users",
    label: "Users",
    description: "Registered accounts (including anonymous guests that have a row).",
  },
  {
    key: "sessions",
    label: "Sessions",
    description: "Auth sessions currently stored for all accounts.",
  },
  {
    key: "activity",
    label: "Saved items",
    description: "Sum of saved user-owned records across product surfaces.",
  },
  ...USAGE_SUMMARY_COLUMNS.map(({ key, label, description }) => ({ key, label, description })),
] as const;

export type UsageSummaryTileKey = (typeof USAGE_SUMMARY_TILES)[number]["key"];
