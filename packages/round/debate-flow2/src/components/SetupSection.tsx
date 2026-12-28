"use client";

import { DEFAULT_NSDA_TOPIC, formatDuration } from "../model";
import { PREP_SECONDS } from "../speeches";
import type { NsdaTopic, RoundData, Side, StepGuide } from "../types";

export interface SetupSectionProps {
  round: RoundData;
  nsdaTopic: NsdaTopic;
  guide: StepGuide;
  stepCount: number;
  saveFailed: boolean;
  speechSecs: number;
  speechRunning: boolean;
  proPrepSecs: number;
  conPrepSecs: number;
  activePrep: Side | null;
  timerAnnouncement: string;
  onTopicChange: (value: string) => void;
  onUseNsdaTopic: () => void;
  onProTeamChange: (value: string) => void;
  onConTeamChange: (value: string) => void;
  onToggleSpeechTimer: () => void;
  onResetSpeechTimer: () => void;
  onTogglePrep: (side: Side) => void;
  onResetPrep: (side: Side) => void;
  onPrevStep: () => void;
  onNextStep: () => void;
}

export function SetupSection({
  round,
  nsdaTopic = DEFAULT_NSDA_TOPIC,
  guide,
  stepCount,
  saveFailed,
  speechSecs,
  speechRunning,
  proPrepSecs,
  conPrepSecs,
  activePrep,
  timerAnnouncement,
  onTopicChange,
  onUseNsdaTopic,
  onProTeamChange,
  onConTeamChange,
  onToggleSpeechTimer,
  onResetSpeechTimer,
  onTogglePrep,
  onResetPrep,
  onPrevStep,
  onNextStep,
}: SetupSectionProps) {
  const topicMatchesNsda = round.topic.trim() === nsdaTopic.resolution.trim();
  const speechDone = speechSecs === 0;

  return (
    <section className="card setup-card">
      <h2>
        <span className="card-ico" aria-hidden="true" />
        1 · Set up the round
        {saveFailed ? (
          <span className="saved-note saved-note-failed">
            ⚠️ Not saved — this browser is blocking or out of storage; copy anything important
            before closing
          </span>
        ) : (
          <span className="saved-note">✓ auto-saves on this device</span>
        )}
      </h2>

      <div className="setup-layout">
        <div className="setup-grid">
          <label className="field field-wide" htmlFor="flow2-field-topic">
            <span>Resolution / topic</span>
            <textarea
              id="flow2-field-topic"
              className="field-topic-textarea"
              rows={2}
              placeholder="Resolved: …"
              value={round.topic}
              onChange={(e) => onTopicChange(e.target.value)}
            />
          </label>

          <div className="field-wide topic-row no-print">
            <p className="topic-note">
              🌸 NSDA · {nsdaTopic.period} · retrieved {nsdaTopic.retrieved} ·{" "}
              speechanddebate.org/topics
            </p>
            {!topicMatchesNsda && (
              <button
                type="button"
                className="btn btn-soft btn-chip"
                onClick={onUseNsdaTopic}
              >
                Use current NSDA resolution
              </button>
            )}
          </div>

          <label className="field" htmlFor="flow2-field-pro">
            <span>Pro team</span>
            <input
              id="flow2-field-pro"
              type="text"
              placeholder="School / speaker names"
              value={round.pro_team}
              onChange={(e) => onProTeamChange(e.target.value)}
            />
          </label>

          <label className="field" htmlFor="flow2-field-con">
            <span>Con team</span>
            <input
              id="flow2-field-con"
              type="text"
              placeholder="School / speaker names"
              value={round.con_team}
              onChange={(e) => onConTeamChange(e.target.value)}
            />
          </label>
        </div>

        <div className="bubble-wrap no-print">
          <div className="bubble">
            <p className="bubble-title">
              {guide.title}{" "}
              <span className="bubble-time">· {guide.minutes} min</span>
            </p>
            <p className="bubble-main">{guide.main}</p>
            <ul className="bubble-list">
              <li>
                <b>Listen for: </b>
                {guide.listenFor}
              </li>
              <li>
                <b>Write: </b>
                {guide.write}
              </li>
              <li>
                <b>Watch out: </b>
                {guide.watchOut}
              </li>
            </ul>
          </div>
        </div>

        <div className="timer-box no-print">
          <div className="timer-head">
            <div className="timer-readout">
              <span className="timer-label">{guide.title}</span>
              <span
                className={`timer-digits${speechDone ? " timer-done" : ""}`}
                role="timer"
                aria-label={`${guide.title} ${formatDuration(speechSecs)} remaining`}
              >
                {formatDuration(speechSecs)}
              </span>
            </div>
            <div className="timer-btns">
              <button
                type="button"
                className="btn btn-main timer-toggle"
                onClick={onToggleSpeechTimer}
              >
                {speechRunning ? "⏸ Pause" : "▶ Start"}
              </button>
              <button
                type="button"
                className="btn btn-soft"
                onClick={onResetSpeechTimer}
              >
                ↺ Reset
              </button>
            </div>
          </div>

          <span className="sr-only" role="status" aria-live="polite">
            {timerAnnouncement}
          </span>

          <div className="prep-row">
            <span className="prep-title">
              Prep left <span className="prep-sub">(3m/team)</span>
            </span>

            <div className="prep-group">
              <button
                type="button"
                className={`btn btn-chip btn-pro prep-main${activePrep === "Pro" ? " chip-on" : ""}`}
                aria-pressed={activePrep === "Pro"}
                onClick={() => onTogglePrep("Pro")}
              >
                Pro · {formatDuration(proPrepSecs)} · {activePrep === "Pro" ? "❚❚" : "▶"}
              </button>
              <button
                type="button"
                className="btn btn-chip prep-reset"
                disabled={proPrepSecs === PREP_SECONDS && activePrep !== "Pro"}
                aria-label="Reset only Pro prep back to 3:00"
                title="Reset only Pro prep back to 3:00"
                onClick={() => onResetPrep("Pro")}
              >
                ↺
              </button>
            </div>

            <div className="prep-group">
              <button
                type="button"
                className={`btn btn-chip btn-con prep-main${activePrep === "Con" ? " chip-on" : ""}`}
                aria-pressed={activePrep === "Con"}
                onClick={() => onTogglePrep("Con")}
              >
                Con · {formatDuration(conPrepSecs)} · {activePrep === "Con" ? "❚❚" : "▶"}
              </button>
              <button
                type="button"
                className="btn btn-chip prep-reset"
                disabled={conPrepSecs === PREP_SECONDS && activePrep !== "Con"}
                aria-label="Reset only Con prep back to 3:00"
                title="Reset only Con prep back to 3:00"
                onClick={() => onResetPrep("Con")}
              >
                ↺
              </button>
            </div>
          </div>

          <div className="step-nav">
            <button
              type="button"
              className="btn btn-soft"
              disabled={guide.step <= 0}
              onClick={onPrevStep}
            >
              ⬅ Prev speech
            </button>
            <button
              type="button"
              className="btn btn-main"
              disabled={guide.step >= stepCount - 1}
              onClick={onNextStep}
            >
              Next speech ➜
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
