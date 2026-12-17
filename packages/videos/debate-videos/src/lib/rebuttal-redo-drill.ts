/**
 * @fileoverview The video page half of a Rebuttal Playlists drill (the "Your
 * drills" cards on the practice page, `@debate-ai/practice-rounds`'
 * `rebuttal-playlists/`): the student opens the round's video page with
 * `?redo=<drillId>`, sees the AI's top 3 simulated redos of their side's last
 * rebuttal, then records the whole speech themselves — that recording counts
 * as the redo and is turned in to the drill.
 *
 * This file is the pure part: which speech is redone, how long the recording
 * must be, where the recording and its transcript are kept, and the calls to
 * `/api/rebuttal-drills`. The wire shapes are restated here, narrowed to what
 * this page reads, because this package does not depend on the practice one;
 * `test/rebuttal-redo-drill.test.ts` holds the two together.
 * @module lib/rebuttal-redo-drill
 */

import { loadSpokenTranscript } from "@debate-ai/timer";
import type { RoundSpeech } from "./round-speeches";
import type { AlternativeResponse, SpeechOutcomeSimulation } from "./speech-outcomes";
import { speakerSwing } from "./speech-outcomes";
import { topRedoAlternatives } from "./speech-redo";

/** The query parameter that opens a drill's redo panel on the watch page. */
export const REDO_PARAM = "redo";

/** Shortest recording that counts as a redone rebuttal, in seconds (same as the practice page's rule). */
export const MIN_RECORDED_REDO_SECONDS = 60;

const DRILLS_API = "/api/rebuttal-drills";

export type DrillSide = "aff" | "neg";

/** The part of a drill the video page reads. */
export interface RedoDrill {
  id: string;
  videoId: string;
  /** The video's title, which stands in for the resolution. */
  topic: string;
  /** "2NR", "2AR", "Final Focus (…)". */
  speech: string;
  status: "waiting" | "writing" | "judging" | "complete" | "cancelled";
  vsAi: boolean;
  viewerSide: DrillSide;
  aff: { submitted: boolean; recorded: boolean };
  neg: { submitted: boolean; recorded: boolean };
}

/** The viewer's own seat of a drill. */
export function viewerSeat(drill: RedoDrill): RedoDrill["aff"] {
  return drill.viewerSide === "aff" ? drill.aff : drill.neg;
}

/** Whether the viewer can still redo this drill's rebuttal. */
export function redoOpen(drill: RedoDrill): boolean {
  return (drill.status === "waiting" || drill.status === "writing") && !viewerSeat(drill).submitted;
}

/** The drill id a watch page URL asks for, or `null`. */
export function redoDrillIdFromSearch(search: string): string | null {
  const id = new URLSearchParams(search).get(REDO_PARAM)?.trim();
  return id && /^[\w-]{1,64}$/.test(id) ? id : null;
}

/**
 * The speech to redo: the last real speech (not a cross-examination) given by
 * `side`, which is each side's closing rebuttal in every format. `-1` when the
 * round's speeches don't include one for that side.
 */
export function redoSpeechIndex(speeches: readonly RoundSpeech[], side: DrillSide): number {
  for (let i = speeches.length - 1; i >= 0; i--) {
    const speech = speeches[i];
    if (speech.isSpeech && speech.side === side) return i;
  }
  return -1;
}

/**
 * The round's speeches with the redone one in them: for a round nobody wrote
 * up (so no speech of the student's side is listed) a stand-in for their
 * closing rebuttal is added, which the AI then reasons about from the round's
 * captions.
 */
export function withRedoSpeech(
  speeches: readonly RoundSpeech[],
  side: DrillSide,
  label: string,
): { speeches: RoundSpeech[]; index: number } {
  const found = redoSpeechIndex(speeches, side);
  if (found >= 0) return { speeches: [...speeches], index: found };
  const standIn: RoundSpeech = {
    key: `REDO#${side}`,
    label,
    heading: label,
    side,
    isSpeech: true,
    startSeconds: null,
    parts: {},
  };
  return { speeches: [...speeches, standIn], index: speeches.length };
}

