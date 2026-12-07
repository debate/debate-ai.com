"use client";

import { useId, useState } from "react";
import { ChevronDown, X } from "lucide-react";
import type { UpcomingTournament } from "../client";
import { TournamentHeatmap } from "../heatmap/TournamentHeatmap";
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
  const chosen = new Set(selected);

  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((o) => !o)}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md border bg-background px-3 text-sm font-medium shadow-xs transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          <span>States</span>
          <span className={selected.length ? "text-foreground" : "text-muted-foreground"}>· {stateSummary(selected)}</span>
          <ChevronDown aria-hidden className={`size-4 transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
        {selected.length > 0 && (
          <button
            type="button"
            onClick={() => onChange([])}
            title="Clear states"
            aria-label="Clear states"
            className="inline-flex h-9 items-center gap-1 rounded-md px-2 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            <X aria-hidden className="size-3.5" />
            Clear
          </button>
        )}
      </div>
      {open && (
        <div id={panelId} className="mt-2 space-y-2">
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
      )}
    </div>
  );
}
