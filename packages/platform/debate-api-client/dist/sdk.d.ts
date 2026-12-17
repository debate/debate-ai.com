/**
 * Hand-written SDK layer over the types generated from debate-openapi.yml
 * (src/generated/types.gen.ts). Every function sends its request through
 * grab-url (src/client.ts) instead of raw fetch/axios, so caching, retries,
 * rate limiting, and dedupe apply per the client's grab defaults.
 *
 * Regenerate this file's companion types with `npm run generate`; this file
 * itself is hand-written (not overwritten by codegen) — see openapi-ts.config.ts.
 */
import { type Client, type RequestOptions } from "./client.js";
import type * as T from "./generated/types.gen.js";
export interface CallOptions {
    /** Use a specific client instance instead of the shared default. */
    client?: Client;
    headers?: Record<string, string>;
    /** Per-call grab-url option overrides (cache, retryAttempts, rateLimit, etc). */
    grab?: RequestOptions["grab"];
}
/** AI-powered debate card analysis — POST /analyze */
export declare function analyzeContent(data: Omit<T.AnalyzeContentData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<{
    result?: {
        summary?: string;
        warrants?: string;
        score?: number;
        question?: string;
        flaws?: Array<string>;
    } | string;
}>>;
/** LLM flaws and author-quality annotation for a matched corpus card — POST /evidence-reuse-check/annotate */
export declare function annotateEvidenceReuseCard(data: Omit<T.AnnotateEvidenceReuseCardData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<{
    cardId: number;
    annotation: T.CardReuseAnnotation;
    cached: boolean;
}>>;
/** Check whether a source URL has already been cut as a card — GET /evidence-reuse-check */
export declare function checkEvidenceReuse(data: Omit<T.CheckEvidenceReuseData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<{
    url?: string;
    alreadyCut?: boolean;
    matches?: Array<T.EvidenceReuseMatch>;
}>>;
/** Create a REASON editor document — POST /doc/documents */
export declare function createDocument(data: Omit<T.CreateDocumentData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<T.Document>>;
/** Delete one synced coach material — DELETE /coach-materials/{materialId} */
export declare function deleteCoachMaterial(data: Omit<T.DeleteCoachMaterialData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<T.SuccessResult>>;
/** Delete one synced coach-material version snapshot — DELETE /coach-material-versions/{versionId} */
export declare function deleteCoachMaterialVersion(data: Omit<T.DeleteCoachMaterialVersionData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<T.SuccessResult>>;
/** Delete one synced counsel-panel assessment — DELETE /counsel-panel-assessments/{assessmentId} */
export declare function deleteCounselPanelAssessment(data: Omit<T.DeleteCounselPanelAssessmentData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<T.SuccessResult>>;
/** Delete one synced Daily Best Card comment — DELETE /daily-best-card-comments/{commentId} */
export declare function deleteDailyBestCardComment(data: Omit<T.DeleteDailyBestCardCommentData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<T.SuccessResult>>;
/** Delete a document — DELETE /doc/documents/{id} */
export declare function deleteDocument(data: Omit<T.DeleteDocumentData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<T.SuccessResult>>;
/** Delete one saved flow — DELETE /flows/{clientId} */
export declare function deleteFlow(data: Omit<T.DeleteFlowData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<T.SuccessResult>>;
/** Delete one synced judge decision — DELETE /judge-decisions/{decisionId} */
export declare function deleteJudgeDecision(data: Omit<T.DeleteJudgeDecisionData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<T.SuccessResult>>;
/** Delete one saved round — DELETE /rounds/{clientId} */
export declare function deleteRound(data: Omit<T.DeleteRoundData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<T.SuccessResult>>;
/** Delete one synced round pairing — DELETE /round-pairings/{pairingId} */
export declare function deleteRoundPairing(data: Omit<T.DeleteRoundPairingData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<T.SuccessResult>>;
/** Delete one synced speech-document send-log entry — DELETE /speech-send-log/{entryId} */
export declare function deleteSpeechSendLogEntry(data: Omit<T.DeleteSpeechSendLogEntryData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<T.SuccessResult>>;
/** Delete one synced strategy recommendation — DELETE /strategy-recommendations/{recommendationId} */
export declare function deleteStrategyRecommendation(data: Omit<T.DeleteStrategyRecommendationData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<T.SuccessResult>>;
/** List configured OAuth sign-in providers — GET /auth/providers */
export declare function getAuthProviders(data: Omit<T.GetAuthProvidersData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<{
    providers?: Array<'google' | 'discord' | 'linkedin'>;
    googleClientId?: string;
}>>;
/** Get historical debate topics and champions — GET /history */
export declare function getDebateHistory(data: Omit<T.GetDebateHistoryData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<{
    [key: string]: {
        [key: string]: string;
    };
}>>;
/** Get the debate terminology dictionary — GET /dictionary */
export declare function getDictionary(data: Omit<T.GetDictionaryData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<{
    [key: string]: unknown;
}>>;
/** Get a single document — GET /doc/documents/{id} */
export declare function getDocument(data: Omit<T.GetDocumentData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<T.Document>>;
/** Get one saved flow in full — GET /flows/{clientId} */
export declare function getFlow(data: Omit<T.GetFlowData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<T.Flow>>;
/** Get debate team rankings and leaderboard — GET /leaderboard */
export declare function getLeaderboard(data: Omit<T.GetLeaderboardData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<T.LeaderboardEntry[]>>;
/** Get one saved round in full — GET /rounds/{clientId} */
export declare function getRound(data: Omit<T.GetRoundData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<T.Round>>;
/** Get the current user's account-linked settings — GET /settings */
export declare function getUserSettings(data: Omit<T.GetUserSettingsData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<T.UserSettings>>;
/** Get video library metadata — GET /videos/meta */
export declare function getVideoMeta(data: Omit<T.GetVideoMetaData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<{
    counts?: {
        [key: string]: unknown;
    };
    lectureCategories?: Array<{
        [key: string]: unknown;
    }>;
    topics?: Array<{
        [key: string]: unknown;
    }>;
    champions?: Array<{
        [key: string]: unknown;
    }>;
    history?: {
        [key: string]: unknown;
    };
}>>;
/** Report whether the videos table is seeded — GET /admin/videos/seed */
export declare function getVideoSeedStatus(data: Omit<T.GetVideoSeedStatusData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<{
    rows?: number;
    lastSeededAt?: number;
    servingFrom?: 'sql' | 'json';
}>>;
/** Get a YouTube video's transcript — GET /transcript */
export declare function getVideoTranscript(data: Omit<T.GetVideoTranscriptData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<{
    videoId?: string;
    snippets?: Array<{
        text?: string;
        start?: number;
        duration?: number;
    }>;
}>>;
/** List recent YouTube resync runs (admin) — GET /admin/youtube/resync */
export declare function getYoutubeResyncRuns(data: Omit<T.GetYoutubeResyncRunsData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<{
    runs?: Array<{
        [key: string]: unknown;
    }>;
}>>;
/** Get YouTube view statistics for the video library — GET /youtube-stats */
export declare function getYoutubeStats(data: Omit<T.GetYoutubeStatsData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<{
    [key: string]: unknown;
}>>;
/** Keyset-paginated list of stored round videos (admin) — GET /admin/youtube/videos */
export declare function listAdminYoutubeVideos(data: Omit<T.ListAdminYoutubeVideosData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<{
    videos?: Array<{
        [key: string]: unknown;
    }>;
    nextCursor?: string;
}>>;
/** List the current user's synced coach-material version snapshots — GET /coach-material-versions */
export declare function listCoachMaterialVersions(data: Omit<T.ListCoachMaterialVersionsData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<T.CoachMaterialVersion[]>>;
/** List the current user's synced coach materials — GET /coach-materials */
export declare function listCoachMaterials(data: Omit<T.ListCoachMaterialsData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<T.CoachMaterial[]>>;
/** List the current user's synced counsel-panel assessments — GET /counsel-panel-assessments */
export declare function listCounselPanelAssessments(data: Omit<T.ListCounselPanelAssessmentsData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<T.CounselPanelAssessmentRecord[]>>;
/** List the current user's synced Daily Best Card comments — GET /daily-best-card-comments */
export declare function listDailyBestCardComments(data: Omit<T.ListDailyBestCardCommentsData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<T.DailyBestCardComment[]>>;
/** List the current user's REASON editor documents — GET /doc/documents */
export declare function listDocuments(data: Omit<T.ListDocumentsData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<T.Document[]>>;
/** List the current user's saved flows (summaries) — GET /flows */
export declare function listFlows(data: Omit<T.ListFlowsData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<T.SavedRecordSummary[]>>;
/** List the current user's synced judge decisions — GET /judge-decisions */
export declare function listJudgeDecisions(data: Omit<T.ListJudgeDecisionsData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<T.JudgeDecisionRecord[]>>;
/** Get the full list of human names — GET /names */
export declare function listNames(data: Omit<T.ListNamesData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<{
    names?: Array<string>;
}>>;
/** List the current user's synced round pairings — GET /round-pairings */
export declare function listRoundPairings(data: Omit<T.ListRoundPairingsData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<T.RoundPairingRecord[]>>;
/** List the current user's saved rounds (summaries) — GET /rounds */
export declare function listRounds(data: Omit<T.ListRoundsData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<T.SavedRecordSummary[]>>;
/** Retrieve the cached list of debate schools — GET /schools */
export declare function listSchools(data: Omit<T.ListSchoolsData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<{
    all?: Array<string>;
    byFormat?: {
        [key: string]: Array<string>;
    };
    total?: number;
}>>;
/** List the current user's synced speech-document send-log entries — GET /speech-send-log */
export declare function listSpeechSendLog(data: Omit<T.ListSpeechSendLogData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<T.SpeechSendLogEntry[]>>;
/** List the current user's synced strategy recommendations — GET /strategy-recommendations */
export declare function listStrategyRecommendations(data: Omit<T.ListStrategyRecommendationsData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<T.StrategyRecommendationRecord[]>>;
/** Retrieve the cached list of tournament names — GET /tournaments */
export declare function listTournaments(data: Omit<T.ListTournamentsData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<{
    tournaments?: Array<string>;
    total?: number;
}>>;
/** List reported video issues — GET /video-issues */
export declare function listVideoIssues(data: Omit<T.ListVideoIssuesData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<{
    issues?: Array<T.VideoIssue>;
}>>;
/** Get a page of debate videos — GET /videos */
export declare function listVideos(data: Omit<T.ListVideosData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<{
    videos?: Array<Array<unknown>>;
    total?: number;
    offset?: number;
    limit?: number;
    hasMore?: boolean;
    facets?: {
        yearCounts?: {
            [key: string]: number;
        };
        styleCounts?: {
            [key: string]: number;
        };
    };
}>>;
/** Pull live flow edits newer than a timestamp — GET /flow-sync */
export declare function pullFlowEdits(data: Omit<T.PullFlowEditsData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<{
    edits?: Array<T.FlowEdit>;
}>>;
/** Push one live flow edit — POST /flow-sync */
export declare function pushFlowEdit(data: Omit<T.PushFlowEditData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<T.FlowEdit>>;
/** Server-proxied Anthropic Messages completion — POST /reason-ai */
export declare function reasonAiComplete(data: Omit<T.ReasonAiCompleteData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<{
    text?: string;
    stopReason?: string;
}>>;
/** Register a cut card's source URL in the shared reuse index — POST /evidence-reuse-check */
export declare function registerEvidenceReuse(data: Omit<T.RegisterEvidenceReuseData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<T.EvidenceReuseMatch>>;
/** Report an issue with a video — POST /video-issues */
export declare function reportVideoIssue(data: Omit<T.ReportVideoIssueData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<T.SuccessResult>>;
/** Trigger a full resync of round videos (admin) — POST /admin/youtube/resync */
export declare function resyncYoutubeVideos(data: Omit<T.ResyncYoutubeVideosData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<{
    [key: string]: unknown;
}>>;
/** Search debate research cards — GET /search */
export declare function searchCards(data: Omit<T.SearchCardsData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<{
    results?: Array<T.DebateCard>;
    total?: number;
}>>;
/** Load the bundled video assets into the videos table — POST /admin/videos/seed */
export declare function seedVideos(data: Omit<T.SeedVideosData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<{
    ok?: boolean;
    rows?: number;
    statements?: number;
    durationMs?: number;
}>>;
/** Upsert one synced coach material — PUT /coach-materials/{materialId} */
export declare function syncCoachMaterial(data: Omit<T.SyncCoachMaterialData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<T.SyncAck>>;
/** Upsert one synced coach-material version snapshot — PUT /coach-material-versions/{versionId} */
export declare function syncCoachMaterialVersion(data: Omit<T.SyncCoachMaterialVersionData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<T.SyncAck>>;
/** Upsert one synced counsel-panel assessment — PUT /counsel-panel-assessments/{assessmentId} */
export declare function syncCounselPanelAssessment(data: Omit<T.SyncCounselPanelAssessmentData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<T.SyncAck>>;
/** Upsert one synced Daily Best Card comment — PUT /daily-best-card-comments/{commentId} */
export declare function syncDailyBestCardComment(data: Omit<T.SyncDailyBestCardCommentData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<T.SyncAck>>;
/** Upsert one saved flow — PUT /flows/{clientId} */
export declare function syncFlow(data: Omit<T.SyncFlowData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<T.SyncAck>>;
/** Upsert one synced judge decision — PUT /judge-decisions/{decisionId} */
export declare function syncJudgeDecision(data: Omit<T.SyncJudgeDecisionData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<T.SyncAck>>;
/** Upsert one saved round — PUT /rounds/{clientId} */
export declare function syncRound(data: Omit<T.SyncRoundData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<T.SyncAck>>;
/** Upsert one synced round pairing — PUT /round-pairings/{pairingId} */
export declare function syncRoundPairing(data: Omit<T.SyncRoundPairingData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<T.SyncAck>>;
/** Upsert one synced speech-document send-log entry — PUT /speech-send-log/{entryId} */
export declare function syncSpeechSendLogEntry(data: Omit<T.SyncSpeechSendLogEntryData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<T.SyncAck>>;
/** Upsert one synced strategy recommendation — PUT /strategy-recommendations/{recommendationId} */
export declare function syncStrategyRecommendation(data: Omit<T.SyncStrategyRecommendationData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<T.SyncAck>>;
/** Sync debate videos from YouTube — GET /sync-videos */
export declare function syncVideos(data: Omit<T.SyncVideosData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<{
    [key: string]: unknown;
}>>;
/** Update a document's title and/or content — PUT /doc/documents/{id} */
export declare function updateDocument(data: Omit<T.UpdateDocumentData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<T.Document>>;
/** Update one or more account-linked settings fields — PUT /settings */
export declare function updateUserSettings(data: Omit<T.UpdateUserSettingsData, "url">, options?: CallOptions): Promise<import("./client.js").RequestResult<T.UserSettings>>;
//# sourceMappingURL=sdk.d.ts.map