/**
 * @fileoverview Compatibility re-exports for Response AI (formerly speech
 * fallacy analysis). Prefer importing from `./response-ai` in new code.
 *
 * @module round/speech-fallacy-ai
 */

export {
  DEFAULT_RESPONSE_AI_PROMPT,
  DEFAULT_RESPONSE_AI_SETTINGS,
  DEFAULT_RESPONSE_AI_TOP_N,
  DEFAULT_SPEECH_FALLACY_PROMPT,
  MAX_RESPONSE_AI_SPEECH_CHARS,
  MAX_SPEECH_FALLACY_CHARS,
  buildResponseAiUserPrompt,
  buildSpeechFallacyUserPrompt,
  extractResponseAiKeywords,
  mergeResponseAiHits,
  parseResponseAiResponse,
  parseSpeechFallacyAiResponse,
  rankResponseAiHits,
  type ResponseAiArgument,
  type ResponseAiCaselistEvidence,
  type ResponseAiCaselistHit,
  type ResponseAiOption,
  type ResponseAiResult,
  type ResponseAiSettings,
  type SpeechFallacyAnalysisResult,
  type SpeechFallacyFlaw,
} from "./response-ai";
