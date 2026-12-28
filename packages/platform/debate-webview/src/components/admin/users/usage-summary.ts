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

export interface UsageSummaryTile {
  key: string;
  label: string;
  description: string;
  /** Shown in the tooltip footer; defaults to "All-time site total". */
  period?: string;
}

export const USAGE_SUMMARY_TILES = [
  {
    key: "users",
    label: "Users",
    description: "Registered accounts (including anonymous guests that have a row).",
  },
  {
    key: "monthlyActiveUsers",
    label: "Monthly active",
    description: "Distinct accounts that signed in or refreshed a session in the last 30 days.",
    period: "Last 30 days",
  },
  {
    key: "activity",
    label: "Saved items",
    description: "Sum of saved user-owned records across product surfaces.",
  },
  ...USAGE_SUMMARY_COLUMNS.filter(
    (col): col is Exclude<(typeof USAGE_SUMMARY_COLUMNS)[number], { key: "practiceRounds" }> =>
      col.key !== "practiceRounds",
  ).map(({ key, label, description }) => ({
    key,
    label,
    description,
  })),
  {
    key: "practiceRoundsVsAi",
    label: "Practice vs AI",
    description: "Practice rounds against the AI (Practice vs AI debates and AI online challenges).",
  },
  {
    key: "practiceRoundsVsHumans",
    label: "Practice vs humans",
    description: "Accepted human-vs-human practice rounds (Practice Partners and player online challenges).",
  },
  {
    key: "videoRebuttalRedos",
    label: "Video rebuttal redos",
    description: "Active and completed rebuttal redo drills on recorded round videos.",
  },
] as const satisfies readonly UsageSummaryTile[];

export type UsageSummaryTileKey = (typeof USAGE_SUMMARY_TILES)[number]["key"];
