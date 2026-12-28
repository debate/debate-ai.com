"use client";

import { useId, useState } from "react";
import { ChevronDown, X } from "lucide-react";
import type { UpcomingTournament } from "../client";
import { TournamentHeatmap } from "../heatmap/TournamentHeatmap";
import { buttonVariants, cn } from "../primitives";
import { UNKNOWN_STATE, stateName, type StateCount } from "../us-states";

/** What the toggle says about the selection: "All", one name, or a count. */
export function stateSummary(selected: readonly string[]): string {
  if (selected.length === 0) return "All";
  if (selected.length === 1) return stateName(selected[0]);
  return String(selected.length);
}

/** The new selection after `code` is pressed: added when absent, removed when present. */
export function toggleState(selected: readonly string[], code: string): string[] {
  return selected.includes(code) ? selected.filter((c) => c !== code) : [...selected, code];
}

/**
 * Inline toggle (plus Clear button when states are active) for the toolbar's
 * single controls row; pair with {@link StatePickerPanel} below the row so the
 * expanded chip grid and US heatmap span the full width unclipped.
 */
export function StatePickerTrigger({
  open,
  onToggle,
  panelId,
  selected,
  onClear,
}: {
  open: boolean;
  onToggle: () => void;
  panelId: string;
  selected: readonly string[];
  onClear: () => void;
}) {
  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={onToggle}
        className={buttonVariants({ variant: "outline", size: "xs", className: "shrink-0" })}
      >
        <span>States</span>
        <span className={selected.length ? "text-foreground" : "text-muted-foreground"}>· {stateSummary(selected)}</span>
        <ChevronDown aria-hidden className={cn("size-3 transition-transform", open && "rotate-180")} />
      </button>
      {selected.length > 0 && (
        <button
          type="button"
          onClick={onClear}
          title="Clear states"
          aria-label="Clear states"
          className={buttonVariants({
            variant: "ghost",
            size: "xs",
            className: "shrink-0 px-1.5 text-muted-foreground hover:text-foreground",
          })}
        >
          <X aria-hidden className="size-3" />
          Clear
        </button>
      )}
    </>
  );
}

/** Expanded state-chip list and US heatmap rendered full-width beneath the controls row. */
export function StatePickerPanel({
  id,
  options,
  selected,
  onChange,
  heatmapTourns = [],
}: {
  id: string;
  options: StateCount[];
  selected: string[];
  onChange: (next: string[]) => void;
  heatmapTourns?: readonly UpcomingTournament[];
}) {
  const chosen = new Set(selected);
  return (
    <div id={id} className="mt-2 space-y-2">
      <div role="group" aria-label="Filter by state" className="flex flex-wrap gap-1.5">
        {options.length === 0 ? (
          <p className="text-sm text-muted-foreground">No states to filter by yet.</p>
        ) : (
          options.map(({ code, name, count }) => {
            const pressed = chosen.has(code);
            return (
              <button
                key={code}
                type="button"
                aria-pressed={pressed}
                onClick={() => onChange(toggleState(selected, code))}
                title={`${name}: ${count} ${count === 1 ? "tournament" : "tournaments"}`}
                className={`group inline-flex items-center gap-1.5 rounded-md border py-1 pl-1 pr-2 text-xs transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 ${
                  pressed ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-accent"
                }`}
              >
                <span
                  aria-hidden
                  className={`grid size-7 place-items-center rounded-[5px] text-[11px] font-semibold tracking-tight ${
                    pressed ? "bg-primary-foreground/20" : "bg-muted text-muted-foreground group-hover:text-foreground"
                  }`}
                >
                  {code === UNKNOWN_STATE ? "?" : code}
                </span>
                <span className="sr-only">
                  {name}, {count} {count === 1 ? "tournament" : "tournaments"}
                </span>
                <span aria-hidden className="tabular-nums">
                  {count}
                </span>
              </button>
            );
          })
        )}
      </div>
      <TournamentHeatmap
        tourns={heatmapTourns}
        selected={selected}
        onToggleState={(code) => onChange(toggleState(selected, code))}
      />
    </div>
  );
}

/**
 * Multi-select state filter for the tournament list. Collapsed by default to a
 * single toggle that names the selection; opened, it shows one button per
 * state that has tournaments (with its count), plus any selected state so it
 * can always be unselected, and a US heatmap of recent/upcoming tournaments
 * sized by team (school) count. Each state is a real `<button aria-pressed>`:
 * the tile is decorative (`aria-hidden`) and the state's name is its
 * accessible text, so Tab and Space/Enter are all a keyboard user needs.
 */
export function StatePicker({
  options,
  selected,
  onChange,
  defaultOpen = false,
  heatmapTourns = [],
}: {
  options: StateCount[];
  selected: string[];
  onChange: (next: string[]) => void;
  defaultOpen?: boolean;
  /** Recent + upcoming rows for the expanded heatmap (may be empty while loading). */
  heatmapTourns?: readonly UpcomingTournament[];
}) {
  const [open, setOpen] = useState(defaultOpen);
  const panelId = useId();

  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-1.5">
        <StatePickerTrigger
          open={open}
          onToggle={() => setOpen((o) => !o)}
          panelId={panelId}
          selected={selected}
          onClear={() => onChange([])}
        />
      </div>
      {open && (
        <StatePickerPanel
          id={panelId}
          options={options}
          selected={selected}
          onChange={onChange}
          heatmapTourns={heatmapTourns}
        />
      )}
    </div>
  );
}
