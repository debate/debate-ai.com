export * from "./panels";
export { RoundToolsCrossLinks } from "./layout/RoundToolsCrossLinks";
export {
  buildOpponentPersonaSelectionsPanelView,
  deleteOpponentPersonaSelection,
  getOpponentPersonaSelection,
  listOpponentPersonaSelections,
  saveOpponentPersonaSelection,
  type OpponentPersonaSelection,
} from "./state/opponentPersonaSelections";
export {
  buildJudgeDecisionDeepLink,
  buildJudgeParadigmSelectionsPanelView,
  deleteJudgeParadigmSelection,
  getJudgeParadigmSelection,
  listJudgeParadigmSelections,
  saveJudgeParadigmSelection,
  type JudgeParadigmSelection,
} from "./state/judgeParadigmSelections";
export * from "./state/savedWordCountRounds";
export * from "./state/aiVersusRoundLinks";
export {
  buildFlowSummaryOpenHref,
  FLOW_SUMMARIES_PAGE_PATH,
  FLOW_SUMMARY_LINK_PARAM,
} from "./state/flowSummaries";
export * from "./round/word-count-rounds-client";
export * from "./hooks/useWordCountRounds";
export * from "./state/savedJudgeDecisions";
export * from "./round/judge-decisions-client";
export * from "./hooks/useJudgeDecisions";
export * from "./state/savedCounselPanelAssessments";
export * from "./flow/counsel-panel-assessments-client";
export * from "./hooks/useCounselPanelAssessments";
export * from "./state/savedDrillSets";
export * from "./round/drill-sets-client";
export * from "./hooks/useDrillSets";
export * from "./state/customOpponentPersonaLibrary";
export * from "./round/custom-opponent-persona-library-client";
export * from "./hooks/useCustomOpponentPersonaLibrary";

// Practice partners (challenges, match finder) and the judge pool. Their
// framework-free halves — types, validation, match rules — are imported by the
// app's API routes by path (`src/practice-partners/*`, `src/judge-pool/*`).
export { PracticePartnersPanel } from "./practice-partners/ui/PracticePartnersPanel";
export { JudgePoolPanel } from "./judge-pool/ui/JudgePoolPanel";

// Topic Sign-ups: every listed resolution links here to sign up, find partners,
// start a research squad and add research. The API route imports the
// framework-free halves (types, validation) by path (`src/topic-signups/*`).
export { TopicSignupsPanel } from "./topic-signups/ui/TopicSignupsPanel";

// Online Challenges: asynchronous written debates against players or the AI,
// with XP, win-streak boosts and trophies. The API routes import the
// framework-free halves (types, rules, rewards, validation, prompts) by path.
export { ChallengesPanel } from "./debate-challenges/ui/ChallengesPanel";

// Rebuttal Playlists: ten curated playlists of famous rounds; students redo
// the Aff or Neg final rebuttal paired with another student or the AI, with AI
// coach help, an AI judge and per-playlist progress. The API routes import the
// framework-free halves (types, rules, playlists, prompts, validation) by path.
export { RebuttalPlaylistsPanel } from "./rebuttal-playlists/ui/RebuttalPlaylistsPanel";
export { PlaylistProgressChart } from "./rebuttal-playlists/ui/PlaylistProgressChart";
export { REBUTTAL_PLAYLISTS } from "./rebuttal-playlists/playlists";

// Rebuttal Redos: after a round, the judge sends each debater an AI-drafted
// assignment to redo their last rebuttal plus their own instructions, then
// reviews the recorded redo; finished redos earn fiat points and badges. The
// API routes import the framework-free halves (types, rules, prompts,
// validation) by path.
export { RebuttalRedosPanel } from "./rebuttal-redos/ui/RebuttalRedosPanel";
export { fiatSummary, FIAT_BADGES } from "./rebuttal-redos/rules";
