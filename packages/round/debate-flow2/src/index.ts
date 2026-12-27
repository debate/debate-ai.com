export { Flow2App, type Flow2AppProps } from "./components/Flow2App";
export { SetupSection, type SetupSectionProps } from "./components/SetupSection";
export { FlowSheet, type FlowSheetProps } from "./components/FlowSheet";
export { BallotSection, type BallotSectionProps } from "./components/BallotSection";
export { ConfirmDialog, type ConfirmDialogProps } from "./components/ConfirmDialog";

export {
  DEFAULT_NSDA_TOPIC,
  addArgumentRow,
  addItemAfter,
  cellHasContent,
  cellSummaryText,
  computeDroppedArguments,
  computeExtendedThread,
  computeUnansweredCells,
  createBlankRound,
  createEmptyRow,
  createExampleRound,
  createItem,
  createReplyInNextColumn,
  cycleItemTag,
  deleteArgumentRow,
  deriveCellMark,
  formatDecisionSummary,
  formatDuration,
  formatFlowForAi,
  itemTagDisplay,
  removeItem,
  repairRoundData,
  roundHasContent,
  syncCell,
  toggleItemMark,
  unlinkItemReply,
  updateItemText,
} from "./model";

export {
  PREP_SECONDS,
  SPEECHES,
  SPEECH_COUNT,
  cellPlaceholder,
  constructiveSpeechIndex,
  getStepGuide,
  getStepsForOrder,
  oppositeSide,
  stepIndexForSpeech,
  visibleSpeechIndices,
} from "./speeches";

export {
  DEFAULT_PROGRESS,
  STORAGE_KEY_PROGRESS,
  STORAGE_KEY_REVISION,
  STORAGE_KEY_ROUND,
  STORAGE_KEY_UNREADABLE_BACKUP,
  loadProgress,
  loadRoundFromStorage,
  readRevision,
  saveProgressToStorage,
  saveRoundToStorage,
  type LoadedRoundState,
  type SaveRoundResult,
} from "./storage";

export {
  SESSION_KEY_OR_API_KEY,
  SESSION_KEY_OR_STATE,
  SESSION_KEY_OR_VERIFIER,
  buildRfdPrompt,
  buildTeamFeedbackPrompt,
  clearOpenRouterKey,
  completeOpenRouterCallback,
  getStoredOpenRouterKey,
  requestRoundAiFeedback,
  startOpenRouterOAuth,
} from "./openrouter";

export type {
  AiFeedbackResult,
  ArgumentItem,
  CellData,
  CellMark,
  ConfirmDialogState,
  DroppedSummaryItem,
  ItemTag,
  NsdaTopic,
  RoundData,
  RowData,
  SavedProgress,
  SaveWarningKind,
  SheetTab,
  Side,
  SpeakingOrder,
  SpeechDef,
  StepGuide,
} from "./types";
