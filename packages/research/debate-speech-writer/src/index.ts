/**
 * @fileoverview Public entry point for the debate speech-writer package.
 *
 * Exposes the prompt library used by the AI speech/flow features, the batch
 * quote-analysis helper that scores cards for warrants and flaws, the
 * Debate Card-Cutting Standard plus qwksearch full-text research workflow,
 * the configurable judge-paradigm registry for AI judge decisions, the
 * judge-profile aggregation helpers for summarizing a judge's ballot history,
 * the opponent-persona registry for AI practice-opponent styles, the
 * team coach-material library/grounded-prompt helpers plus the real AI Q&A
 * call for the private team coach AI idea, and localStorage-backed
 * persistence stores for a team's
 * coach materials, for judge profiles, for a round's selected judge
 * paradigm, and for a practice session's selected opponent persona.
 *
 * @module debate-speech-writer
 */

export { analyzeQuotes } from "./analysis/analyze-quotes";

export {
  judgeParadigms,
  judgeParadigmIds,
  isBuiltinJudgeParadigmId,
  getJudgeParadigm,
  normalizeJudgeParadigmId,
  LEGACY_JUDGE_PARADIGM_IDS,
  SPEAKER_POINTS_POLICY,
  listJudgeParadigms,
  buildCustomJudgeParadigm,
  buildJudgeParadigmPrompt,
  DEFAULT_JUDGE_WEIGHTS,
  DEFAULT_JUDGE_WEIGHT_PRESETS,
} from "./judge/judge-paradigms";
export type {
  BuiltinJudgeParadigmId,
  JudgeParadigmId,
  JudgeParadigm,
  CustomJudgeParadigmInput,
  JudgeWeights,
  JudgeWeightKey,
} from "./judge/judge-paradigms";

export {
  DEFAULT_SPEED_THRESHOLDS_WPM,
  classifySpeedTolerance,
  classifyTheoryReceptiveness,
  buildJudgeProfile,
  buildJudgeProfiles,
  groupRecordsByJudge,
  buildJudgeTendencySummary,
} from "./judge/judge-profile";
export type {
  DebateSide,
  JudgeRoundRecord,
  SpeedTolerance,
  TheoryReceptiveness,
  JudgeProfile,
} from "./judge/judge-profile";

export {
  buildJudgeProfilesRoster,
  deleteJudgeProfile,
  getJudgeProfile,
  listJudgeProfiles,
  saveJudgeProfile,
} from "./state/judgeProfiles";

export {
  JUDGE_PROFILES_PAGE_HREF,
  JUDGE_PROFILE_LINK_PARAM,
  JUDGE_PROFILE_ID_MAX,
  JUDGE_ROUND_LINK_PARAM,
  buildJudgeProfileOpenHref,
  buildJudgeRoundOpenHref,
  parseJudgeProfileLinkId,
  parseJudgeRoundLinkId,
} from "./state/judgeProfileLinks";

export {
  bulkImportJudgeRoundRecords,
  deleteJudgeRoundRecord,
  listJudgeRoundRecords,
  listJudgeRoundRecordsForJudge,
  rebuildJudgeProfileFromRecords,
  recordJudgeRound,
} from "./state/judgeRoundRecords";
export type { JudgeRoundCsvImportResult, JudgeRoundRecordEntry } from "./state/judgeRoundRecords";

export { JUDGE_ROUND_CSV_TEMPLATE, parseJudgeRoundRecordsCsv } from "./judge/judge-round-record-csv-import";
export type { JudgeRoundCsvEntry, JudgeRoundCsvParseResult } from "./judge/judge-round-record-csv-import";

export { JudgeProfilesPanel, type JudgeProfilesPanelProps } from "./panels/JudgeProfilesPanel";

export {
  opponentPersonas,
  opponentPersonaIds,
  isBuiltinOpponentPersonaId,
  getOpponentPersona,
  listOpponentPersonas,
  buildOpponentPersonaPrompt,
  buildCustomOpponentPersona,
  opponentDifficulties,
  opponentDifficultyIds,
  DEFAULT_OPPONENT_DIFFICULTY,
  isOpponentDifficulty,
  getOpponentDifficulty,
  listOpponentDifficulties,
} from "./opponent/opponent-personas";
export type {
  BuiltinOpponentPersonaId,
  OpponentPersonaId,
  OpponentPersonaPace,
  OpponentPersona,
  CustomOpponentPersonaInput,
  OpponentDifficulty,
  OpponentDifficultyLevel,
} from "./opponent/opponent-personas";

