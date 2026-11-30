/**
 * @fileoverview The ported Practice vs AI screens.
 *
 * @module ui
 */

export * from "./bots"
export { BotSelection, type BotSelectionProps, type StartedDebate } from "./BotSelection"
export { DebateRoom, type DebateRoomProps } from "./DebateRoom"
export { DebateHistory, type DebateHistoryProps } from "./DebateHistory"
export { practiceDebateUserSpeeches } from "./history-fallacy-speeches"
export { DebateHistoryProgress, type DebateHistoryProgressProps } from "./DebateHistoryProgress"
export {
  debateHistoryProgress,
  formatWinRate,
  recentFormLabel,
  PRACTICE_LEVEL_ORDER,
  RECENT_FORM_WINDOW,
  RECENT_FORM_THRESHOLD,
  type DebateHistoryProgress as DebateHistoryProgressStats,
  type LevelProgress,
  type RecentForm,
  type RecentFormTrend,
} from "./history-progress"
export {
  JudgmentPopup,
  DEFAULT_COACH_SKILLS,
  type CoachSkill,
  type AnyJudgmentData,
  type JudgmentDataForAgainst,
  type JudgmentDataUserBot,
  type JudgmentPopupProps,
  type RatingSummary,
} from "./JudgmentPopup"
export {
  RoundCoachDebrief,
  type RoundCoachDebriefProps,
  type RequestRoundDebrief,
  type SaveRoundDebrief,
} from "./RoundCoachDebrief"
export { buildRoundDebriefInput, type BuildRoundDebriefInputOptions } from "./round-debrief"
export {
  PracticeSetupWizard,
  CaseBriefView,
  DIFFICULTY_BLURBS,
  SETUP_STEPS,
  buildArgumentOptions,
  buildRoundPlan,
  defaultArgumentSelection,
  type ArgumentOption,
  type PracticeSetupWizardProps,
} from "./PracticeSetupWizard"
export { DebatePracticeVsAi, type DebatePracticeVsAiProps } from "./DebatePracticeVsAi"
