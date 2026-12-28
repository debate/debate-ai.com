"use client"
/**
 * @file format-chamber-diagram.tsx
 * @description Interactive speech-order chamber for the Formats & Rules
 * guides. One component, configured per format in `format-chamber-data.ts`.
 * Registered in `mdx-components.tsx` so MDX pages can use it directly.
 */
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw } from "lucide-react"
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react"

import { cn } from "../../lib/utils"
import {
  chamberSeats,
  clampStepIndex,
  getChamberConfig,
  isFormatChamberId,
  speakingMinutes,
  type ChamberConfig,
  type ChamberStep,
  type ChamberTone,
  type FormatChamberId,
} from "./format-chamber-data"

const STEP_MS = 1800

const TONE_BAR: Record<ChamberTone, string> = {
  aff: "bg-sky-600",
  neg: "bg-rose-600",
  gov: "bg-sky-700",
  opp: "bg-fuchsia-700",
  "close-gov": "bg-indigo-600",
  "close-opp": "bg-amber-600",
  neutral: "bg-slate-600",
}

const TONE_CHIP: Record<ChamberTone, string> = {
  aff: "bg-sky-600 text-white",
  neg: "bg-rose-600 text-white",
  gov: "bg-sky-700 text-white",
  opp: "bg-fuchsia-700 text-white",
  "close-gov": "bg-indigo-600 text-white",
  "close-opp": "bg-amber-600 text-white",
  neutral: "bg-slate-600 text-white",
}

function toneFor(config: ChamberConfig, sideId: string): ChamberTone {
  return config.sides.find((side) => side.id === sideId)?.tone ?? "neutral"
}

export function FormatChamberDiagram({ format }: { format: FormatChamberId | string }) {
  const config = isFormatChamberId(format) ? getChamberConfig(format) : null
  if (!config) {
    return (
      <p className="not-prose my-4 text-sm text-muted-foreground">
        Unknown debate format diagram.
      </p>
    )
  }
  return <ChamberBoard config={config} />
}

