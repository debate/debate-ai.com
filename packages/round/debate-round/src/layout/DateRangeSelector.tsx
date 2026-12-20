/**
 * @fileoverview Compact date-range selector for the {@link SpeechControlsTopBar}.
 *
 * Lets viewers choose which dates to show ("From"/"To") and how far back to look
 * (a quick-range preset). Emits an ISO `from`/`to` pair the host can use to filter
 * whichever list or timeline sits below the top bar.
 *
 * @module layout/DateRangeSelector
 */

"use client"

import * as React from "react"
import { useState, useMemo, useCallback } from "react"
import { CalendarDays, ChevronDown } from "lucide-react"
import { Input } from "../ui/primitives/input"
import { Button } from "../ui/primitives/button"
import { cn } from "../ui/lib/utils"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../ui/primitives/select"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "../ui/primitives/tooltip"

export interface DateRange {
  from: string
  to: string
}

type QuickRange = "7d" | "30d" | "90d" | "custom"

const QUICK_RANGES: ReadonlyArray<{ value: QuickRange; label: string }> = [
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "90d", label: "Last 90 days" },
  { value: "custom", label: "Custom" },
]

function defaultRange(): DateRange {
  const now = new Date()
  const toIso = now.toISOString().slice(0, 10)
  const fromIso = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  return { from: fromIso, to: toIso }
}

/**
 * Compact inline date-range selector: from / to date inputs plus a
 * quick-range preset dropdown. Fits in the h-7 top bar row.
 */
export function DateRangeSelector({
  value = defaultRange(),
  onChange,
  className,
}: {
  /** Currently selected { from, to } ISO dates. */
  value?: DateRange
  /** Called whenever the user picks dates or a quick-range preset. */
  onChange?: (range: DateRange) => void
  /** Extra classes for the root row. */
  className?: string
}) {
  const [quick, setQuick] = useState<QuickRange>("custom")
  const [from, setFrom] = useState<string>(value.from)
  const [to, setTo] = useState<string>(value.to)

  const range = useMemo<DateRange>(() => ({ from, to }), [from, to])

  const handleFromChange = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const next = event.target.value
      if (!/^\d{4}-\d{2}-\d{2}$/.test(next) || next > to) return
      setFrom(next)
      onChange?.({ from: next, to })
    },
    [to, onChange],
  )

  const handleToChange = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const next = event.target.value
      if (!/^\d{4}-\d{2}-\d{2}$/.test(next) || next < from) return
      setTo(next)
      onChange?.({ from, to: next })
    },
    [from, onChange],
  )

  const handleQuick = useCallback(
    (next: QuickRange) => {
      setQuick(next)
      if (next === "custom") return
      const days = next === "7d" ? 7 : next === "30d" ? 30 : 90
      const now = new Date()
      const toIso = now.toISOString().slice(0, 10)
      const fromIso = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
      setFrom(fromIso)
      setTo(toIso)
      onChange?.({ from: fromIso, to: toIso })
    },
    [onChange],
  )

  return (
    <div
      className={cn(
        "flex items-center gap-1 px-1 shrink-0",
        className,
      )}
    >
      <TooltipProvider delayDuration={300}>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              title="Pick which dates to show and how far back"
            >
              <CalendarDays className="h-4 w-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Choose dates and lookback range</TooltipContent>
        </Tooltip>
      </TooltipProvider>

      <div className="flex items-center gap-1.5">
        <Input
          id="date-range-from"
          type="date"
          value={from}
          onChange={handleFromChange}
          className="h-7 w-20 text-xs"
          aria-label="From date"
        />
        <span className="text-[10px] text-muted-foreground">to</span>
        <Input
          id="date-range-to"
          type="date"
          value={to}
          onChange={handleToChange}
          className="h-7 w-20 text-xs"
          aria-label="To date"
        />
      </div>

      <Select defaultValue="custom" onValueChange={(value) => handleQuick(value as QuickRange)}>
        {/* `data-[size=default]:h-7` replaces the trigger's own `data-[size=default]:h-9`,
            which otherwise outranks a plain `h-7` and makes the h-7 top bar taller. */}
        <SelectTrigger className="h-7 data-[size=default]:h-7 w-32 text-xs px-2">
          <SelectValue placeholder="Lookback" />
        </SelectTrigger>
        <SelectContent>
          {QUICK_RANGES.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
