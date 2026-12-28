/**
 * @fileoverview Response AI button on a speech row in the round sidebar.
 * Opens a modal with settings controls beside an editable LLM prompt;
 * submitting looks up caselist cards/offcases similar teams ran against
 * similar affs this season, then asks `/api/reason-ai` for top-N response
 * and offcase options argument by argument. Offline phrasing flags from
 * `detectFallacies` appear only inside the open modal as optional starting
 * points — never as automatic tooltips or inline verdicts.
 *
 * The prompt and settings are remembered through `state/responseAiPreferences`,
 * which syncs to a signed-in user's account.
 */

"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { Loader2, Sparkles, Wand2 } from "lucide-react"
import {
  detectFallacies,
  type FallacyFinding,
  type FallacyKind,
} from "@debate-ai/speech-writer/src/analysis/detect-fallacies"
import { Button } from "../ui/primitives/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "../ui/primitives/dialog"
import { Label } from "../ui/primitives/label"
import { Switch } from "../ui/primitives/switch"
import { Textarea } from "../ui/primitives/textarea"
import { cn } from "../ui/lib/utils"
import {
  DEFAULT_RESPONSE_AI_PROMPT,
  DEFAULT_RESPONSE_AI_SETTINGS,
  type ResponseAiCaselistEvidence,
  type ResponseAiResult,
  type ResponseAiSettings,
} from "../round/response-ai"
import {
  fetchResponseAiCaselistEvidence,
  requestResponseAiAnalysis,
} from "../round/response-ai-client"
import {
  RESPONSE_AI_TOP_N_CHOICES,
  getResponseAiPrompt,
  getResponseAiSettings,
  isResponseAiPreferencesStorageEvent,
  migrateLegacyResponseAiPreferences,
  saveResponseAiPrompt,
  saveResponseAiSettings,
} from "../state/responseAiPreferences"

const KIND_LABELS: Record<FallacyKind, string> = {
  "ad-hominem": "Ad hominem",
  "straw-man": "Straw man",
  "false-dichotomy": "False dichotomy",
}

function SettingRow({
  id,
  label,
  checked,
  onCheckedChange,
  disabled,
}: {
  id: string
  label: string
  checked: boolean
  onCheckedChange: (next: boolean) => void
  disabled?: boolean
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <Label htmlFor={id} className="text-xs font-normal text-foreground">
        {label}
      </Label>
      <Switch
        id={id}
        checked={checked}
        onCheckedChange={onCheckedChange}
        disabled={disabled}
        data-testid={id}
      />
    </div>
  )
}