/** A simulated redo: one alternative, with how much it helps the speaker. */
export interface SimulatedRedo {
  /** Index into the simulation's alternatives. */
  index: number;
  alternative: AlternativeResponse;
  /** Win-probability points gained for the speaker over the speech as given. */
  swing: number;
}

/** The simulation's top `limit` redos for the speaker, most helpful first (ties keep the AI's order). */
export function topSimulatedRedos(
  side: RoundSpeech["side"],
  simulation: SpeechOutcomeSimulation,
  limit = 3,
): SimulatedRedo[] {
  const swings = simulation.alternatives.map((alternative) => speakerSwing(side, simulation.actual.ballot, alternative.ballot));
  return [...topRedoAlternatives(swings, limit)]
    .map((index) => ({ index, alternative: simulation.alternatives[index], swing: swings[index] }))
    .sort((a, b) => b.swing - a.swing || a.index - b.index);
}

/** The recorder's per-drill name, so the take never overwrites a round's or another redo's. */
export function redoRecordingName(drillId: string): string {
  return `rebuttal-redo:${drillId}`;
}

/** What the recorder has saved for a drill's redo. */
export interface SavedRedoRecording {
  seconds: number;
  /** What the browser's speech recognition caught while recording ("" when it couldn't). */
  transcript: string;
}

/** The saved recording of a drill's redo, or `null` when nothing is recorded yet. */
export function readSavedRedoRecording(drillId: string): SavedRedoRecording | null {
  const name = redoRecordingName(drillId);
  try {
    const raw = window.localStorage.getItem(`debate-recording-${name}`);
    if (!raw) return null;
    const saved = JSON.parse(raw) as { durationSeconds?: unknown };
    const seconds = typeof saved.durationSeconds === "number" && Number.isFinite(saved.durationSeconds) ? saved.durationSeconds : 0;
    return { seconds, transcript: loadSpokenTranscript(name)?.text.trim() ?? "" };
  } catch {
    return null;
  }
}

/** Whether a saved recording is long enough to count as the redo. */
export function recordingCounts(recording: SavedRedoRecording | null): boolean {
  return !!recording && recording.seconds >= MIN_RECORDED_REDO_SECONDS;
}

export interface RedoDrillClientOptions {
  /** Injected for tests; defaults to the global `fetch`. */
  fetchImpl?: typeof fetch;
}

async function errorFrom(response: Response, fallback: string): Promise<Error> {
  try {
    const payload = (await response.json()) as { error?: unknown };
    if (typeof payload?.error === "string" && payload.error) return new Error(payload.error);
  } catch {
    // Not JSON; the fallback says enough.
  }
  return new Error(fallback);
}

/** The drill as its debater sees it; `null` when the reader is signed out. */
export async function fetchRedoDrill(id: string, options: RedoDrillClientOptions = {}): Promise<RedoDrill | null> {
  const doFetch = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const response = await doFetch(`${DRILLS_API}/${encodeURIComponent(id)}`, { cache: "no-store" });
  if (response.status === 401) return null;
  if (!response.ok) throw await errorFrom(response, "Could not load this drill.");
  return ((await response.json()) as { drill: RedoDrill }).drill;
}

/** Turns the recording in as the drill's redone rebuttal; returns the drill updated. */
export async function submitRecordedRedo(
  id: string,
  recording: SavedRedoRecording,
  options: RedoDrillClientOptions = {},
): Promise<RedoDrill> {
  const doFetch = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const transcript = recording.transcript.trim();
  const response = await doFetch(`${DRILLS_API}/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      action: "submit",
      recorded: true,
      recordingSeconds: Math.round(recording.seconds),
      ...(transcript ? { text: transcript.slice(0, 7000) } : {}),
    }),
  });
  if (!response.ok) throw await errorFrom(response, "Could not turn in your recording.");
  return ((await response.json()) as { drill: RedoDrill }).drill;
}
