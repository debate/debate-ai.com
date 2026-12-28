/**
 * @fileoverview AI Judge Decision panel — the AI judge-decision-call UI for
 * idea #5's ("AI Judge Decision Modes") follow-up (a) in TODO.md: "an AI
 * judge-decision call that uses `buildJudgeParadigmPrompt` output instead
 * of (or alongside) the existing static `judgeDecisionPrompt`."
 *
 * Given a round ID and side labels, resolves the round's already-persisted
 * flow summary (`state/flowSummaries.ts`) and judge-paradigm selection
 * (`state/judgeParadigmSelections.ts`) via
 * `round/judge-decision-store-wiring.ts`'s `buildJudgeDecisionInputFromStores`,
 * calls `round/judge-decision-client.ts`'s `requestJudgeDecision` for a
 * real AI verdict, and appends the result to that round's history log via
 * `hooks/useJudgeDecisions.ts` (`state/judgeDecisions.ts`) — closing idea
 * #5's "(b) a decision history log per round instead of only the latest
 * result" follow-up: every requested decision for a round is now kept and
 * shown, newest-first, instead of overwriting the round's prior verdict.
 * No new decision logic is introduced here — this panel only wires the
 * already-composed pieces together and renders the result.
 *
 * A `?roundId=` query param (read via `next/navigation`'s `useSearchParams`)
 * pre-fills the Round ID field — the deep link
 * `state/judgeParadigmSelections.ts`'s `buildJudgeDecisionDeepLink` builds for
 * a saved paradigm's "Get AI judge decision →" link, mirroring
 * `debate-card-search`'s `EvidenceLibraryPanel`/`?checkUrl=` convention.
 *
 * Under the side names, a saved-round picker (`listJudgeDecisionRoundOptions`)
 * lists every round with a saved flow summary or judge paradigm (both stores
 * are mirrored to the account's `saved_tool_records`), ready rounds first, and
 * fills the Round ID on click. Once a Round ID is set, "Judge paradigm for
 * this round" saves that round's paradigm (`saveJudgeParadigmSelection`), which
 * nothing else in the app does, so a saved round no longer dead-ends on a
 * missing paradigm. A `storage` event for either key (another tab, or the
 * account merge) refreshes the picker.
 *
 * A `?decision=` query param (`buildJudgeDecisionOpenHref`) names one
 * decision by its own `id` — the link the account's saved-data API puts
 * on each judge-decision row. The matching card (or the multi-judge panel
 * run that holds it) is outlined and scrolled into view once it renders,
 * which may be after the account merge adopts it. Until `useJudgeDecisions`'
 * one-time account merge has settled, an id that isn't here yet reads as
 * pending (`useLinkedItem`): the note says it is looking in your account,
 * then — once settled — that the decision isn't on this device or in your
 * account, or that the account couldn't be checked (signed out / offline).
 *
 * @module panels/JudgeDecisionPanel
 */

"use client"

import { useEffect, useMemo, useState, type Ref } from "react"
import { useSearchParams } from "next/navigation"
import { Badge } from "@debate-ai/round/src/ui/primitives/badge"
import { Button } from "@debate-ai/round/src/ui/primitives/button"
import { Input } from "@debate-ai/round/src/ui/primitives/input"
import { Label } from "@debate-ai/round/src/ui/primitives/label"
import { EmptyState, PanelSection, PanelShell } from "@debate-ai/round/src/ui/panels/panel-shell"
import { getJudgeParadigm, listJudgeParadigms } from "@debate-ai/speech-writer/src/judge/judge-paradigms"
import { requestJudgeDecision } from "../round/judge-decision-client"
import {
  buildJudgeDecisionInputForParadigm,
  buildJudgeDecisionInputFromStores,
  listJudgeDecisionRoundOptions,
  type JudgeDecisionRoundOption,
} from "../round/judge-decision-store-wiring"
import { getJudgeParadigmSelection, saveJudgeParadigmSelection } from "../state/judgeParadigmSelections"
import { JUDGE_DECISION_LINK_PARAM, generateJudgeDecisionBatchId, type JudgeDecisionRecord } from "../state/judgeDecisions"
import { AccountDeleteFailuresNotice } from "@debate-ai/research-evidence/src/account-sync/AccountDeleteFailuresNotice"
import { useJudgeDecisions } from "../hooks/useJudgeDecisions"
import { useLinkedItem } from "../hooks/useLinkedItem"
import { SpeechJudgeSection } from "./SpeechJudgeSection"

