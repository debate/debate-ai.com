/**
 * @fileoverview Fallacy-analysis button on a speech row in the round sidebar.
 * Opens a modal with an editable prompt; submitting asks `/api/reason-ai` for
 * suggestions and warrant analysis on each possible logic flaw. Offline
 * phrasing flags from `detectFallacies` appear only inside the open modal as
 * optional starting points — never as automatic tooltips or inline verdicts.
 */

"use client"

import { useEffect, useMemo, useState } from "react"
import { AlertTriangle, Loader2, Sparkles } from "lucide-react"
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
import { Textarea } from "../ui/primitives/textarea"
import { cn } from "../ui/lib/utils"
import {
  DEFAULT_SPEECH_FALLACY_PROMPT,
  type SpeechFallacyAnalysisResult,
} from "../round/speech-fallacy-ai"
import { requestSpeechFallacyAnalysis } from "../round/speech-fallacy-client"

const KIND_LABELS: Record<FallacyKind, string> = {
  "ad-hominem": "Ad hominem",
  "straw-man": "Straw man",
  "false-dichotomy": "False dichotomy",
}

const PROMPT_STORAGE_KEY = "debate-ai:speech-fallacy:prompt"

function readStoredPrompt(): string | null {
  try {
    return window.localStorage.getItem(PROMPT_STORAGE_KEY)
  } catch {
    return null
  }
}

function writeStoredPrompt(value: string): void {
  try {
    window.localStorage.setItem(PROMPT_STORAGE_KEY, value)
  } catch {
    // Private mode or full storage: keep the session edit only.
  }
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
  const [prompt, setPrompt] = useState(DEFAULT_SPEECH_FALLACY_PROMPT)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<SpeechFallacyAnalysisResult | null>(null)

  useEffect(() => {
    if (!open) return
    const saved = readStoredPrompt()
    if (saved?.trim()) setPrompt(saved)
  }, [open])

  const suggestions = useMemo((): readonly FallacyFinding[] => {
    if (!open) return []
    return detectFallacies(speechText)
  }, [open, speechText])

  const analyze = async () => {
    setLoading(true)
    setError(null)
    writeStoredPrompt(prompt)
    try {
      const next = await requestSpeechFallacyAnalysis({ speechName, speechText, prompt })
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
        aria-label={`${speechName} fallacy analysis`}
        data-testid="speech-fallacy-button"
        className="flex shrink-0 items-center rounded-[var(--border-radius)] px-1 py-0.5 text-muted-foreground hover:bg-[var(--background-indent)] hover:text-amber-600 dark:hover:text-amber-400"
        onClick={() => setOpen(true)}
      >
        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
      </button>

      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next)
          if (!next) {
            setError(null)
            setLoading(false)
          }
        }}
      >
        <DialogContent
          className="sm:max-w-2xl max-h-[90vh] overflow-y-auto"
          data-testid="speech-fallacy-dialog"
        >
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
              Fallacy analysis · {speechName}
            </DialogTitle>
            <DialogDescription>
              Edit the prompt, then submit for suggestions and warrant analysis on each possible
              logic flaw. Offline phrasing flags below are starting points only — not verdicts.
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
                No offline phrasing flags in this speech. Submit the prompt for a deeper warrant
                read.
              </p>
            )}

            <label className="flex flex-col gap-1 text-xs">
              <span className="text-muted-foreground">Analysis prompt</span>
              <Textarea
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                rows={10}
                className="min-h-40 font-mono text-xs"
                aria-label={`${speechName} fallacy analysis prompt`}
                data-testid="speech-fallacy-prompt"
              />
            </label>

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
                {result ? "Re-analyze" : "Analyze speech"}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setPrompt(DEFAULT_SPEECH_FALLACY_PROMPT)}
                disabled={loading}
              >
                Reset prompt
              </Button>
            </div>

            {error && (
              <p className="text-sm text-destructive" role="alert" data-testid="speech-fallacy-error">
                {error}
              </p>
            )}

            {loading && !result && (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Reading the speech for possible logic flaws…
              </p>
            )}

            {result && (
              <section
                className={cn("space-y-2 rounded-md border p-3", loading && "opacity-60")}
                data-testid="speech-fallacy-result"
                aria-live="polite"
              >
                <p className="text-sm">{result.summary}</p>
                {result.flaws.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No logic flaws flagged.</p>
                ) : (
                  <ul className="space-y-3">
                    {result.flaws.map((flaw, i) => (
                      <li key={`${flaw.kind}-${i}`} className="space-y-1 border-t pt-2 first:border-t-0 first:pt-0">
                        <p className="text-sm font-medium">
                          {flaw.kind}
                          <span className="font-normal text-muted-foreground"> — “{flaw.excerpt}”</span>
                        </p>
                        <p className="text-xs">
                          <span className="font-medium">Suggestion:</span> {flaw.suggestion}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          <span className="font-medium text-foreground">Warrant analysis:</span>{" "}
                          {flaw.warrantAnalysis}
                        </p>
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
