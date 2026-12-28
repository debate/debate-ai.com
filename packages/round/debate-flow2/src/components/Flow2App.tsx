"use client";

import "../styles/flow2.css";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  DEFAULT_NSDA_TOPIC,
  addArgumentRow,
  addItemAfter,
  createBlankRound,
  createExampleRound,
  createReplyInNextColumn,
  cycleItemTag,
  deleteArgumentRow,
  removeItem,
  roundHasContent,
  toggleItemMark,
  unlinkItemReply,
  updateItemText,
} from "../model";
import {
  clearOpenRouterKey,
  completeOpenRouterCallback,
  getStoredOpenRouterKey,
  requestRoundAiFeedback,
  startOpenRouterOAuth,
} from "../openrouter";
import { playTimerChime } from "../sound";
import { PREP_SECONDS, getStepGuide, getStepsForOrder } from "../speeches";
import {
  DEFAULT_PROGRESS,
  STORAGE_KEY_REVISION,
  loadRoundFromStorage,
  readRevision,
  saveProgressToStorage,
  saveRoundToStorage,
} from "../storage";
import type {
  AiFeedbackResult,
  CellMark,
  ConfirmDialogState,
  NsdaTopic,
  RoundData,
  SavedProgress,
  SaveWarningKind,
  SheetTab,
  Side,
  SpeakingOrder,
} from "../types";
import { BallotSection } from "./BallotSection";
import { ConfirmDialog } from "./ConfirmDialog";
import { FlowSheet } from "./FlowSheet";
import { SetupSection } from "./SetupSection";

const FONTS_LINK_ID = "flow2-google-fonts";
const FONTS_HREF =
  "https://fonts.googleapis.com/css2?family=Fredoka:wght@400;500;600;700&family=Nunito:ital,wght@0,400;0,600;0,700;0,800;1,400&display=swap";

export interface Flow2AppProps {
  /** Optional custom current NSDA topic (defaults to bundled current resolution). */
  nsdaTopic?: NsdaTopic;
}

