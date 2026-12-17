/**
 * @fileoverview Builds a round's flow chart the same way the watch page's
 * "Flow chart" modal does: outline the last four team speeches that still
 * need an LLM summary, then send every outline through
 * {@link FLOW_CHART_SYSTEM_PROMPT} / {@link buildFlowChartPrompt}.
 *
 * Shared by the modal and the Live flow rewatch tab so both stay on one
 * prompt path.
 * @module lib/generate-round-flow-chart
 */

import {
  DEFAULT_FLOW_CHART_INSTRUCTIONS,
  flowChartOutlines,
  speechesToSummarize,
  type DebateFlowChart,
} from "./debate-flow-chart";
import type { RoundSpeech } from "./round-speeches";
import type { RoundContext } from "./speech-outcomes";
import { requestFlowChart, requestSpeechSummary } from "./speech-ai-client";
import type { SharedVideoAi } from "./shared-video-ai";
import { readSpeechSummaries, writeSpeechSummary } from "../state/speechAiCache";
import { shareVideoAiResult } from "../state/sharedVideoAi";

export type RoundFlowProgress =
  | { step: "idle" }
  | { step: "summarizing"; done: number; total: number; label: string }
  | { step: "charting" };

export interface GenerateRoundFlowChartInput {
  videoId: string;
  speeches: RoundSpeech[];
  /** Outlines already known (shared store + this browser). */
  outlines?: Record<string, string | undefined>;
  videoTitle?: string;
  round?: RoundContext;
  /** Editable modal instructions; Live flow always uses the default. */
  instructions?: string;
  /** Summarize every team speech, not just the last four. */
  summarizeAll?: boolean;
  signal?: AbortSignal;
  onProgress?: (progress: RoundFlowProgress) => void;
}

export interface GenerateRoundFlowChartResult {
  chart: DebateFlowChart;
  /** Speeches whose summary failed and were sent as raw captions instead. */
  warning?: string;
}

/**
 * Outlines missing last-N speeches, then builds the mind map. Writes each new
 * outline to this browser and offers it to the shared store; the caller saves
 * the chart.
 */
export async function generateRoundFlowChart(
  input: GenerateRoundFlowChartInput,
): Promise<GenerateRoundFlowChartResult> {
  const instructions = input.instructions?.trim() || DEFAULT_FLOW_CHART_INSTRUCTIONS;
  // Outlines from the shared store may be sparse; summaries from this browser are always strings.
  const current: Record<string, string | undefined> = {
    ...input.outlines,
    ...readSpeechSummaries(input.videoId),
  };
  const missing = speechesToSummarize(input.speeches, current, { all: input.summarizeAll });
  const failed: Array<{ key: string; label: string; reason: string }> = [];

  for (const [index, speech] of missing.entries()) {
    input.onProgress?.({ step: "summarizing", done: index, total: missing.length, label: speech.label });
    try {
      const outline = await requestSpeechSummary(
        {
          heading: speech.heading,
          side: speech.side,
          transcript: speech.parts.transcript ?? "",
          videoTitle: input.videoTitle,
          format: input.round?.format,
        },
        { signal: input.signal },
      );
      current[speech.key] = outline;
      writeSpeechSummary(input.videoId, speech.key, outline);
      void shareVideoAiResult(input.videoId, { kind: "summary", key: speech.key, data: outline });
    } catch (summaryError) {
      if (input.signal?.aborted) throw summaryError;
      const reason = summaryError instanceof Error ? summaryError.message : String(summaryError);
      failed.push({ key: speech.key, label: speech.label, reason });
      if (/sign in|limit/i.test(reason)) throw summaryError;
    }
  }

  const outlined = flowChartOutlines(
    input.speeches,
    current,
    new Set(failed.map((entry) => entry.key)),
  );
  if (outlined.length === 0) {
    throw new Error(
      "No speech has a transcript or LLM summary yet. Turn on captions or run Detect speeches, then try again.",
    );
  }

  input.onProgress?.({ step: "charting" });
  const chart = await requestFlowChart(
    {
      instructions,
      speeches: outlined,
      videoTitle: input.videoTitle,
      format: input.round?.format,
      aff: input.round?.aff,
      neg: input.round?.neg,
    },
    { signal: input.signal },
  );

  let warning: string | undefined;
  if (failed.length > 0) {
    const reasons = [...new Set(failed.map((entry) => entry.reason))].join(" ");
    warning = `Couldn't summarize ${failed.map((entry) => entry.label).join(", ")} after 3 tries (${reasons}), so the chart read their captions instead.`;
  }
  return { chart, warning };
}

/** Prefer this browser's chart, then the shared hourly / first-viewer one. */
export function resolveStoredFlowChart(
  videoId: string,
  shared: Pick<SharedVideoAi, "flowChart" | "summaries">,
  readSaved: (videoId: string) => DebateFlowChart | null,
): DebateFlowChart | null {
  return readSaved(videoId) ?? shared.flowChart ?? null;
}
