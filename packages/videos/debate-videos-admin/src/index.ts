/**
 * @fileoverview Video library admin UI: every panel of the admin page's video
 * sections (round queue, video library, reports, YouTube sync, speech AI, watch page AI) and
 * the dialogs they open. The `/api/admin/videos` and `/api/admin/youtube`
 * handlers are under `./api`; the YouTube ingest scripts and SQL builders are
 * server-only and imported by path from `src/sync/`.
 * @module debate-videos-admin
 */

export {
  IncompleteVideosPanel,
  formatAutofillRunProgress,
  type AutofillRunProgress,
} from "./components/IncompleteVideosPanel";
export { ReclassifyVideosPanel } from "./components/ReclassifyVideosPanel";
export { RoundQueuePanel } from "./components/RoundQueuePanel";
export { TeamLongNamesPanel } from "./components/TeamLongNamesPanel";
export { TournamentYearsPanel } from "./components/TournamentYearsPanel";
export { SpeechAnalysisPanel } from "./components/SpeechAnalysisPanel";
export {
  WatchAiPrecomputePanel,
  describeWatchAiResult,
  formatWatchAiRunProgress,
  type WatchAiRunProgress,
  type WatchAiVideoResult,
} from "./components/WatchAiPrecomputePanel";
export {
  RoundFlowPanel,
  describeRoundFlowRun,
  formatRunAge,
  roundFlowPercent,
  type RoundFlowRun,
} from "./components/RoundFlowPanel";
export {
  DetectSpeechesBatchPanel,
  formatDetectRunProgress,
  type DetectRunProgress,
  type DetectSpeechesVideoResult,
} from "./components/DetectSpeechesBatchPanel";
export {
  ClosingSpeechSummariesPanel,
  describeClosingSpeechSummariesResult,
  formatClosingSpeechSummariesProgress,
  type ClosingSpeechSummariesRunProgress,
  type ClosingSpeechSummariesVideoResult,
} from "./components/ClosingSpeechSummariesPanel";
export { SpeechAudioSplitter, type SpeechAudioSplit } from "./components/SpeechAudioSplitter";
export { TranscriptScraperPanel } from "./components/TranscriptScraperPanel";
export {
  VideoContentDialog,
  VideoContentEditor,
  type ContentDialogVideo,
} from "./components/VideoContentDialog";
export {
  VideoEditDialog,
  changedFields,
  emptyLibraryVideo,
  toForm,
  type EditForm,
  type LibraryVideo,
} from "./components/VideoEditDialog";
export { VideoQueueEditDialog, type QueueVideo } from "./components/VideoQueueEditDialog";
export { VideoLibraryTable } from "./components/VideoLibraryTable";
export { VideoStaffControls } from "./components/VideoStaffControls";
export { VideoReportsPanel } from "./components/VideoReportsPanel";
export { YoutubeChannelsPanel } from "./components/YoutubeChannelsPanel";
export { YoutubeSyncPanel } from "./components/YoutubeSyncPanel";
export { TournamentBracketsPanel, formatTournamentBracketsProgress } from "./components/TournamentBracketsPanel";
export {
  formatRecomputeStacksResult,
  type RecomputeStacksCounts,
} from "./lib/format-recompute-stacks-result";
export {
  formatTeamLongNamesProgress,
  type TeamLongNamesProgress,
} from "./lib/format-team-long-names-result";
export {
  formatComputedTitlesProgress,
  type ComputedTitlesProgress,
} from "./lib/format-computed-titles-result";
export {
  formatSeedVideosResult,
  formatSeedVideosStatus,
  type SeedVideosRunResult,
  type SeedVideosStatus,
} from "./lib/format-seed-videos-result";
