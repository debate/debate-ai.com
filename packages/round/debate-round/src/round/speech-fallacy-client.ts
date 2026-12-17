/**
 * @fileoverview Compatibility re-exports for Response AI networking (formerly
 * speech fallacy analysis). Prefer `./response-ai-client` in new code.
 *
 * @module round/speech-fallacy-client
 */

export {
  fetchResponseAiCaselistEvidence,
  requestResponseAiAnalysis,
  requestSpeechFallacyAnalysis,
} from "./response-ai-client";