export function Flow2App({ nsdaTopic = DEFAULT_NSDA_TOPIC }: Flow2AppProps) {
  const [round, setRound] = useState<RoundData>(() => createBlankRound(nsdaTopic.resolution));
  const [step, setStep] = useState<number>(DEFAULT_PROGRESS.step);
  const [tab, setTab] = useState<SheetTab>(DEFAULT_PROGRESS.tab);
  const [focusMode, setFocusMode] = useState<boolean>(DEFAULT_PROGRESS.focus_mode);

  // Timers
  const [speechSecs, setSpeechSecs] = useState<number>(DEFAULT_PROGRESS.speech_secs);
  const [speechRunning, setSpeechRunning] = useState<boolean>(false);
  const [proPrepSecs, setProPrepSecs] = useState<number>(DEFAULT_PROGRESS.pro_prep_secs);
  const [conPrepSecs, setConPrepSecs] = useState<number>(DEFAULT_PROGRESS.con_prep_secs);
  const [activePrep, setActivePrep] = useState<Side | null>(null);
  const [timerAnnouncement, setTimerAnnouncement] = useState<string>("");

  // Persistence & conflict state
  const [hydrated, setHydrated] = useState<boolean>(false);
  const [saveFailed, setSaveFailed] = useState<boolean>(false);
  const [saveWarning, setSaveWarning] = useState<SaveWarningKind>(null);
  const revisionRef = useRef<number>(0);
  const dirtyRef = useRef<boolean>(false);
  const roundRef = useRef<RoundData>(round);
  roundRef.current = round;

  // Focus handoff for Enter / Backspace / Reply item creation
  const [focusItemRequest, setFocusItemRequest] = useState<{
    sheet: Side;
    rowId: number;
    speechIndex: number;
    itemId: number;
  } | null>(null);

  // Modal confirmation
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);

  // OpenRouter AI feedback state
  const [openRouterKey, setOpenRouterKey] = useState<string | null>(null);
  const [orStatus, setOrStatus] = useState<{ text: string; error?: boolean } | null>(null);
  const [aiLoading, setAiLoading] = useState<boolean>(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<AiFeedbackResult | null>(null);

  // Timestamp refs for drift-free countdown
  const timerTargetEndRef = useRef<number>(0);

  // Load Fredoka + Nunito fonts non-blockingly on client mount
  useEffect(() => {
    if (typeof document === "undefined") return;
    if (document.getElementById(FONTS_LINK_ID)) return;
    const link = document.createElement("link");
    link.id = FONTS_LINK_ID;
    link.rel = "stylesheet";
    link.href = FONTS_HREF;
    document.head.appendChild(link);
  }, []);

  // Hydrate saved round + progress + OpenRouter key on client mount
  useEffect(() => {
    const loaded = loadRoundFromStorage();
    setRound(loaded.round);
    setStep(loaded.progress.step);
    setTab(loaded.progress.tab);
    setFocusMode(loaded.progress.focus_mode);
    setSpeechSecs(loaded.progress.speech_secs);
    setProPrepSecs(loaded.progress.pro_prep_secs);
    setConPrepSecs(loaded.progress.con_prep_secs);
    revisionRef.current = loaded.revision;
    setSaveWarning(loaded.warning);
    setHydrated(true);

    const existingKey = getStoredOpenRouterKey();
    if (existingKey) {
      setOpenRouterKey(existingKey);
    }

    void completeOpenRouterCallback().then((result) => {
      if (!result) return;
      if (result.connected && result.key) {
        setOpenRouterKey(result.key);
        setOrStatus({ text: result.message });
      } else {
        setOrStatus({ text: result.message, error: true });
      }
    });
  }, []);

  // Watch for another tab saving a newer revision
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY_REVISION) {
        const latest = readRevision();
        if (latest > revisionRef.current) {
          setSaveWarning("stale-tab");
        }
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const flushRoundSave = useCallback((force = false) => {
    if (!force && (saveWarning !== null || !dirtyRef.current)) return;
    const result = saveRoundToStorage(roundRef.current, revisionRef.current, force);
    if (result.conflict) {
      setSaveWarning("stale-tab");
      return;
    }
    if (result.ok) {
      revisionRef.current = result.revision;
      dirtyRef.current = false;
      setSaveFailed(false);
      if (force) setSaveWarning(null);
    } else {
      setSaveFailed(true);
    }
  }, [saveWarning]);

  // Debounced auto-save for round changes
  useEffect(() => {
    if (!hydrated || saveWarning !== null || !dirtyRef.current) return;
    const timer = window.setTimeout(() => {
      flushRoundSave(false);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [round, hydrated, saveWarning, flushRoundSave]);

  // Flush round on pagehide / blur / visibilitychange
  useEffect(() => {
    if (typeof window === "undefined") return;
    const flush = () => flushRoundSave(false);
    const onVis = () => {
      if (document.visibilityState === "hidden") flush();
    };
    window.addEventListener("pagehide", flush);
    window.addEventListener("blur", flush);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("blur", flush);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [flushRoundSave]);

  // Persist UI progress
  useEffect(() => {
    if (!hydrated) return;
    const progress: SavedProgress = {
      step,
      tab,
      focus_mode: focusMode,
      speech_secs: speechSecs,
      pro_prep_secs: proPrepSecs,
      con_prep_secs: conPrepSecs,
    };
    saveProgressToStorage(progress);
  }, [hydrated, step, tab, focusMode, speechSecs, proPrepSecs, conPrepSecs]);

  const mutateRound = useCallback((updater: (prev: RoundData) => RoundData) => {
    dirtyRef.current = true;
    setRound((prev) => {
      const next = updater(prev);
      roundRef.current = next;
      return next;
    });
  }, []);

  const handleUpdateItemText = useCallback(
    (sheet: Side, rowId: number, speechIndex: number, itemId: number, text: string) => {
      mutateRound((prev) => updateItemText(prev, sheet, rowId, speechIndex, itemId, text));
    },
    [mutateRound],
  );

  const handleAddItemAfter = useCallback(
    (sheet: Side, rowId: number, speechIndex: number, afterItemId: number) => {
      const res = addItemAfter(roundRef.current, sheet, rowId, speechIndex, afterItemId);
      dirtyRef.current = true;
      roundRef.current = res.round;
      setRound(res.round);
      setFocusItemRequest({ sheet, rowId, speechIndex, itemId: res.newItemId });
    },
    [],
  );

  const handleRemoveItem = useCallback(
    (sheet: Side, rowId: number, speechIndex: number, itemId: number) => {
      const res = removeItem(roundRef.current, sheet, rowId, speechIndex, itemId);
      dirtyRef.current = true;
      roundRef.current = res.round;
      setRound(res.round);
      if (res.focusItemId !== null) {
        setFocusItemRequest({ sheet, rowId, speechIndex, itemId: res.focusItemId });
      }
    },
    [],
  );

  const handleCycleItemTag = useCallback(
    (sheet: Side, rowId: number, speechIndex: number, itemId: number) => {
      mutateRound((prev) => cycleItemTag(prev, sheet, rowId, speechIndex, itemId));
    },
    [mutateRound],
  );

  const handleToggleItemMark = useCallback(
    (
      sheet: Side,
      rowId: number,
      speechIndex: number,
      itemId: number,
      mark: Exclude<CellMark, "None">,
    ) => {
      mutateRound((prev) => toggleItemMark(prev, sheet, rowId, speechIndex, itemId, mark));
    },
    [mutateRound],
  );

  const handleReplyToItem = useCallback(
    (sheet: Side, rowId: number, speechIndex: number, itemId: number) => {
      const res = createReplyInNextColumn(roundRef.current, sheet, rowId, speechIndex, itemId);
      if (!res) return;
      dirtyRef.current = true;
      roundRef.current = res.round;
      setRound(res.round);
      setFocusItemRequest({
        sheet,
        rowId,
        speechIndex: res.targetSpeechIndex,
        itemId: res.targetItemId,
      });
    },
    [],
  );

  const handleUnlinkReply = useCallback(
    (sheet: Side, rowId: number, speechIndex: number, itemId: number) => {
      mutateRound((prev) => unlinkItemReply(prev, sheet, rowId, speechIndex, itemId));
    },
    [mutateRound],
  );

  const handleAddRow = useCallback(
    (sheet: Side) => {
      mutateRound((prev) => addArgumentRow(prev, sheet));
    },
    [mutateRound],
  );

  const handleDeleteRow = useCallback(
    (sheet: Side, rowId: number) => {
      mutateRound((prev) => deleteArgumentRow(prev, sheet, rowId));
    },
    [mutateRound],
  );

  const steps = getStepsForOrder(round.speaking_order);
  const guide = getStepGuide(round.speaking_order, step);

  // Drift-free interval tick for speech timer or active prep timer
  useEffect(() => {
    if (!speechRunning && activePrep === null) return;
    const interval = window.setInterval(() => {
      const remaining = Math.max(0, Math.ceil((timerTargetEndRef.current - Date.now()) / 1000));
      if (speechRunning) {
        setSpeechSecs(remaining);
        if (remaining === 0) {
          setSpeechRunning(false);
          setTimerAnnouncement(`Time! ${guide.title} has finished.`);
          playTimerChime();
        }
      } else if (activePrep === "Pro") {
        setProPrepSecs(remaining);
        if (remaining === 0) {
          setActivePrep(null);
          setTimerAnnouncement("Time! Pro prep has finished.");
          playTimerChime();
        }
      } else if (activePrep === "Con") {
        setConPrepSecs(remaining);
        if (remaining === 0) {
          setActivePrep(null);
          setTimerAnnouncement("Time! Con prep has finished.");
          playTimerChime();
        }
      }
    }, 200);
    return () => window.clearInterval(interval);
  }, [speechRunning, activePrep, guide.title]);

  const goToStep = useCallback(
    (nextStep: number, orderOverride?: SpeakingOrder) => {
      const order = orderOverride ?? round.speaking_order;
      const clamped = Math.max(0, Math.min(getStepsForOrder(order).length - 1, nextStep));
      const nextGuide = getStepGuide(order, clamped);
      setStep(clamped);
      setSpeechRunning(false);
      setSpeechSecs(nextGuide.seconds);
      if (nextGuide.defaultSheet && tab !== "Both") {
        setTab(nextGuide.defaultSheet);
      }
    },
    [round.speaking_order, tab],
  );

  const handleToggleSpeechTimer = () => {
    if (speechRunning) {
      setSpeechRunning(false);
      return;
    }
    const startFrom = speechSecs > 0 ? speechSecs : guide.seconds;
    setActivePrep(null);
    setSpeechSecs(startFrom);
    timerTargetEndRef.current = Date.now() + startFrom * 1000;
    setSpeechRunning(true);
  };

  const handleResetSpeechTimer = () => {
    setSpeechRunning(false);
    setSpeechSecs(guide.seconds);
    setTimerAnnouncement("");
  };

  const handleTogglePrep = (side: Side) => {
    if (activePrep === side) {
      setActivePrep(null);
      return;
    }
    const currentSecs = side === "Pro" ? proPrepSecs : conPrepSecs;
    if (currentSecs <= 0) return;
    setSpeechRunning(false);
    timerTargetEndRef.current = Date.now() + currentSecs * 1000;
    setActivePrep(side);
  };

  const handleResetPrep = (side: Side) => {
    const doReset = () => {
      if (activePrep === side) setActivePrep(null);
      if (side === "Pro") setProPrepSecs(PREP_SECONDS);
      else setConPrepSecs(PREP_SECONDS);
    };
    const currentSecs = side === "Pro" ? proPrepSecs : conPrepSecs;
    if (currentSecs < PREP_SECONDS - 5) {
      setConfirmDialog({
        title: `Reset ${side} prep timer?`,
        description: `Reset only ${side} prep back to 3:00.`,
        confirmLabel: `Reset ${side} prep`,
        cancelLabel: "Keep prep time",
        danger: true,
        onConfirm: doReset,
      });
    } else {
      doReset();
    }
  };

  const handleSpeakingOrderChange = (nextOrder: SpeakingOrder) => {
    if (nextOrder === round.speaking_order) return;
    mutateRound((prev) => ({ ...prev, speaking_order: nextOrder }));
    const nextGuide = getStepGuide(nextOrder, step);
    setSpeechRunning(false);
    setSpeechSecs(nextGuide.seconds);
    if (nextGuide.defaultSheet && tab !== "Both") {
      setTab(nextGuide.defaultSheet);
    }
  };

  const loadNewRound = () => {
    const fresh = createBlankRound(nsdaTopic.resolution);
    dirtyRef.current = true;
    setRound(fresh);
    setStep(0);
    setTab("Pro");
    setSpeechRunning(false);
    setSpeechSecs(getStepGuide("ProFirst", 0).seconds);
    setActivePrep(null);
    setProPrepSecs(PREP_SECONDS);
    setConPrepSecs(PREP_SECONDS);
    setAiResult(null);
    setAiError(null);
    setTimerAnnouncement("");
  };

  const loadExample = () => {
    const example = createExampleRound();
    dirtyRef.current = true;
    setRound(example);
    setStep(0);
    setTab("Pro");
    setSpeechRunning(false);
    setSpeechSecs(getStepGuide("ProFirst", 0).seconds);
    setActivePrep(null);
    setAiResult(null);
    setAiError(null);
  };

  const handleNewRoundClick = () => {
    if (!roundHasContent(round) && proPrepSecs === PREP_SECONDS && conPrepSecs === PREP_SECONDS) {
      loadNewRound();
      return;
    }
    setConfirmDialog({
      title: "Start a brand-new round?",
      description: "This clears the current flow and resets both prep timers. It can't be undone.",
      confirmLabel: "Start new round",
      cancelLabel: "Keep current round",
      danger: true,
      onConfirm: loadNewRound,
    });
  };

  const handleExampleRoundClick = () => {
    if (!roundHasContent(round)) {
      loadExample();
      return;
    }
    setConfirmDialog({
      title: "Load the example round?",
      description: "This replaces the current flow. It can't be undone.",
      confirmLabel: "Load example round",
      cancelLabel: "Keep current flow",
      danger: false,
      onConfirm: loadExample,
    });
  };

  const handleOpenRouterClick = async () => {
    if (openRouterKey) {
      clearOpenRouterKey();
      setOpenRouterKey(null);
      setOrStatus({ text: "Disconnected from OpenRouter." });
      return;
    }
    try {
      await startOpenRouterOAuth();
    } catch (err) {
      setOrStatus({
        text: err instanceof Error ? err.message : "browser refused the OpenRouter redirect",
        error: true,
      });
    }
  };

  const handleRequestAiSummary = async () => {
    if (!openRouterKey) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const result = await requestRoundAiFeedback(openRouterKey, round);
      setAiResult(result);
    } catch (err) {
      setAiError(
        err instanceof Error ? err.message : "OpenRouter sent an unreadable reply — try again.",
      );
    } finally {
      setAiLoading(false);
    }
  };

  const handlePrint = () => {
    if (typeof window !== "undefined" && typeof window.print === "function") {
      window.print();
    }
  };

  const saveWarningText =
    saveWarning === "unreadable-no-backup"
      ? "⚠️ We couldn't read the round saved on this device, and this browser wouldn't let us keep a copy of it either. Saving is paused so nothing is lost silently — tap the button below when you're ready to start fresh."
      : saveWarning === "unreadable-backed-up"
        ? "⚠️ We couldn't read the round saved on this device, so we started blank — but we did NOT overwrite it: a copy of the old save is still kept here. When you're ready, tap the button below to start fresh and replace it."
        : saveWarning === "stale-tab"
          ? "⚠️ Another tab or window with this app open saved a newer version of this round, so this tab stopped auto-saving to avoid overwriting it. Check the other tab first — if this tab's version should win after all, tap the button below to replace the newer save."
          : null;

  return (
    <div className="flow2-root">
      <div className="page">
        <header className="hero">
          <div className="hero-mascot" aria-hidden="true">
            🌸
          </div>
          <div className="hero-text">
            <h1>
              flow2<span className="hero-sub">easy flowing for PF judges</span>
            </h1>
            <p className="hero-tag">New to flowing? Perfect — you're exactly who this is for.</p>
          </div>
          <div className="hero-actions no-print">
            <button
              type="button"
              className="btn btn-soft"
              title={
                openRouterKey
                  ? "Forget the OpenRouter key stored for this tab"
                  : "Sign in with your own OpenRouter account to enable AI summaries (your credits, your key — stored only for this tab)"
              }
              onClick={() => void handleOpenRouterClick()}
            >
              {openRouterKey ? "✓ OpenRouter connected · Disconnect" : "Connect to OpenRouter"}
            </button>
            <button type="button" className="btn btn-soft" onClick={handleExampleRoundClick}>
              See an example round
            </button>
            <button type="button" className="btn btn-soft" onClick={handleNewRoundClick}>
              New round
            </button>
            <button type="button" className="btn btn-soft" onClick={handlePrint}>
              Print
            </button>
          </div>
          {orStatus && (
            <p
              className={`or-status no-print${orStatus.error ? " or-status-error" : ""}`}
              role="status"
              aria-live="polite"
            >
              {orStatus.text}
            </p>
          )}
        </header>

        {saveWarningText && (
          <div className="save-warning no-print" role="alert">
            <p>{saveWarningText}</p>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => flushRoundSave(true)}
            >
              Replace the saved round anyway
            </button>
          </div>
        )}

        <SetupSection
          round={round}
          nsdaTopic={nsdaTopic}
          guide={guide}
          stepCount={steps.length}
          saveFailed={saveFailed}
          speechSecs={speechSecs}
          speechRunning={speechRunning}
          proPrepSecs={proPrepSecs}
          conPrepSecs={conPrepSecs}
          activePrep={activePrep}
          timerAnnouncement={timerAnnouncement}
          onTopicChange={(value) => mutateRound((prev) => ({ ...prev, topic: value }))}
          onUseNsdaTopic={() =>
            mutateRound((prev) => ({ ...prev, topic: nsdaTopic.resolution }))
          }
          onProTeamChange={(value) => mutateRound((prev) => ({ ...prev, pro_team: value }))}
          onConTeamChange={(value) => mutateRound((prev) => ({ ...prev, con_team: value }))}
          onToggleSpeechTimer={handleToggleSpeechTimer}
          onResetSpeechTimer={handleResetSpeechTimer}
          onTogglePrep={handleTogglePrep}
          onResetPrep={handleResetPrep}
          onPrevStep={() => goToStep(step - 1)}
          onNextStep={() => goToStep(step + 1)}
        />

        <section className="card flow-card">
          <h2 className="no-print">
            <span className="card-ico" aria-hidden="true" />2 · Your flow
          </h2>

          <div className="flow-controls no-print">
            <label className="focus-toggle">
              <input
                type="checkbox"
                checked={focusMode}
                onChange={(e) => setFocusMode(e.target.checked)}
              />
              <span>
                <b>Focus mode</b>
              </span>
            </label>
          </div>

          <div className="tabs no-print">
            <button
              type="button"
              className={`tab tab-pro${tab === "Pro" ? " tab-on" : ""}`}
              aria-pressed={tab === "Pro"}
              onClick={() => setTab("Pro")}
            >
              <span>Pro sheet</span>
              <span className="tab-hint">their arguments ↓, round →</span>
            </button>

            <span className="tab-arrow" aria-hidden="true">
              ⇄
            </span>

            <button
              type="button"
              className={`tab tab-con${tab === "Con" ? " tab-on" : ""}`}
              aria-pressed={tab === "Con"}
              onClick={() => setTab("Con")}
            >
              <span>Con sheet</span>
              <span className="tab-hint">their arguments ↓, round →</span>
            </button>

            <span className="tab-arrow" aria-hidden="true">
              ⇄
            </span>

            <button
              type="button"
              className={`tab tab-both${tab === "Both" ? " tab-on" : ""}`}
              aria-pressed={tab === "Both"}
              onClick={() => setTab("Both")}
            >
              <span>Both sheets</span>
              <span className="tab-hint">stacked · Pro case over Con case</span>
            </button>

            <div className="order-toggle" role="group" aria-label="Speaking order">
              <button
                type="button"
                className={`order-btn${round.speaking_order === "ProFirst" ? " order-on" : ""}`}
                aria-pressed={round.speaking_order === "ProFirst"}
                onClick={() => handleSpeakingOrderChange("ProFirst")}
              >
                Pro speaks 1st
              </button>
              <button
                type="button"
                className={`order-btn${round.speaking_order === "ConFirst" ? " order-on" : ""}`}
                aria-pressed={round.speaking_order === "ConFirst"}
                onClick={() => handleSpeakingOrderChange("ConFirst")}
              >
                Con speaks 1st
              </button>
            </div>
          </div>

          <p className="flow-legend no-print">
            Read each row left ➜ right: that's one argument's whole story.{" "}
            <span className="legend-chip">💤 dropped = nobody answered it</span>
            <span className="legend-chip">➜ extended = they carried it forward</span>
            <span className="legend-chip">⭐ star the arguments the round will be decided on</span>
          </p>

          <FlowSheet
            sheet="Pro"
            rows={round.pro_rows}
            speakingOrder={round.speaking_order}
            currentStepIdx={step}
            activeSpeechIndex={guide.speechIndex}
            focusMode={focusMode}
            hidden={tab === "Con"}
            showHeading={true}
            focusItemRequest={focusItemRequest}
            onFocusHandled={() => setFocusItemRequest(null)}
            onSelectSpeechHeader={(targetStep) => goToStep(targetStep)}
            onUpdateItemText={handleUpdateItemText}
            onAddItemAfter={handleAddItemAfter}
            onRemoveItem={handleRemoveItem}
            onCycleItemTag={handleCycleItemTag}
            onToggleItemMark={handleToggleItemMark}
            onReplyToItem={handleReplyToItem}
            onUnlinkReply={handleUnlinkReply}
            onAddRow={handleAddRow}
            onDeleteRow={handleDeleteRow}
          />

          <div
            className={`sheet-divider no-print${tab !== "Both" ? " sheet-hidden" : ""}`}
            role="separator"
            aria-label="Divider between the Pro case above and the Con case below"
          >
            <span className="sheet-divider-tag sheet-divider-pro">Pro case ↑</span>
            <span className="sheet-divider-line" aria-hidden="true" />
            <span className="sheet-divider-tag sheet-divider-con">Con case ↓</span>
          </div>

          <FlowSheet
            sheet="Con"
            rows={round.con_rows}
            speakingOrder={round.speaking_order}
            currentStepIdx={step}
            activeSpeechIndex={guide.speechIndex}
            focusMode={focusMode}
            hidden={tab === "Pro"}
            showHeading={true}
            focusItemRequest={focusItemRequest}
            onFocusHandled={() => setFocusItemRequest(null)}
            onSelectSpeechHeader={(targetStep) => goToStep(targetStep)}
            onUpdateItemText={handleUpdateItemText}
            onAddItemAfter={handleAddItemAfter}
            onRemoveItem={handleRemoveItem}
            onCycleItemTag={handleCycleItemTag}
            onToggleItemMark={handleToggleItemMark}
            onReplyToItem={handleReplyToItem}
            onUnlinkReply={handleUnlinkReply}
            onAddRow={handleAddRow}
            onDeleteRow={handleDeleteRow}
          />
        </section>

        <section className="card notes-card">
          <h2>
            Notes
            <span className="card-sub">optional — only concessions &amp; admissions</span>
          </h2>
          <textarea
            className="big-notes"
            rows={3}
            aria-label="Notes"
            placeholder="e.g. “Pro agreed recycling is only 9% — that helps Con C1…”"
            value={round.notes}
            onChange={(e) => mutateRound((prev) => ({ ...prev, notes: e.target.value }))}
          />
          <div className="notes-print" aria-hidden="true">
            {round.notes}
          </div>
        </section>

        <BallotSection
          round={round}
          currentStepIdx={step}
          openRouterConnected={Boolean(openRouterKey)}
          aiLoading={aiLoading}
          aiError={aiError}
          aiResult={aiResult}
          onSelectWinner={(side) =>
            mutateRound((prev) => ({
              ...prev,
              winner: prev.winner === side ? "" : side,
            }))
          }
          onRfdChange={(rfd) => mutateRound((prev) => ({ ...prev, rfd }))}
          onPrint={handlePrint}
          onRequestAiSummary={() => void handleRequestAiSummary()}
        />

        <footer className="footer">
          <p className="footer-small">
            Your flow auto-saves only in this browser (localStorage) — nothing leaves your device
            unless you tap the AI summary button, which sends the flow to OpenRouter under your own
            account.
          </p>
        </footer>
      </div>

      <ConfirmDialog dialog={confirmDialog} onCancel={() => setConfirmDialog(null)} />
    </div>
  );
}
