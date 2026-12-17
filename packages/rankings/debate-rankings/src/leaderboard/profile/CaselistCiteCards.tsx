/**
 * @fileoverview The body of an expanded "Cited argument" on a team's caselist
 * page: the cite markdown parsed into its tag, numbered points and one card
 * per cite (cite line, abbreviated quote with its `AND` elisions shown), each
 * with a "Recut" button that rebuilds the full quote from the original source
 * (see `caselistRecut`). Cites the parser cannot read fall back to the plain
 * markdown rendering.
 *
 * @module leaderboard/profile/CaselistCiteCards
 */

"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { AlertTriangle, Check, Copy, ExternalLink, Loader2, Scissors } from "lucide-react"
import { parseCaselistCites, type ParsedCite } from "@debate-ai/card-parser/src/extractors/caselist-cites"
import type { RecutResult } from "@debate-ai/card-parser/src/extractors/quote-recut"
import { Badge } from "../ui/primitives/badge"
import { Button } from "../ui/primitives/button"
import { CaselistMarkdown, renderInline } from "./CaselistMarkdown"
import { recutCite, runLimited, citeSearchSummary, type RecutState } from "./caselistRecut"

/** Recut results for every cite on the page, kept above the cards so they survive collapsing an argument. */
export interface RecutStore {
  states: Record<string, RecutState>
  run: (key: string, cite: ParsedCite) => void
}

export function useRecutStore(fetchImpl?: typeof fetch): RecutStore {
  const [states, setStates] = useState<Record<string, RecutState>>({})
  const controllers = useRef(new Map<string, AbortController>())

  useEffect(() => {
    const live = controllers.current
    return () => {
      for (const controller of live.values()) controller.abort()
    }
  }, [])

  const run = useCallback(
    (key: string, cite: ParsedCite) => {
      controllers.current.get(key)?.abort()
      const controller = new AbortController()
      controllers.current.set(key, controller)
      setStates((prev) => ({ ...prev, [key]: { status: "loading", step: "Waiting for a free slot…" } }))
      void runLimited(() =>
        recutCite(cite, {
          fetchImpl,
          signal: controller.signal,
          onStep: (step) => {
            if (!controller.signal.aborted) setStates((prev) => ({ ...prev, [key]: { status: "loading", step } }))
          },
        }),
      ).then((outcome) => {
        if (controller.signal.aborted) return
        controllers.current.delete(key)
        setStates((prev) => ({ ...prev, [key]: outcome }))
      })
    },
    [fetchImpl],
  )

  return useMemo(() => ({ states, run }), [states, run])
}

function safeHref(url: string): string | null {
  try {
    const parsed = new URL(url)
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.toString() : null
  } catch {
    return null
  }
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "")
  } catch {
    return url
  }
}

/** The quote as stored: visible segments with each elision marker shown as a chip. */
function StoredQuote({ cite }: { cite: ParsedCite }) {
  if (cite.quote.parts.length === 0) return <p className="text-sm text-muted-foreground">No quote text.</p>
  return (
    <p className="text-sm leading-relaxed" data-testid="stored-quote">
      {cite.quote.parts.map((part, index) =>
        part.kind === "text" ? (
          <span key={index}>{part.text} </span>
        ) : (
          <span
            key={index}
            title="Text cut from this card"
            className="mx-0.5 rounded bg-muted px-1 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground"
          >
            {part.marker}
          </span>
        ),
      )}
    </p>
  )
}

const percent = (value: number) => `${Math.round(value * 100)}%`