export {
  buildSavedCustomOpponentPersona,
  isValidSavedCustomOpponentPersona,
  MAX_SAVED_CUSTOM_OPPONENT_PERSONA_BYTES,
  resolveOpponentPersonaFromLibraryEntry,
  sortCustomOpponentPersonaLibrary,
} from "./opponent/opponent-persona-library";
export type {
  CustomOpponentPersonaLibraryEntryInput,
  SavedCustomOpponentPersona,
} from "./opponent/opponent-persona-library";

export {
  approveCoachMaterial,
  buildCoachConversationMessages,
  buildCoachMaterialLibrary,
  buildCoachMaterialLibrarySummaryText,
  buildGroundedCoachPrompt,
  COACH_MATERIAL_STATUS_LABELS,
  COACH_MATERIAL_STATUSES,
  excerptMaterialText,
  filterApprovedCoachMaterials,
  filterPendingCoachMaterials,
  findRelevantMaterials,
  isCoachMaterialApproved,
  rejectCoachMaterial,
  reviewCoachMaterial,
  scoreMaterialRelevance,
} from "./coach/team-coach-materials";
export type {
  AnthropicChatTurn,
  BuildCoachConversationMessagesOptions,
  CoachConversationTurn,
  CoachMaterial,
  CoachMaterialGroup,
  CoachMaterialKind,
  CoachMaterialLibrary,
  CoachMaterialMatch,
  CoachMaterialStatus,
  FindRelevantMaterialsOptions,
  GroundedCoachPromptOptions,
} from "./coach/team-coach-materials";

export { TEAM_COACH_AI_SYSTEM_PROMPT, buildTeamCoachAiSystemPrompt, parseTeamCoachAiResponse } from "./coach/team-coach-ai";
export { requestTeamCoachAnswer } from "./coach/team-coach-client";
export type { RequestTeamCoachAnswerOptions } from "./coach/team-coach-client";
export {
  MAX_DEBRIEF_ARGUMENTS,
  MAX_DEBRIEF_ARGUMENT_SUMMARY_CHARS,
  MAX_DEBRIEF_OPPONENT_SPEECHES_CHARS,
  MAX_DEBRIEF_SPEECHES_CHARS,
  MAX_DEBRIEF_SPEECH_CHARS,
  ROUND_DEBRIEF_AI_SYSTEM_PROMPT,
  buildRoundDebriefSystemPrompt,
  buildRoundDebriefUserPrompt,
  parseRoundDebriefResponse,
} from "./coach/round-debrief-ai";
export type { RoundDebriefArgument, RoundDebriefInput, RoundDebriefPhase, RoundDebriefSpeech } from "./coach/round-debrief-ai";
export { requestRoundDebrief } from "./coach/round-debrief-client";
export type { RequestRoundDebriefOptions } from "./coach/round-debrief-client";

export {
  DEFAULT_COACH_PERSONA_ID,
  applyCoachPersonaToSystemPrompt,
  coachPersonas,
  isCoachPersonaId,
  listCoachPersonas,
  resolveCoachPersona,
} from "./coach/coach-personas";
export type { CoachPersona, CoachPersonaId } from "./coach/coach-personas";
export {
  COACH_PERSONA_PREFERENCES_STORAGE_KEY,
  getCoachPersonaPreference,
  isCoachPersonaPreferencesStorageEvent,
  listCoachPersonaPreferences,
  saveCoachPersonaPreference,
} from "./state/coachPersonaPreferences";
export type { CoachPersonaPreference, CoachPersonaSurface } from "./state/coachPersonaPreferences";

export {
  adoptCoachMaterial,
  buildCoachMaterialLibraryFromStore,
  deleteCoachMaterial,
  findRelevantMaterialsFromStore,
  getCoachMaterial,
  listCoachMaterials,
  listPendingCoachMaterialsFromStore,
  saveCoachMaterial,
  setCoachMaterialReviewStatus,
} from "./state/coachMaterials";
export type { SaveCoachMaterialResult } from "./state/coachMaterials";