function ChamberBoard({ config }: { config: ChamberConfig }) {
  const labelId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const [index, setIndex] = useState(0)
  const [zoomed, setZoomed] = useState(false)
  const [playing, setPlaying] = useState(false)
  const step = config.steps[index] ?? config.steps[0]
  const seats = useMemo(() => chamberSeats(config), [config])
  const total = speakingMinutes(config)

  const go = useCallback(
    (next: number, zoom = zoomed) => {
      setIndex(clampStepIndex(next, config.steps.length))
      setZoomed(zoom)
    },
    [config.steps.length, zoomed],
  )

  const reset = useCallback(() => {
    setPlaying(false)
    setIndex(0)
    setZoomed(false)
  }, [])

  useEffect(() => {
    if (!playing) return
    const timer = window.setInterval(() => {
      setIndex((current) => {
        if (current >= config.steps.length - 1) {
          setPlaying(false)
          return current
        }
        return current + 1
      })
    }, STEP_MS)
    return () => window.clearInterval(timer)
  }, [playing, config.steps.length])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && zoomed) {
        event.preventDefault()
        setZoomed(false)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [zoomed])

  const selectStep = (stepIndex: number) => {
    setPlaying(false)
    setIndex(stepIndex)
    setZoomed(true)
  }

  return (
    <div
      ref={rootRef}
      tabIndex={0}
      aria-labelledby={labelId}
      data-format-chamber={config.id}
      className="not-prose my-5 overflow-hidden rounded-2xl border border-border bg-muted/40 outline-none focus-visible:ring-2 focus-visible:ring-primary"
    >
      <div className="flex flex-col gap-3 border-b border-border bg-card px-3 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-4">
        <div>
          <p id={labelId} className="text-sm font-semibold text-foreground">
            Full Chamber View
          </p>
          <p className="text-xs text-muted-foreground">
            {zoomed ? "Esc returns to the full chamber" : "Click any speaker to zoom in"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="inline-flex h-8 items-center gap-1 rounded-full border border-border bg-background px-3 text-xs font-medium disabled:opacity-40"
            onClick={() => go(index - 1, zoomed)}
            disabled={index === 0}
          >
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Prev
          </button>
          <button
            type="button"
            className="inline-flex h-8 items-center gap-1 rounded-full border border-border bg-background px-3 text-xs font-medium disabled:opacity-40"
            onClick={() => go(index + 1, zoomed)}
            disabled={index >= config.steps.length - 1}
          >
            Next
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            className="inline-flex h-8 items-center gap-1 rounded-full bg-primary px-3 text-xs font-medium text-primary-foreground"
            onClick={() => {
              if (playing) {
                setPlaying(false)
                return
              }
              setPlaying(true)
            }}
          >
            {playing ? <Pause className="h-3.5 w-3.5" aria-hidden="true" /> : <Play className="h-3.5 w-3.5" aria-hidden="true" />}
            {playing ? "Pause" : `Step Through (1–${config.steps.length})`}
          </button>
          <button
            type="button"
            className="inline-flex h-8 items-center gap-1 rounded-full px-3 text-xs font-medium text-muted-foreground hover:bg-accent"
            onClick={reset}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reset View
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 px-3 py-3 sm:px-4">
        {config.steps.map((item, stepIndex) => {
          const tone = toneFor(config, item.sideId)
          const active = stepIndex === index
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => selectStep(stepIndex)}
              className={cn(
                "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium",
                active ? "border-primary bg-primary/10 text-foreground" : "border-border bg-card text-muted-foreground",
              )}
            >
              <span className={cn("inline-flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold", TONE_CHIP[tone])}>
                {stepIndex + 1}
              </span>
              {item.chipLabel}
            </button>
          )
        })}
      </div>

      <div className="px-3 pb-4 sm:px-4">
        <p className="mb-3 flex items-center gap-2 text-xs text-muted-foreground">
          <span className="h-2 w-2 rounded-full bg-primary" aria-hidden="true" />
          {config.caption}
          {total > 0 && !/\bmin\b/i.test(config.caption) ? ` · ${total} min timed` : ""}
        </p>

        {zoomed && step ? (
          <ZoomCard
            config={config}
            step={step}
            index={index}
            onClose={() => setZoomed(false)}
          />
        ) : (
          <ChamberMap
            config={config}
            seats={seats}
            active={step}
            onSelectSeat={(seatId) => {
              const found = config.steps.findIndex((item) => item.id === seatId)
              const bySeat = config.steps.findIndex((item) => item.seatId === seatId && item.kind !== "questioning")
              selectStep(found >= 0 ? found : Math.max(bySeat, 0))
            }}
          />
        )}
      </div>
    </div>
  )
}