type FormState = {
  roundId: string
  primarySideName: string
  secondarySideName: string
}

const EMPTY_FORM: FormState = { roundId: "", primarySideName: "Affirmative", secondarySideName: "Negative" }

const MISSING_SOURCE_LABEL: Record<string, string> = {
  flowSummary: "a saved flow summary (Speech Transcript Summaries)",
  judgeParadigm: "a saved judge paradigm for that round (pick one under Judge paradigm for this round)",
}

/** Where a round's flow summary is saved, linked from the picker when one is missing. */
const FLOW_SUMMARIES_HREF = "/summaries"

/** The localStorage keys the saved-round picker reads; an account merge or another tab writing them refreshes it. */
const ROUND_SOURCE_STORAGE_KEYS = new Set(["flowSummaries", "judgeParadigmSelections"])

/** The short status line under a round in the saved-round picker. */
function describeRoundOption(option: JudgeDecisionRoundOption): string {
  if (option.ready) return `Ready · ${option.paradigm?.name}`
  if (!option.hasFlowSummary) return "Needs a flow summary"
  return "Needs a judge paradigm"
}

const PANEL_PARADIGMS = listJudgeParadigms()

/**
 * Renders the AI Judge Decision panel: a form to request an AI decision for
 * a round under its saved judge paradigm, plus every persisted decision,
 * each with a "Clear" action.
 *
 * Reads localStorage on mount only (client-side), so it renders a loading
 * state during SSR/hydration rather than throwing.
 */