export {
  appendMaterialVersion,
  adoptMaterialVersion,
  deleteVersionsForMaterial,
  listAllCoachMaterialVersions,
  listVersionsForMaterial,
  materialFromVersion,
  MAX_VERSIONS_PER_MATERIAL,
} from "./state/coachMaterialVersions";
export type { CoachMaterialVersion } from "./state/coachMaterialVersions";

export {
  isValidCoachMaterialRecord,
  MAX_SAVED_COACH_MATERIAL_BYTES,
  COACH_MATERIALS_PAGE_HREF,
  COACH_MATERIAL_LINK_PARAM,
  buildCoachMaterialOpenHref,
} from "./state/savedCoachMaterials";
export {
  isValidCoachMaterialVersionRecord,
  MAX_SAVED_COACH_MATERIAL_VERSION_BYTES,
} from "./state/savedCoachMaterialVersions";

export {
  listSavedCoachMaterials,
  saveCoachMaterialToAccount,
  deleteSavedCoachMaterialFromAccount,
} from "./coach/coach-materials-client";
export {
  listSavedCoachMaterialVersions,
  saveCoachMaterialVersionToAccount,
  deleteSavedCoachMaterialVersionFromAccount,
} from "./coach/coach-material-versions-client";

export { useCoachMaterialsSync } from "./hooks/useCoachMaterialsSync";
export type { UseCoachMaterialsSyncResult } from "./hooks/useCoachMaterialsSync";

export {
  appendCoachConversationTurn,
  clearCoachConversationHistory,
  listCoachConversationTurns,
} from "./state/coachConversation";

export { CoachMaterialsPanel, type CoachMaterialsPanelProps } from "./panels/CoachMaterialsPanel";

export {
  QWKSEARCH_API_BASE as CARD_CUTTING_QWKSEARCH_API_BASE,
  buildCardCuttingDraftUserPrompt,
  buildCardCuttingStepSystemPrompt,
  extractCardCuttingFullText,
  researchCardCuttingSources,
  searchCardCuttingCandidates,
  startCardCuttingAssignment,
} from "./analysis/card-cutting";
export type {
  CardCuttingFullTextSource,
  CardCuttingResearchResult,
  CardCuttingSearchHit,
  ResearchCardCuttingSourcesOptions,
  StartCardCuttingAssignmentInput,
} from "./analysis/card-cutting";

export { findFlawsPrompt } from "./prompts/quote-to-find-flaws";
export { judgeDecisionPrompt } from "./prompts/judge-decision-options";
export { speechToFlowPrompt } from "./prompts/speech-to-flow";
export { speechToResponsePrompt } from "./prompts/speech-to-response";
export { textToHighlightedPrompt } from "./prompts/text-to-highlighted";
export { topicToResearchOutlinePrompt } from "./prompts/topic-to-research-outline";
export {
  CARD_CUTTING_WORKFLOW_STEPS,
  DEFAULT_CARD_CUTTING_MASTER_FILE_PATH,
  buildCardCuttingAssignmentBrief,
  buildCardCuttingSystemPrompt,
  debateCardCuttingStandardPrompt,
  loadCardCuttingStandard,
} from "./prompts/debate-card-cutting-standard";
export type {
  CardCuttingAssignmentBrief,
  CardCuttingAssignmentBriefInput,
  CardCuttingWorkflowStepId,
} from "./prompts/debate-card-cutting-standard";
export {
  SPEECH_OUTCOME_RESPONSES_SYSTEM_PROMPT,
  OUTCOME_CANDIDATE_COUNT,
  buildSpeechOutcomeResponsesUserPrompt,
  fitPriorSpeeches,
  parseSpeechOutcomeResponsesResponse,
} from "./prompts/speech-outcome-responses";
export type {
  OutcomeJudge,
  OutcomeJudgeDecision,
  OutcomePriorSpeech,
  OutcomeSide,
  SpeechOutcomeCandidate,
  SpeechOutcomeResponsesInput,
  SpeechOutcomeResponsesResult,
} from "./prompts/speech-outcome-responses";

export { detectFallacies, countFallaciesByKind } from "./analysis/detect-fallacies";
export type { FallacyKind, FallacyFinding } from "./analysis/detect-fallacies";
export { buildFallacyFrequency } from "./analysis/fallacy-frequency";
export type { FallacyFrequency, FallacyFrequencySpeech } from "./analysis/fallacy-frequency";