export function SpeechFallacyHintsButton({
  speechName,
  speechText,
}: {
  speechName: string
  /** Plain text of the speech doc — analyzed only after the user submits. */
  speechText: string
}) {
  const [open, setOpen] = useState(false)
  const [prompt, setPrompt] = useState(DEFAULT_RESPONSE_AI_PROMPT)
  const [settings, setSettings] = useState<ResponseAiSettings>(DEFAULT_RESPONSE_AI_SETTINGS)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<ResponseAiResult | null>(null)
  const [evidence, setEvidence] = useState<ResponseAiCaselistEvidence | null>(null)
  const promptEditedRef = useRef(false)

  useEffect(() => {
    if (!open) return
    migrateLegacyResponseAiPreferences()
    promptEditedRef.current = false
    const load = () => {
      setSettings(getResponseAiSettings())
      // A prompt being typed here is never replaced under the user.
      if (!promptEditedRef.current) setPrompt(getResponseAiPrompt())
    }
    load()
    // Another tab, or the account merge finishing while the modal is open.
    const onStorage = (event: StorageEvent) => {
      if (isResponseAiPreferencesStorageEvent(event)) load()
    }
    window.addEventListener("storage", onStorage)
    return () => window.removeEventListener("storage", onStorage)
  }, [open])

  /** Saves the prompt if it was edited here, so an untouched one can't overwrite the account's. */
  const savePromptEdit = () => {
    if (!promptEditedRef.current) return
    promptEditedRef.current = false
    saveResponseAiPrompt(prompt)
  }

  const suggestions = useMemo((): readonly FallacyFinding[] => {
    if (!open) return []
    return detectFallacies(speechText)
  }, [open, speechText])

  const patchSettings = (patch: Partial<ResponseAiSettings>) => {
    const next = { ...settings, ...patch }
    setSettings(next)
    saveResponseAiSettings(next)
  }

  const analyze = async () => {
    setLoading(true)
    setError(null)
    savePromptEdit()
    try {
      const nextEvidence = await fetchResponseAiCaselistEvidence({ speechText, settings })
      setEvidence(nextEvidence)
      const next = await requestResponseAiAnalysis({
        speechName,
        speechText,
        prompt,
        settings,
        evidence: nextEvidence,
      })
      setResult(next)
    } catch (e) {
      setResult(null)
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <button
        type="button"
        aria-label={`${speechName} Response AI`}
        data-testid="speech-fallacy-button"
        title="Response AI"
        className="flex shrink-0 items-center rounded-[var(--border-radius)] px-1 py-0.5 text-muted-foreground hover:bg-[var(--background-indent)] hover:text-sky-600 dark:hover:text-sky-400"
        onClick={() => setOpen(true)}
      >
        <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
      </button>

      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next)
          if (!next) {
            savePromptEdit()
            setError(null)
            setLoading(false)
          }
        }}
      >
        <DialogContent
          className="sm:max-w-3xl max-h-[90vh] overflow-y-auto"
          data-testid="speech-fallacy-dialog"
        >
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Wand2 className="h-4 w-4 text-sky-600 dark:text-sky-400" />
              Response AI · {speechName}
            </DialogTitle>
            <DialogDescription>
              Suggest top response and offcase options argument by argument, grounded in cards and
              offcases similar teams ran against similar affs this season. Edit settings and the
              prompt together, then submit.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            {suggestions.length > 0 ? (
              <section
                className="space-y-1 rounded-md border bg-muted/40 p-2"
                data-testid="speech-fallacy-suggestions"
                aria-label="Offline phrasing suggestions"
              >
                <p className="text-xs font-medium">
                  Phrasing suggestions ({suggestions.length}) — worth a second look, not a verdict
                </p>
                <ul className="space-y-1 text-xs text-muted-foreground">
                  {suggestions.map((f) => (
                    <li key={`${f.kind}-${f.index}`} className="leading-snug">
                      <span className="font-medium text-foreground">{KIND_LABELS[f.kind]}:</span> “
                      {f.excerpt}” — {f.explanation}
                    </li>
                  ))}
                </ul>
              </section>
            ) : (
              <p className="text-xs text-muted-foreground" data-testid="speech-fallacy-no-suggestions">
                No offline phrasing flags in this speech. Submit for caselist-grounded Response AI
                suggestions.
              </p>
            )}

            <div
              className="grid gap-3 sm:grid-cols-[minmax(12rem,16rem)_1fr]"
              data-testid="response-ai-settings-panel"
            >
              <section
                className="space-y-2 rounded-md border p-3"
                aria-label="Response AI settings"
              >
                <p className="text-xs font-medium">Settings</p>
                <SettingRow
                  id="response-ai-use-caselist"
                  label="Query caselist / cards"
                  checked={settings.useCaselist}
                  onCheckedChange={(checked) => patchSettings({ useCaselist: checked })}
                  disabled={loading}
                />
                <SettingRow
                  id="response-ai-include-offcases"
                  label="Include offcase titles"
                  checked={settings.includeOffcases}
                  onCheckedChange={(checked) => patchSettings({ includeOffcases: checked })}
                  disabled={loading || !settings.useCaselist}
                />
                <SettingRow
                  id="response-ai-include-cards"
                  label="Include Neg cards"
                  checked={settings.includeCards}
                  onCheckedChange={(checked) => patchSettings({ includeCards: checked })}
                  disabled={loading || !settings.useCaselist}
                />
                <SettingRow
                  id="response-ai-this-season"
                  label="This season only"
                  checked={settings.thisSeasonOnly}
                  onCheckedChange={(checked) => patchSettings({ thisSeasonOnly: checked })}
                  disabled={loading || !settings.useCaselist}
                />
                <label className="flex items-center justify-between gap-3 text-xs">
                  <span>Top options per argument</span>
                  <select
                    className="h-8 rounded-md border bg-background px-2 text-xs"
                    value={settings.topN}
                    disabled={loading}
                    data-testid="response-ai-top-n"
                    aria-label="Top options per argument"
                    onChange={(e) => patchSettings({ topN: Number.parseInt(e.target.value, 10) || 5 })}
                  >
                    {RESPONSE_AI_TOP_N_CHOICES.map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </label>
              </section>

              <label className="flex min-w-0 flex-col gap-1 text-xs">
                <span className="text-muted-foreground">LLM prompt</span>
                <Textarea
                  value={prompt}
                  onChange={(e) => {
                    promptEditedRef.current = true
                    setPrompt(e.target.value)
                  }}
                  rows={12}
                  className="min-h-48 font-mono text-xs"
                  aria-label={`${speechName} Response AI prompt`}
                  data-testid="speech-fallacy-prompt"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                onClick={() => void analyze()}
                disabled={loading || !prompt.trim()}
                data-testid="speech-fallacy-submit"
              >
                {loading ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                )}
                {result ? "Re-run Response AI" : "Run Response AI"}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  promptEditedRef.current = false
                  setPrompt(DEFAULT_RESPONSE_AI_PROMPT)
                  saveResponseAiPrompt(DEFAULT_RESPONSE_AI_PROMPT)
                  patchSettings(DEFAULT_RESPONSE_AI_SETTINGS)
                }}
                disabled={loading}
              >
                Reset prompt & settings
              </Button>
              <p className="text-xs text-muted-foreground" data-testid="response-ai-storage-note">
                Your prompt and settings are saved to your account when you&apos;re signed in, and
                kept on this device otherwise.
              </p>
            </div>

            {error && (
              <p className="text-sm text-destructive" role="alert" data-testid="speech-fallacy-error">
                {error}
              </p>
            )}

            {loading && !result && (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Looking up similar affs and ranking response options…
              </p>
            )}

            {evidence &&
              (evidence.similarAffs.length > 0 ||
                evidence.offcases.length > 0 ||
                evidence.cards.length > 0) && (
                <section
                  className="space-y-1 rounded-md border bg-muted/30 p-2 text-xs"
                  data-testid="response-ai-caselist-evidence"
                  aria-label="Caselist evidence"
                >
                  <p className="font-medium">
                    Caselist grounding · season {evidence.seasonYear}
                  </p>
                  {evidence.similarAffs.length > 0 && (
                    <p className="text-muted-foreground">
                      Similar affs:{" "}
                      {evidence.similarAffs.map((hit) => hit.title).join("; ")}
                    </p>
                  )}
                  {evidence.offcases.length > 0 && (
                    <p className="text-muted-foreground">
                      Offcases: {evidence.offcases.map((hit) => hit.title).join("; ")}
                    </p>
                  )}
                  {evidence.cards.length > 0 && (
                    <p className="text-muted-foreground">
                      Cards: {evidence.cards.map((hit) => hit.title).join("; ")}
                    </p>
                  )}
                </section>
              )}

            {result && (
              <section
                className={cn("space-y-3 rounded-md border p-3", loading && "opacity-60")}
                data-testid="speech-fallacy-result"
                aria-live="polite"
              >
                <p className="text-sm">{result.summary}</p>
                {result.arguments.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No argument-level suggestions.</p>
                ) : (
                  <ul className="space-y-4">
                    {result.arguments.map((arg, i) => (
                      <li
                        key={`${arg.argument}-${i}`}
                        className="space-y-2 border-t pt-3 first:border-t-0 first:pt-0"
                        data-testid="response-ai-argument"
                      >
                        <p className="text-sm font-medium">
                          {arg.argument}
                          {arg.excerpt ? (
                            <span className="font-normal text-muted-foreground">
                              {" "}
                              — “{arg.excerpt}”
                            </span>
                          ) : null}
                        </p>
                        <div className="grid gap-2 sm:grid-cols-2">
                          <div>
                            <p className="text-xs font-medium">Top responses</p>
                            <ol className="mt-1 list-decimal space-y-1 pl-4 text-xs">
                              {arg.responses.length === 0 ? (
                                <li className="text-muted-foreground">None suggested.</li>
                              ) : (
                                arg.responses.map((opt, j) => (
                                  <li key={`${opt.title}-${j}`}>
                                    <span className="font-medium">{opt.title}</span>
                                    <span className="text-muted-foreground">
                                      {" "}
                                      — {opt.rationale}
                                      {opt.source ? ` (${opt.source})` : ""}
                                    </span>
                                  </li>
                                ))
                              )}
                            </ol>
                          </div>
                          <div>
                            <p className="text-xs font-medium">Top offcases</p>
                            <ol className="mt-1 list-decimal space-y-1 pl-4 text-xs">
                              {arg.offcases.length === 0 ? (
                                <li className="text-muted-foreground">None suggested.</li>
                              ) : (
                                arg.offcases.map((opt, j) => (
                                  <li key={`${opt.title}-${j}`}>
                                    <span className="font-medium">{opt.title}</span>
                                    <span className="text-muted-foreground">
                                      {" "}
                                      — {opt.rationale}
                                      {opt.source ? ` (${opt.source})` : ""}
                                    </span>
                                  </li>
                                ))
                              )}
                            </ol>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
