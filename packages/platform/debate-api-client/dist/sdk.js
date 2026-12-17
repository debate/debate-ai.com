/**
 * Hand-written SDK layer over the types generated from debate-openapi.yml
 * (src/generated/types.gen.ts). Every function sends its request through
 * grab-url (src/client.ts) instead of raw fetch/axios, so caching, retries,
 * rate limiting, and dedupe apply per the client's grab defaults.
 *
 * Regenerate this file's companion types with `npm run generate`; this file
 * itself is hand-written (not overwritten by codegen) — see openapi-ts.config.ts.
 */
import { client as defaultClient } from "./client.js";
function call(method, url, data, options) {
    const c = options?.client ?? defaultClient;
    return c.request({
        url,
        method,
        path: data.path,
        query: data.query,
        body: data.body,
        headers: options?.headers,
        grab: options?.grab,
    });
}
/** AI-powered debate card analysis — POST /analyze */
export function analyzeContent(data, options) {
    return call("POST", "/analyze", data, options);
}
/** LLM flaws and author-quality annotation for a matched corpus card — POST /evidence-reuse-check/annotate */
export function annotateEvidenceReuseCard(data, options) {
    return call("POST", "/evidence-reuse-check/annotate", data, options);
}
/** Check whether a source URL has already been cut as a card — GET /evidence-reuse-check */
export function checkEvidenceReuse(data, options) {
    return call("GET", "/evidence-reuse-check", data, options);
}
/** Create a REASON editor document — POST /doc/documents */
export function createDocument(data, options) {
    return call("POST", "/doc/documents", data, options);
}
/** Delete one synced coach material — DELETE /coach-materials/{materialId} */
export function deleteCoachMaterial(data, options) {
    return call("DELETE", "/coach-materials/{materialId}", data, options);
}
/** Delete one synced coach-material version snapshot — DELETE /coach-material-versions/{versionId} */
export function deleteCoachMaterialVersion(data, options) {
    return call("DELETE", "/coach-material-versions/{versionId}", data, options);
}
/** Delete one synced counsel-panel assessment — DELETE /counsel-panel-assessments/{assessmentId} */
export function deleteCounselPanelAssessment(data, options) {
    return call("DELETE", "/counsel-panel-assessments/{assessmentId}", data, options);
}
/** Delete one synced Daily Best Card comment — DELETE /daily-best-card-comments/{commentId} */
export function deleteDailyBestCardComment(data, options) {
    return call("DELETE", "/daily-best-card-comments/{commentId}", data, options);
}
/** Delete a document — DELETE /doc/documents/{id} */
export function deleteDocument(data, options) {
    return call("DELETE", "/doc/documents/{id}", data, options);
}
/** Delete one saved flow — DELETE /flows/{clientId} */
export function deleteFlow(data, options) {
    return call("DELETE", "/flows/{clientId}", data, options);
}
/** Delete one synced judge decision — DELETE /judge-decisions/{decisionId} */
export function deleteJudgeDecision(data, options) {
    return call("DELETE", "/judge-decisions/{decisionId}", data, options);
}
/** Delete one saved round — DELETE /rounds/{clientId} */
export function deleteRound(data, options) {
    return call("DELETE", "/rounds/{clientId}", data, options);
}
/** Delete one synced round pairing — DELETE /round-pairings/{pairingId} */
export function deleteRoundPairing(data, options) {
    return call("DELETE", "/round-pairings/{pairingId}", data, options);
}
/** Delete one synced speech-document send-log entry — DELETE /speech-send-log/{entryId} */
export function deleteSpeechSendLogEntry(data, options) {
    return call("DELETE", "/speech-send-log/{entryId}", data, options);
}
/** Delete one synced strategy recommendation — DELETE /strategy-recommendations/{recommendationId} */
export function deleteStrategyRecommendation(data, options) {
    return call("DELETE", "/strategy-recommendations/{recommendationId}", data, options);
}
/** List configured OAuth sign-in providers — GET /auth/providers */
export function getAuthProviders(data, options) {
    return call("GET", "/auth/providers", data, options);
}
/** Get historical debate topics and champions — GET /history */
export function getDebateHistory(data, options) {
    return call("GET", "/history", data, options);
}
/** Get the debate terminology dictionary — GET /dictionary */
export function getDictionary(data, options) {
    return call("GET", "/dictionary", data, options);
}
/** Get a single document — GET /doc/documents/{id} */
export function getDocument(data, options) {
    return call("GET", "/doc/documents/{id}", data, options);
}
/** Get one saved flow in full — GET /flows/{clientId} */
export function getFlow(data, options) {
    return call("GET", "/flows/{clientId}", data, options);
}
/** Get debate team rankings and leaderboard — GET /leaderboard */
export function getLeaderboard(data, options) {
    return call("GET", "/leaderboard", data, options);
}
/** Get one saved round in full — GET /rounds/{clientId} */
export function getRound(data, options) {
    return call("GET", "/rounds/{clientId}", data, options);
}
/** Get the current user's account-linked settings — GET /settings */
export function getUserSettings(data, options) {
    return call("GET", "/settings", data, options);
}
/** Get video library metadata — GET /videos/meta */
export function getVideoMeta(data, options) {
    return call("GET", "/videos/meta", data, options);
}
/** Report whether the videos table is seeded — GET /admin/videos/seed */
export function getVideoSeedStatus(data, options) {
    return call("GET", "/admin/videos/seed", data, options);
}
/** Get a YouTube video's transcript — GET /transcript */
export function getVideoTranscript(data, options) {
    return call("GET", "/transcript", data, options);
}
/** List recent YouTube resync runs (admin) — GET /admin/youtube/resync */
export function getYoutubeResyncRuns(data, options) {
    return call("GET", "/admin/youtube/resync", data, options);
}
/** Get YouTube view statistics for the video library — GET /youtube-stats */
export function getYoutubeStats(data, options) {
    return call("GET", "/youtube-stats", data, options);
}
/** Keyset-paginated list of stored round videos (admin) — GET /admin/youtube/videos */
export function listAdminYoutubeVideos(data, options) {
    return call("GET", "/admin/youtube/videos", data, options);
}
/** List the current user's synced coach-material version snapshots — GET /coach-material-versions */
export function listCoachMaterialVersions(data, options) {
    return call("GET", "/coach-material-versions", data, options);
}
/** List the current user's synced coach materials — GET /coach-materials */
export function listCoachMaterials(data, options) {
    return call("GET", "/coach-materials", data, options);
}
/** List the current user's synced counsel-panel assessments — GET /counsel-panel-assessments */
export function listCounselPanelAssessments(data, options) {
    return call("GET", "/counsel-panel-assessments", data, options);
}
/** List the current user's synced Daily Best Card comments — GET /daily-best-card-comments */
export function listDailyBestCardComments(data, options) {
    return call("GET", "/daily-best-card-comments", data, options);
}
/** List the current user's REASON editor documents — GET /doc/documents */
export function listDocuments(data, options) {
    return call("GET", "/doc/documents", data, options);
}
/** List the current user's saved flows (summaries) — GET /flows */
export function listFlows(data, options) {
    return call("GET", "/flows", data, options);
}
/** List the current user's synced judge decisions — GET /judge-decisions */
export function listJudgeDecisions(data, options) {
    return call("GET", "/judge-decisions", data, options);
}
/** Get the full list of human names — GET /names */
export function listNames(data, options) {
    return call("GET", "/names", data, options);
}
/** List the current user's synced round pairings — GET /round-pairings */
export function listRoundPairings(data, options) {
    return call("GET", "/round-pairings", data, options);
}
/** List the current user's saved rounds (summaries) — GET /rounds */
export function listRounds(data, options) {
    return call("GET", "/rounds", data, options);
}
/** Retrieve the cached list of debate schools — GET /schools */
export function listSchools(data, options) {
    return call("GET", "/schools", data, options);
}
/** List the current user's synced speech-document send-log entries — GET /speech-send-log */
export function listSpeechSendLog(data, options) {
    return call("GET", "/speech-send-log", data, options);
}
/** List the current user's synced strategy recommendations — GET /strategy-recommendations */
export function listStrategyRecommendations(data, options) {
    return call("GET", "/strategy-recommendations", data, options);
}
/** Retrieve the cached list of tournament names — GET /tournaments */
export function listTournaments(data, options) {
    return call("GET", "/tournaments", data, options);
}
/** List reported video issues — GET /video-issues */
export function listVideoIssues(data, options) {
    return call("GET", "/video-issues", data, options);
}
/** Get a page of debate videos — GET /videos */
export function listVideos(data, options) {
    return call("GET", "/videos", data, options);
}
/** Pull live flow edits newer than a timestamp — GET /flow-sync */
export function pullFlowEdits(data, options) {
    return call("GET", "/flow-sync", data, options);
}
/** Push one live flow edit — POST /flow-sync */
export function pushFlowEdit(data, options) {
    return call("POST", "/flow-sync", data, options);
}
/** Server-proxied Anthropic Messages completion — POST /reason-ai */
export function reasonAiComplete(data, options) {
    return call("POST", "/reason-ai", data, options);
}
/** Register a cut card's source URL in the shared reuse index — POST /evidence-reuse-check */
export function registerEvidenceReuse(data, options) {
    return call("POST", "/evidence-reuse-check", data, options);
}
/** Report an issue with a video — POST /video-issues */
export function reportVideoIssue(data, options) {
    return call("POST", "/video-issues", data, options);
}
/** Trigger a full resync of round videos (admin) — POST /admin/youtube/resync */
export function resyncYoutubeVideos(data, options) {
    return call("POST", "/admin/youtube/resync", data, options);
}
/** Search debate research cards — GET /search */
export function searchCards(data, options) {
    return call("GET", "/search", data, options);
}
/** Load the bundled video assets into the videos table — POST /admin/videos/seed */
export function seedVideos(data, options) {
    return call("POST", "/admin/videos/seed", data, options);
}
/** Upsert one synced coach material — PUT /coach-materials/{materialId} */
export function syncCoachMaterial(data, options) {
    return call("PUT", "/coach-materials/{materialId}", data, options);
}
/** Upsert one synced coach-material version snapshot — PUT /coach-material-versions/{versionId} */
export function syncCoachMaterialVersion(data, options) {
    return call("PUT", "/coach-material-versions/{versionId}", data, options);
}
/** Upsert one synced counsel-panel assessment — PUT /counsel-panel-assessments/{assessmentId} */
export function syncCounselPanelAssessment(data, options) {
    return call("PUT", "/counsel-panel-assessments/{assessmentId}", data, options);
}
/** Upsert one synced Daily Best Card comment — PUT /daily-best-card-comments/{commentId} */
export function syncDailyBestCardComment(data, options) {
    return call("PUT", "/daily-best-card-comments/{commentId}", data, options);
}
/** Upsert one saved flow — PUT /flows/{clientId} */
export function syncFlow(data, options) {
    return call("PUT", "/flows/{clientId}", data, options);
}
/** Upsert one synced judge decision — PUT /judge-decisions/{decisionId} */
export function syncJudgeDecision(data, options) {
    return call("PUT", "/judge-decisions/{decisionId}", data, options);
}
/** Upsert one saved round — PUT /rounds/{clientId} */
export function syncRound(data, options) {
    return call("PUT", "/rounds/{clientId}", data, options);
}
/** Upsert one synced round pairing — PUT /round-pairings/{pairingId} */
export function syncRoundPairing(data, options) {
    return call("PUT", "/round-pairings/{pairingId}", data, options);
}
/** Upsert one synced speech-document send-log entry — PUT /speech-send-log/{entryId} */
export function syncSpeechSendLogEntry(data, options) {
    return call("PUT", "/speech-send-log/{entryId}", data, options);
}
/** Upsert one synced strategy recommendation — PUT /strategy-recommendations/{recommendationId} */
export function syncStrategyRecommendation(data, options) {
    return call("PUT", "/strategy-recommendations/{recommendationId}", data, options);
}
/** Sync debate videos from YouTube — GET /sync-videos */
export function syncVideos(data, options) {
    return call("GET", "/sync-videos", data, options);
}
/** Update a document's title and/or content — PUT /doc/documents/{id} */
export function updateDocument(data, options) {
    return call("PUT", "/doc/documents/{id}", data, options);
}
/** Update one or more account-linked settings fields — PUT /settings */
export function updateUserSettings(data, options) {
    return call("PUT", "/settings", data, options);
}
//# sourceMappingURL=sdk.js.map