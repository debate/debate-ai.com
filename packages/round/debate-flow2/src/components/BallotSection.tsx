"use client";

import { useState } from "react";
import { computeDroppedArguments, formatDecisionSummary } from "../model";
import type { AiFeedbackResult, RoundData, Side } from "../types";

export interface BallotSectionProps {
  round: RoundData;
  currentStepIdx: number;
  openRouterConnected: boolean;
  aiLoading: boolean;
  aiError: string | null;
  aiResult: AiFeedbackResult | null;
  onSelectWinner: (side: Side) => void;
  onRfdChange: (rfd: string) => void;
  onPrint: () => void;
  onRequestAiSummary: () => void;
}

export function BallotSection({
  round,
  currentStepIdx,
  openRouterConnected,
  aiLoading,
  aiError,
  aiResult,
  onSelectWinner,
  onRfdChange,
  onPrint,
  onRequestAiSummary,
}: BallotSectionProps) {
  const [copyStatus, setCopyStatus] = useState("");
  const [aiCopyStatus, setAiCopyStatus] = useState("");

  const droppedItems = computeDroppedArguments(round, currentStepIdx);

  const copyText = async (text: string, okMsg: string, setTarget: (v: string) => void) => {
    try {
      if (!navigator.clipboard || typeof navigator.clipboard.writeText !== "function") {
        throw new Error("clipboard unavailable");
      }
      await navigator.clipboard.writeText(text);
      setTarget(okMsg);
      window.setTimeout(() => setTarget(""), 2500);
    } catch {
      setTarget("⚠️ Copy failed — clipboard blocked by the browser");
    }
  };

  return (
    <section className="card ballot-card">
      <h2>3 · Your decision</h2>
      <p className="ballot-intro">No perfect flow required. Ask three questions:</p>
      <ol className="ballot-qs">
        <li>
          Which arguments were <b>answered the least</b> (💤 dropped or weakly answered)?
        </li>
        <li>
          Which side <b>extended</b> ➜ their arguments into Summary &amp; Final Focus?
        </li>
        <li>
          In Final Focus, who gave the better <b>weighing</b> bigger, sooner, or more likely impact?
        </li>
      </ol>

      {droppedItems.length > 0 ? (
        <div className="dropped-box">
          <p className="dropped-title">
            🔎 Arguments that look dropped (blank answer box or 💤 mark):
          </p>
          <ul>
            {droppedItems.map((item, idx) => (
              <li key={`${item.side}-${idx}`}>{item.message}</li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="dropped-none">
          ✨ No clearly dropped arguments spotted yet — check for blank answer boxes on each row.
        </p>
      )}

      <div className="winner-row no-print">
        <span>I vote for:</span>
        <button
          type="button"
          className={`btn winner-btn btn-pro${round.winner === "Pro" ? " winner-on" : ""}`}
          aria-pressed={round.winner === "Pro"}
          onClick={() => onSelectWinner("Pro")}
        >
          Pro
        </button>
        <button
          type="button"
          className={`btn winner-btn btn-con${round.winner === "Con" ? " winner-on" : ""}`}
          aria-pressed={round.winner === "Con"}
          onClick={() => onSelectWinner("Con")}
        >
          Con
        </button>
      </div>

      <p className="winner-print">Winner: {round.winner || "__________"}</p>

      <label className="field" htmlFor="flow2-field-rfd">
        <span>Reason for decision (say it in plain words — debaters learn from this!)</span>
        <textarea
          id="flow2-field-rfd"
          className="big-notes"
          rows={4}
          aria-label="Reason for decision"
          placeholder="“I voted ___ because the ___ argument was dropped / extended / weighed better when…”"
          value={round.rfd}
          onChange={(e) => onRfdChange(e.target.value)}
        />
        <div className="notes-print" aria-hidden="true">
          {round.rfd}
        </div>
      </label>

      <div className="ballot-actions no-print">
        <button
          type="button"
          className="btn btn-soft"
          onClick={() => void copyText(formatDecisionSummary(round), "Copied ✓", setCopyStatus)}
        >
          📋 Copy decision summary
        </button>
        <span className="copy-feedback" role="status" aria-live="polite">
          {copyStatus}
        </span>
        <button type="button" className="btn btn-soft" onClick={onPrint}>
          🖨️ Print flow + ballot
        </button>
        <button
          type="button"
          className="btn btn-soft"
          aria-describedby="flow2-ai-summary-note"
          disabled={!openRouterConnected || aiLoading}
          onClick={onRequestAiSummary}
        >
          {aiLoading ? "✨ Asking OpenRouter…" : "✨ AI summary of this round"}
        </button>
      </div>

      <div className="ai-summary no-print">
        <span className="ai-hint" id="flow2-ai-summary-note">
          {openRouterConnected
            ? "Sends the full flow to OpenRouter three times: once for your Reason for Decision and once for each team. All three requests can use credits."
            : "Connect to OpenRouter at the top of the page. Each summary uses three requests on your account: one for your Reason for Decision, one per team."}
        </span>

        {aiError && (
          <p className="ai-error" role="alert">
            {aiError}
          </p>
        )}

        {aiResult && (
          <div className="ai-summary-box">
            <div className="ai-summary-section">
              <h3>Reason for decision</h3>
              <div className="ai-summary-body">{aiResult.rfd}</div>
            </div>
            <div className="ai-summary-section">
              <h3>For Pro</h3>
              <div className="ai-summary-body">{aiResult.proFeedback}</div>
            </div>
            <div className="ai-summary-section">
              <h3>For Con</h3>
              <div className="ai-summary-body">{aiResult.conFeedback}</div>
            </div>

            <div className="ballot-actions">
              <button
                type="button"
                className="btn btn-soft btn-chip"
                onClick={() =>
                  void copyText(
                    `Reason for decision\n${aiResult.rfd}\n\nFor Pro\n${aiResult.proFeedback}\n\nFor Con\n${aiResult.conFeedback}`,
                    "All copied",
                    setAiCopyStatus,
                  )
                }
              >
                Copy all
              </button>
              <button
                type="button"
                className="btn btn-soft btn-chip"
                onClick={() => void copyText(aiResult.rfd, "RFD copied", setAiCopyStatus)}
              >
                Copy RFD
              </button>
              <button
                type="button"
                className="btn btn-soft btn-chip"
                onClick={() =>
                  void copyText(aiResult.proFeedback, "Pro feedback copied", setAiCopyStatus)
                }
              >
                Copy Pro feedback
              </button>
              <button
                type="button"
                className="btn btn-soft btn-chip"
                onClick={() =>
                  void copyText(aiResult.conFeedback, "Con feedback copied", setAiCopyStatus)
                }
              >
                Copy Con feedback
              </button>
              {aiCopyStatus && (
                <span className="copy-feedback" role="status" aria-live="polite">
                  {aiCopyStatus}
                </span>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