/** The rebuilt quote: cut segments highlighted, text filled in from the source plain. */
function RecutPieces({ result }: { result: RecutResult }) {
  return (
    <p className="text-sm leading-relaxed" data-testid="recut-text">
      {result.pieces.map((piece, index) => {
        if (piece.kind === "cut") {
          return (
            <mark key={index} data-piece="cut" className="rounded bg-yellow-200 px-0.5 text-foreground dark:bg-yellow-500/40">
              {piece.text}
            </mark>
          )
        }
        if (piece.kind === "fill") {
          return (
            <span key={index} data-piece="fill">
              {piece.text}
            </span>
          )
        }
        if (piece.kind === "missing") {
          return (
            <span
              key={index}
              data-piece="missing"
              title="Not found in the source"
              className="rounded border border-dashed border-red-500/60 px-0.5 italic text-red-700 dark:text-red-300"
            >
              {` ${piece.text} `}
            </span>
          )
        }
        return (
          <span key={index} data-piece="elision" title="Could not be filled from the source" className="text-muted-foreground">
            {` ${piece.text} `}
          </span>
        )
      })}
    </p>
  )
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      aria-label={label}
      className="inline-flex items-center gap-1 rounded border px-2 py-1 text-xs hover:bg-muted"
      onClick={() => {
        void navigator.clipboard?.writeText(text)
        setCopied(true)
      }}
    >
      {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
      {copied ? "Copied" : "Copy quote"}
    </button>
  )
}

function SourceLine({ url, via, title }: { url: string; via: "url" | "search"; title?: string }) {
  const href = safeHref(url)
  return (
    <span className="text-xs text-muted-foreground">
      {via === "url" ? "From the cited link" : "Found by search"}:{" "}
      {href ? (
        <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="underline hover:text-foreground">
          {title || hostOf(url)} <ExternalLink className="inline h-3 w-3" />
        </a>
      ) : (
        url
      )}
    </span>
  )
}