export function JudgeDecisionPanel() {
  const searchParams = useSearchParams()
  const { groups, synced, settled, appendDecision, deleteDecision, deleteRoundHistory, deleteFailures } =
    useJudgeDecisions()
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selectedParadigmIds, setSelectedParadigmIds] = useState<string[]>([])
  const [panelLoading, setPanelLoading] = useState(false)
  const [panelError, setPanelError] = useState<string | null>(null)
  // Bumped when a round's saved sources change; the re-render re-reads them for the picker.
  const [, setSourcesVersion] = useState(0)

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || ROUND_SOURCE_STORAGE_KEYS.has(event.key)) setSourcesVersion((v) => v + 1)
    }
    window.addEventListener("storage", onStorage)
    return () => window.removeEventListener("storage", onStorage)
  }, [])

  useEffect(() => {
    const roundId = searchParams?.get("roundId")
    if (roundId) setForm((prev) => ({ ...prev, roundId }))
  }, [searchParams])

  const decisionIds = useMemo(
    () => (groups === null ? null : groups.flatMap((group) => group.decisions.map((decision) => decision.id))),
    [groups],
  )
  const linked = useLinkedItem<HTMLDivElement>(JUDGE_DECISION_LINK_PARAM, decisionIds, settled)
  const linkedDecisionId = linked.linkedId
  const linkedRef = linked.ref
  const holdsLinked = (decisions: readonly JudgeDecisionRecord[]) =>
    linkedDecisionId !== null && decisions.some((decision) => decision.id === linkedDecisionId)

  const handleGetDecision = async () => {
    const roundId = form.roundId.trim()
    if (!roundId) {
      setError("Round ID is required.")
      return
    }
    const primaryName = form.primarySideName.trim() || "Primary"
    const secondaryName = form.secondarySideName.trim() || "Secondary"

    const sources = buildJudgeDecisionInputFromStores(roundId, {
      primary: primaryName,
      secondary: secondaryName,
    })
    if (!sources.ok) {
      setError(
        `Missing ${sources.missing.map((source) => MISSING_SOURCE_LABEL[source]).join(" and ")} for round "${roundId}".`,
      )
      return
    }

    setLoading(true)
    setError(null)
    try {
      const result = await requestJudgeDecision(sources.input)
      appendDecision({
        roundId,
        paradigmName: sources.input.paradigm.name,
        sideNames: sources.input.sideNames,
        result,
        generatedAt: Date.now(),
      })
      setForm(EMPTY_FORM)
    } catch (e) {
      setError(e instanceof Error ? e.message : "AI judge decision failed.")
    } finally {
      setLoading(false)
    }
  }

  const toggleParadigm = (id: string) => {
    setSelectedParadigmIds((prev) => (prev.includes(id) ? prev.filter((existing) => existing !== id) : [...prev, id]))
  }

  const handleRunPanel = async () => {
    const roundId = form.roundId.trim()
    if (!roundId) {
      setPanelError("Round ID is required.")
      return
    }
    if (selectedParadigmIds.length < 2) {
      setPanelError("Select at least 2 paradigms to run a multi-judge panel.")
      return
    }
    const sideNames = {
      primary: form.primarySideName.trim() || "Primary",
      secondary: form.secondarySideName.trim() || "Secondary",
    }
    const selectedParadigms = PANEL_PARADIGMS.filter((paradigm) => selectedParadigmIds.includes(paradigm.id))

    setPanelLoading(true)
    setPanelError(null)
    try {
      const batchId = generateJudgeDecisionBatchId()
      for (const paradigm of selectedParadigms) {
        const sources = buildJudgeDecisionInputForParadigm(roundId, paradigm, sideNames)
        if (!sources.ok) {
          setPanelError(`Missing ${MISSING_SOURCE_LABEL[sources.missing[0]]} for round "${roundId}".`)
          return
        }
        const result = await requestJudgeDecision(sources.input)
        appendDecision({
          roundId,
          paradigmName: paradigm.name,
          sideNames,
          result,
          generatedAt: Date.now(),
          batchId,
        })
      }
    } catch (e) {
      setPanelError(e instanceof Error ? e.message : "Multi-judge panel run failed.")
    } finally {
      setPanelLoading(false)
    }
  }

  if (groups === null) {
    return <div className="p-6 text-sm text-muted-foreground">Loading judge decisions…</div>
  }

  const decisionCounts: Record<string, number> = {}
  for (const group of groups) decisionCounts[group.roundId] = group.decisions.length
  const roundOptions = listJudgeDecisionRoundOptions(decisionCounts)
  const typedRoundId = form.roundId.trim()
  const savedSelection = typedRoundId ? getJudgeParadigmSelection(typedRoundId) : undefined
  const savedParadigm = savedSelection?.paradigm
  const savedIsCustom = savedParadigm !== undefined && !PANEL_PARADIGMS.some((p) => p.id === savedParadigm.id)

  const handleParadigmChange = (paradigmId: string) => {
    if (!typedRoundId || !paradigmId) return
    const paradigm = paradigmId === savedParadigm?.id ? savedParadigm : getJudgeParadigm(paradigmId)
    if (!paradigm) return
    saveJudgeParadigmSelection({ roundId: typedRoundId, paradigm })
    setError(null)
    setSourcesVersion((v) => v + 1)
  }

  return (
    <PanelShell
      title="AI Judge Decision"
      description="Paste a round's speeches for the Standard Judge's decision and critique, or get a decision for a saved round under its saved paradigm and its saved flow from Speech Transcript Summaries. Every saved-round decision is kept as history, newest first."
    >
      <SpeechJudgeSection />

      <p className="-mt-3 text-xs text-muted-foreground">
        {synced ? "Decision history is synced to your account." : "Sign in to sync your decision history."}
      </p>

      <div className="rounded-lg border border-border p-4 space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="judge-decision-round-id">Round ID</Label>
            <Input
              id="judge-decision-round-id"
              value={form.roundId}
              onChange={(e) => setForm((prev) => ({ ...prev, roundId: e.target.value }))}
              placeholder="round-1"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="judge-decision-primary">Primary side name</Label>
            <Input
              id="judge-decision-primary"
              value={form.primarySideName}
              onChange={(e) => setForm((prev) => ({ ...prev, primarySideName: e.target.value }))}
              placeholder="Affirmative"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="judge-decision-secondary">Secondary side name</Label>
            <Input
              id="judge-decision-secondary"
              value={form.secondarySideName}
              onChange={(e) => setForm((prev) => ({ ...prev, secondarySideName: e.target.value }))}
              placeholder="Negative"
            />
          </div>
        </div>

        <SavedRoundPicker
          options={roundOptions}
          selectedRoundId={typedRoundId}
          onPick={(roundId) => {
            setForm((prev) => ({ ...prev, roundId }))
            setError(null)
          }}
        />

        {typedRoundId && (
          <div className="space-y-1.5">
            <Label htmlFor="judge-decision-round-paradigm">Judge paradigm for this round</Label>
            <select
              id="judge-decision-round-paradigm"
              className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm sm:w-72"
              value={savedParadigm?.id ?? ""}
              onChange={(e) => handleParadigmChange(e.target.value)}
            >
              <option value="" disabled>
                Choose a paradigm…
              </option>
              {savedIsCustom && savedParadigm && <option value={savedParadigm.id}>{savedParadigm.name}</option>}
              {PANEL_PARADIGMS.map((paradigm) => (
                <option key={paradigm.id} value={paradigm.id}>
                  {paradigm.name}
                </option>
              ))}
            </select>
            <p className="text-xs text-muted-foreground">
              {savedParadigm
                ? `Saved for round "${typedRoundId}"${synced ? " and synced to your account" : ""}.`
                : `No paradigm saved for round "${typedRoundId}" yet. Your choice is saved with the round.`}
            </p>
          </div>
        )}

        {error && <p className="text-sm text-destructive">{error}</p>}

        <Button onClick={handleGetDecision} disabled={loading}>
          {loading ? "Asking the AI judge…" : "Get AI judge decision"}
        </Button>
      </div>

      <PanelSection
        title="Multi-judge panel"
        description="Judge the round above under two or more paradigms at once and see a combined decision, using the Round ID and side names entered above."
        className="rounded-lg border border-border p-4 space-y-4"
      >
        <div className="flex flex-wrap gap-3">
          {PANEL_PARADIGMS.map((paradigm) => (
            <label key={paradigm.id} className="flex items-center gap-1.5 text-sm text-foreground">
              <input
                type="checkbox"
                className="h-3.5 w-3.5"
                checked={selectedParadigmIds.includes(paradigm.id)}
                onChange={() => toggleParadigm(paradigm.id)}
              />
              {paradigm.name}
            </label>
          ))}
        </div>

        {panelError && <p className="text-sm text-destructive">{panelError}</p>}

        <Button onClick={handleRunPanel} disabled={panelLoading} variant="secondary">
          {panelLoading ? "Running panel…" : "Run multi-judge panel"}
        </Button>
      </PanelSection>

      {(linked.pending || linked.missing) && (
        <p role="status" className="rounded-md border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
          {linked.pending
            ? "Looking for the linked judge decision in your account…"
            : synced
              ? "The linked judge decision isn't on this device or in your account. It may have been cleared."
              : "The linked judge decision isn't on this device, and your account couldn't be checked (signed out or offline)."}
        </p>
      )}

      <AccountDeleteFailuresNotice failures={deleteFailures} singular="judge decision" plural="judge decisions" />

      {groups.length === 0 ? (
        <EmptyState title="No AI judge decisions yet." message="Request one above to see it here." />
      ) : (
        <div className="space-y-6">
          {groups.map((group) => (
            <div key={group.roundId} className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-medium text-foreground">
                  Round {group.roundId} <span className="text-muted-foreground">({group.decisions.length})</span>
                </h2>
                <Button size="sm" variant="ghost" onClick={() => deleteRoundHistory(group.roundId)}>
                  Clear all history for this round
                </Button>
              </div>
              {group.historyItems.map((item) =>
                item.kind === "single" ? (
                  <DecisionCard
                    key={item.decision.id}
                    record={item.decision}
                    onClear={() => deleteDecision(item.decision.id)}
                    linked={item.decision.id === linkedDecisionId}
                    linkedRef={item.decision.id === linkedDecisionId ? linkedRef : undefined}
                  />
                ) : (
                  <div
                    key={item.batchId}
                    ref={holdsLinked(item.decisions) ? linkedRef : undefined}
                    data-linked={holdsLinked(item.decisions) || undefined}
                    className={`rounded-lg border-2 p-4 space-y-3 ${holdsLinked(item.decisions) ? "border-primary ring-2 ring-primary/30" : "border-border"}`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Badge variant="outline">
                          Multi-judge panel ({item.decisions.length} paradigms)
                        </Badge>
                        <Badge>
                          {item.combined.winner === "split"
                            ? "Split decision"
                            : `${item.combined.winner === "primary" ? item.decisions[0]!.sideNames.primary : item.decisions[0]!.sideNames.secondary} wins ${item.combined.winner === "primary" ? item.combined.primaryVotes : item.combined.secondaryVotes}-${item.combined.winner === "primary" ? item.combined.secondaryVotes : item.combined.primaryVotes}`}
                        </Badge>
                        {item.combined.unanimous && <Badge variant="outline">Unanimous</Badge>}
                        {item.rubricAgreement && (
                          <Badge variant="outline">
                            {item.rubricAgreement.totalAddressed}/{item.rubricAgreement.totalCriteria} rubric
                            criteria addressed ({Math.round(item.rubricAgreement.agreementRate * 100)}%)
                          </Badge>
                        )}
                      </div>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => item.decisions.forEach((decision) => deleteDecision(decision.id))}
                      >
                        Clear this panel run
                      </Button>
                    </div>
                    <div>
                      <h3 className="mb-1 text-xs font-semibold uppercase text-muted-foreground">
                        Combined key voting issues
                      </h3>
                      <ul className="list-disc space-y-0.5 pl-5 text-sm text-foreground">
                        {item.combined.keyVotingIssues.map((issue, index) => (
                          <li key={index}>{issue}</li>
                        ))}
                      </ul>
                    </div>
                    {item.rubricAgreement && (
                      <div>
                        <h3 className="mb-1 text-xs font-semibold uppercase text-muted-foreground">
                          Rubric agreement
                        </h3>
                        <div className="space-y-2">
                          {item.rubricAgreement.perParadigm.map((breakdown) => (
                            <div key={breakdown.paradigmName} className="text-sm">
                              <p className="font-medium text-foreground">
                                {breakdown.paradigmName}{" "}
                                <span className="font-normal text-muted-foreground">
                                  ({breakdown.addressedCount}/{breakdown.totalCount} addressed)
                                </span>
                              </p>
                              <ul className="space-y-0.5 pl-5 text-muted-foreground">
                                {breakdown.rubric.map((row, index) => (
                                  <li key={index}>
                                    {row.addressed ? "✓" : "✗"} {row.criterion}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                            <th className="py-1 pr-3">Paradigm</th>
                            <th className="py-1 pr-3">Vote</th>
                            <th className="py-1">Rationale</th>
                          </tr>
                        </thead>
                        <tbody>
                          {item.decisions.map((decision) => (
                            <tr
                              key={decision.id}
                              aria-current={decision.id === linkedDecisionId ? "true" : undefined}
                              className={`border-b border-border/50 align-top ${decision.id === linkedDecisionId ? "bg-primary/10" : ""}`}
                            >
                              <td className="py-1.5 pr-3 font-medium text-foreground">{decision.paradigmName}</td>
                              <td className="py-1.5 pr-3">
                                {decision.result.winner === "primary" ? decision.sideNames.primary : decision.sideNames.secondary}
                              </td>
                              <td className="py-1.5 text-muted-foreground">{decision.result.rationale}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ),
              )}
            </div>
          ))}
        </div>
      )}
    </PanelShell>
  )
}

function DecisionCard({
  record,
  onClear,
  linked = false,
  linkedRef,
}: {
  record: JudgeDecisionRecord
  onClear: () => void
  /** True when the page's `?decision=` names this record: outlined and announced as the current item. */
  linked?: boolean
  linkedRef?: Ref<HTMLDivElement>
}) {
  const winnerName = record.result.winner === "primary" ? record.sideNames.primary : record.sideNames.secondary
  return (
    <div
      ref={linkedRef}
      data-linked={linked || undefined}
      aria-current={linked ? "true" : undefined}
      className={`rounded-lg border p-4 space-y-2 ${linked ? "border-primary ring-2 ring-primary/30" : "border-border"}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">{new Date(record.generatedAt).toLocaleString()}</span>
          <Badge variant="outline">{record.paradigmName}</Badge>
          <Badge>{winnerName} wins</Badge>
        </div>
        <Button size="sm" variant="ghost" onClick={onClear}>
          Clear
        </Button>
      </div>
      <div>
        <h3 className="mb-1 text-xs font-semibold uppercase text-muted-foreground">Key Voting Issues</h3>
        <ul className="list-disc space-y-0.5 pl-5 text-sm text-foreground">
          {record.result.keyVotingIssues.map((issue, index) => (
            <li key={index}>{issue}</li>
          ))}
        </ul>
      </div>
      <div>
        <h3 className="mb-1 text-xs font-semibold uppercase text-muted-foreground">Rationale</h3>
        <p className="text-sm text-foreground">{record.result.rationale}</p>
      </div>
    </div>
  )
}

/**
 * The saved rounds a decision can be requested for, as one-click buttons that
 * fill the Round ID field. Each shows what the round still needs; a round
 * missing its flow summary links to Speech Transcript Summaries.
 */
function SavedRoundPicker({
  options,
  selectedRoundId,
  onPick,
}: {
  options: JudgeDecisionRoundOption[]
  selectedRoundId: string
  onPick: (roundId: string) => void
}) {
  if (options.length === 0) {
    return (
      <p className="text-xs text-muted-foreground" data-testid="saved-round-picker-empty">
        No saved rounds yet. Save a round&apos;s flow summary in{" "}
        <a className="underline underline-offset-2" href={FLOW_SUMMARIES_HREF}>
          Speech Transcript Summaries
        </a>{" "}
        to pick it here.
      </p>
    )
  }
  return (
    <div className="space-y-1.5" data-testid="saved-round-picker">
      <p className="text-xs font-medium text-muted-foreground">Saved rounds</p>
      <ul className="flex flex-wrap gap-2">
        {options.map((option) => {
          const selected = option.roundId === selectedRoundId
          return (
            <li key={option.roundId} className="flex flex-col gap-0.5">
              <button
                type="button"
                aria-pressed={selected}
                onClick={() => onPick(option.roundId)}
                className={`rounded-md border px-2.5 py-1.5 text-left text-xs transition-colors ${
                  selected ? "border-primary bg-primary/10" : "border-border hover:bg-muted"
                }`}
              >
                <span className="block font-medium text-foreground">Round {option.roundId}</span>
                <span className={`block ${option.ready ? "text-muted-foreground" : "text-amber-700 dark:text-amber-400"}`}>
                  {describeRoundOption(option)}
                  {option.decisionCount > 0 &&
                    ` · ${option.decisionCount} decision${option.decisionCount === 1 ? "" : "s"}`}
                </span>
              </button>
              {!option.hasFlowSummary && (
                <a className="px-1 text-xs underline underline-offset-2" href={FLOW_SUMMARIES_HREF}>
                  Add a flow summary
                </a>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