function ChamberMap({
  config,
  seats,
  active,
  onSelectSeat,
}: {
  config: ChamberConfig
  seats: ChamberStep[]
  active: ChamberStep | undefined
  onSelectSeat: (seatId: string) => void
}) {
  if (config.layout === "bp") {
    return (
      <div className="space-y-3">
        <ChamberHeader config={config} />
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {config.sides.map((side) => (
            <Bench
              key={side.id}
              config={config}
              sideId={side.id}
              seats={seats.filter((seat) => seat.sideId === side.id)}
              active={active}
              onSelectSeat={onSelectSeat}
            />
          ))}
        </div>
        <OrderStrip config={config} active={active} />
      </div>
    )
  }

  if (config.layout === "congress") {
    const po = seats.find((seat) => seat.seatId === "po")
    return (
      <div className="space-y-3">
        <ChamberHeader config={config} />
        {po ? (
          <SeatCard
            config={config}
            seat={po}
            order={config.steps.findIndex((step) => step.id === po.id) + 1}
            active={active?.id === po.id || active?.partnerSeatId === po.seatId}
            onSelect={() => onSelectSeat(po.id)}
          />
        ) : null}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {config.sides
            .filter((side) => side.id !== "chamber")
            .map((side) => (
              <Bench
                key={side.id}
                config={config}
                sideId={side.id}
                seats={seats.filter((seat) => seat.sideId === side.id)}
                active={active}
                onSelectSeat={onSelectSeat}
              />
            ))}
        </div>
        <OrderStrip config={config} active={active} />
      </div>
    )
  }

  const [left, right] = config.sides
  const replySeats = seats.filter((seat) => seat.id.includes("reply"))
  const benchSeats = config.reverseNote
    ? seats.filter((seat) => !seat.id.includes("reply"))
    : seats
  const leftReplies = replySeats.filter((seat) => seat.sideId === left?.id)
  const rightReplies = replySeats.filter((seat) => seat.sideId === right?.id)
  return (
    <div className="space-y-3">
      <ChamberHeader config={config} />
      <div
        className={
          config.reverseNote
            ? "grid grid-cols-1 items-stretch gap-3 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]"
            : "grid grid-cols-1 gap-3 md:grid-cols-2"
        }
      >
        {left ? (
          <Bench
            config={config}
            sideId={left.id}
            seats={benchSeats.filter((seat) => seat.sideId === left.id)}
            active={active}
            onSelectSeat={onSelectSeat}
          />
        ) : null}
        {config.reverseNote ? (
          <PairArrows
            config={config}
            leftSeats={benchSeats.filter((seat) => seat.sideId === left?.id)}
            rightSeats={benchSeats.filter((seat) => seat.sideId === right?.id)}
          />
        ) : null}
        {right ? (
          <Bench
            config={config}
            sideId={right.id}
            seats={benchSeats.filter((seat) => seat.sideId === right.id)}
            active={active}
            onSelectSeat={onSelectSeat}
          />
        ) : null}
      </div>
      {config.reverseNote ? (
        <div className="space-y-3">
          <p className="text-center">
            <span className="inline-flex rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100">
              {config.reverseNote}
            </span>
          </p>
          <div className="grid grid-cols-1 items-stretch gap-3 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
            {left && leftReplies[0] ? (
              <SeatCard
                config={config}
                seat={leftReplies[0]}
                order={config.steps.findIndex((step) => step.id === leftReplies[0]!.id) + 1}
                active={active?.id === leftReplies[0].id}
                onSelect={() => onSelectSeat(leftReplies[0]!.id)}
              />
            ) : (
              <div />
            )}
            <PairArrows
              config={config}
              leftSeats={leftReplies}
              rightSeats={rightReplies}
            />
            {right && rightReplies[0] ? (
              <SeatCard
                config={config}
                seat={rightReplies[0]}
                order={config.steps.findIndex((step) => step.id === rightReplies[0]!.id) + 1}
                active={active?.id === rightReplies[0].id}
                onSelect={() => onSelectSeat(rightReplies[0]!.id)}
              />
            ) : (
              <div />
            )}
          </div>
        </div>
      ) : null}
      <OrderStrip config={config} active={active} />
    </div>
  )
}

function PairArrows({
  config,
  leftSeats,
  rightSeats,
}: {
  config: ChamberConfig
  leftSeats: ChamberStep[]
  rightSeats: ChamberStep[]
}) {
  const pairs = Math.max(leftSeats.length, rightSeats.length)
  if (pairs === 0) return null
  return (
    <div className="hidden flex-col justify-around py-10 md:flex" aria-hidden="true">
      {Array.from({ length: pairs }, (_, index) => {
        const left = leftSeats[index]
        const right = rightSeats[index]
        if (!left || !right) return <span key={index} className="h-8" />
        const leftOrder = config.steps.findIndex((step) => step.id === left.id) + 1
        const rightOrder = config.steps.findIndex((step) => step.id === right.id) + 1
        const leftFirst = leftOrder < rightOrder
        return (
          <span
            key={`${left.id}-${right.id}`}
            className="inline-flex items-center gap-1 text-[10px] font-semibold text-muted-foreground"
          >
            {leftFirst ? `${leftOrder} → ${rightOrder}` : `${leftOrder} ← ${rightOrder}`}
          </span>
        )
      })}
    </div>
  )
}

function ChamberHeader({ config }: { config: ChamberConfig }) {
  return (
    <div className="flex flex-col items-center gap-2">
      <span className="rounded-full border border-border bg-card px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
        {config.panelLabel}
      </span>
      <span className="rounded-md border border-border bg-card px-3 py-1 text-xs font-medium text-foreground">
        {config.podiumLabel}
      </span>
    </div>
  )
}