function Candidates({ candidates }: { candidates: Array<{ title: string; url: string }> }) {
  if (candidates.length === 0) return null
  return (
    <div className="mt-1 text-xs text-muted-foreground">
      Search results to check yourself:
      <ul className="ml-4 list-disc">
        {candidates.slice(0, 5).map((hit) => {
          const href = safeHref(hit.url)
          return (
            <li key={hit.url}>
              {href ? (
                <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="underline hover:text-foreground">
                  {hit.title}
                </a>
              ) : (
                hit.title
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** What a cite's recut shows beneath it, by state. */
export function RecutPanel({ cite, state }: { cite: ParsedCite; state: RecutState }) {
  if (state.status === "idle") return null
  if (state.status === "loading") {
    return (
      <div role="status" className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        {state.step}
      </div>
    )
  }
  if (state.status === "error") {
    return (
      <div role="alert" className="mt-2 flex items-start gap-2 rounded border border-red-500/40 bg-red-500/5 p-2 text-xs text-red-700 dark:text-red-300">
        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <span>Recut failed: {state.error}</span>
      </div>
    )
  }
  if (state.status === "not_found") {
    return (
      <div role="status" className="mt-2 rounded border border-amber-500/40 bg-amber-500/5 p-2 text-xs">
        <p className="font-medium text-amber-800 dark:text-amber-300">Original text not found</p>
        <p className="text-muted-foreground">{state.reason}</p>
        <p className="text-muted-foreground">Searched for: {citeSearchSummary(cite)}</p>
        <Candidates candidates={state.candidates} />
      </div>
    )
  }
  const { result, source } = state
  const partial = state.status === "partial"
  return (
    <div className="mt-2 rounded border bg-background p-2" data-testid={partial ? "recut-partial" : "recut-success"}>
      <div className="mb-1.5 flex flex-wrap items-center gap-2">
        <Badge variant="outline" className={`text-xs ${partial ? "border-amber-500/60 text-amber-800 dark:text-amber-300" : "border-green-600/50 text-green-700 dark:text-green-300"}`}>
          {partial ? "Partial match" : "Recut"} · {percent(result.confidence)} match
        </Badge>
        <SourceLine {...source} />
        {result.text && <CopyButton text={result.text} label={`Copy recut quote for ${cite.shortCite}`} />}
      </div>
      {partial && (
        <p className="mb-1.5 text-xs text-muted-foreground">
          Only some of this quote was found in the source, so the missing parts are left as stored. {state.reason}
        </p>
      )}
      <RecutPieces result={result} />
      <p className="mt-1.5 text-[11px] text-muted-foreground">
        <mark className="rounded bg-yellow-200 px-0.5 dark:bg-yellow-500/40">Highlighted</mark> text is what the cite kept; the rest
        was filled in from the source{result.filledWords ? ` (${result.filledWords} words)` : ""}.
      </p>
      {partial && <Candidates candidates={state.candidates} />}
    </div>
  )
}

/** The cite line: short cite in bold, then author, credentials, year, source, link and cutter. */
function CiteLine({ cite }: { cite: ParsedCite }) {
  const href = cite.url ? safeHref(cite.url) : null
  const details = [cite.authorFull, cite.qualifications, cite.year, cite.source].filter(Boolean).join(", ")
  return (
    <p className="text-sm">
      <strong>{cite.shortCite}</strong>
      {details && <span className="text-muted-foreground"> [{details}]</span>}
      {href && (
        <>
          {" "}
          <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="break-all text-xs underline" title={cite.url}>
            {hostOf(href)}
          </a>
        </>
      )}
      {cite.cutter && <span className="text-xs text-muted-foreground"> //{cite.cutter}</span>}
    </p>
  )
}

function CiteCard({ cite, state, onRecut }: { cite: ParsedCite; state: RecutState; onRecut: () => void }) {
  const busy = state.status === "loading"
  const canRecut = cite.quote.segments.length > 0
  return (
    <div className="rounded border bg-muted/30 p-3" data-testid="cite-card">
      {cite.tag && <p className="mb-1 text-sm font-medium">{renderInline(cite.tag, "tag")}</p>}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <CiteLine cite={cite} />
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={busy || !canRecut}
          aria-label={`Recut ${cite.shortCite}`}
          title={canRecut ? "Rebuild the full quote from the original source" : "This cite has no quote text"}
          onClick={onRecut}
        >
          {busy ? <Loader2 className="animate-spin" /> : <Scissors />}
          Recut
        </Button>
      </div>
      <div className="mt-1.5">
        <StoredQuote cite={cite} />
      </div>
      <RecutPanel cite={cite} state={state} />
    </div>
  )
}

/** The expanded content of one cited argument. */
export function CitedArgumentBody({ argumentId, text, store }: { argumentId: number; text: string; store: RecutStore }) {
  const parsed = useMemo(() => parseCaselistCites(text), [text])
  if (parsed.cites.length === 0) return <CaselistMarkdown text={text} />

  const key = (index: number) => `${argumentId}:${index}`
  const recuttable = parsed.cites.filter((cite) => cite.quote.segments.length > 0)
  const idle = (index: number) => (store.states[key(index)]?.status ?? "idle") !== "loading"
  return (
    <div className="space-y-2">
      {(parsed.heading || parsed.tag || parsed.points.length > 0) && (
        <div className="space-y-1 text-sm">
          {parsed.heading && <p className="font-semibold">{renderInline(parsed.heading, "h")}</p>}
          {parsed.tag && <p className="whitespace-pre-wrap">{renderInline(parsed.tag, "t")}</p>}
          {parsed.points.length > 0 && (
            <ol className="ml-5 list-decimal">
              {parsed.points.map((point, index) => (
                <li key={`${point.number}-${index}`} value={point.number}>
                  {renderInline(point.text, `p${index}`)}
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
      {parsed.cites.map((cite, index) => (
        <CiteCard
          key={key(index)}
          cite={cite}
          state={store.states[key(index)] ?? { status: "idle" }}
          onRecut={() => store.run(key(index), cite)}
        />
      ))}
      {recuttable.length > 1 && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => parsed.cites.forEach((cite, index) => cite.quote.segments.length > 0 && idle(index) && store.run(key(index), cite))}
        >
          <Scissors />
          Recut all ({recuttable.length})
        </Button>
      )}
      <details className="text-xs text-muted-foreground">
        <summary className="cursor-pointer">Original cite text</summary>
        <div className="mt-1 rounded border bg-background p-2 text-foreground">
          <CaselistMarkdown text={text} />
        </div>
      </details>
    </div>
  )
}