function Bench({
  config,
  sideId,
  seats,
  active,
  onSelectSeat,
}: {
  config: ChamberConfig
  sideId: string
  seats: ChamberStep[]
  active: ChamberStep | undefined
  onSelectSeat: (seatId: string) => void
}) {
  const side = config.sides.find((item) => item.id === sideId)
  if (!side) return null
  return (
    <section className="rounded-2xl border border-border bg-card/80 p-3">
      <header className={cn("mb-3 rounded-xl px-3 py-2 text-white", TONE_BAR[side.tone])}>
        <p className="text-sm font-semibold uppercase tracking-wide">{side.title}</p>
        <p className="text-xs text-white/80">{side.subtitle}</p>
      </header>
      <div className="space-y-2">
        {seats.map((seat) => {
          const order = config.steps.findIndex((step) => step.id === seat.id) + 1
          const isActive =
            active?.id === seat.id ||
            (active?.kind === "questioning" &&
              (active.seatId === seat.seatId || active.partnerSeatId === seat.seatId))
          return (
            <SeatCard
              key={seat.id}
              config={config}
              seat={seat}
              order={order}
              active={isActive}
              onSelect={() => onSelectSeat(seat.id)}
            />
          )
        })}
      </div>
    </section>
  )
}

function SeatCard({
  config,
  seat,
  order,
  active,
  onSelect,
}: {
  config: ChamberConfig
  seat: ChamberStep
  order: number
  active: boolean
  onSelect: () => void
}) {
  const tone = toneFor(config, seat.sideId)
  const reply = seat.id.includes("reply")
  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        "flex w-full items-start gap-3 rounded-xl border bg-background p-3 text-left transition-colors",
        reply ? "border-dashed" : "border-border",
        active ? "border-primary ring-2 ring-primary/30" : "hover:border-primary/50",
      )}
    >
      <span className={cn("mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold", TONE_CHIP[tone])}>
        {order}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-start justify-between gap-2">
          <span className="text-sm font-semibold text-foreground">{seat.name}</span>
          <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
            {seat.timeLabel}
          </span>
        </span>
        <span className="mt-0.5 block text-xs text-muted-foreground">{seat.summary}</span>
        <span className="mt-1 block text-[10px] font-medium uppercase tracking-wider text-primary">Zoom</span>
      </span>
    </button>
  )
}

function OrderStrip({ config, active }: { config: ChamberConfig; active: ChamberStep | undefined }) {
  return (
    <ol className="flex flex-wrap items-center justify-center gap-1 text-[10px] text-muted-foreground">
      {config.steps.map((step, stepIndex) => (
        <li key={step.id} className="inline-flex items-center gap-1">
          {stepIndex > 0 ? <span aria-hidden="true">→</span> : null}
          <span className={cn(active?.id === step.id ? "font-semibold text-foreground" : undefined)}>
            {stepIndex + 1}
          </span>
        </li>
      ))}
    </ol>
  )
}

function ZoomCard({
  config,
  step,
  index,
  onClose,
}: {
  config: ChamberConfig
  step: ChamberStep
  index: number
  onClose: () => void
}) {
  const tone = toneFor(config, step.sideId)
  const side = config.sides.find((item) => item.id === step.sideId)
  return (
    <article
      data-chamber-zoom={step.id}
      className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5"
    >
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className={cn("inline-flex h-9 w-9 items-center justify-center rounded-full text-sm font-bold", TONE_CHIP[tone])}>
            {index + 1}
          </span>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {side?.title ?? config.title}
            </p>
            <h4 className="text-lg font-semibold text-foreground">{step.name}</h4>
            <p className="text-sm text-muted-foreground">{step.summary}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-semibold">{step.timeLabel}</span>
          <button
            type="button"
            className="rounded-full border border-border px-3 py-1 text-xs font-medium"
            onClick={onClose}
          >
            Full chamber
          </button>
        </div>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <h5 className="mb-2 text-sm font-semibold">What this step does</h5>
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            {step.duties.map((duty) => (
              <li key={duty}>{duty}</li>
            ))}
          </ul>
        </div>
        <div>
          <h5 className="mb-2 text-sm font-semibold">Format rules</h5>
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            {step.rules.map((rule) => (
              <li key={rule}>{rule}</li>
            ))}
          </ul>
        </div>
      </div>
    </article>
  )
}
