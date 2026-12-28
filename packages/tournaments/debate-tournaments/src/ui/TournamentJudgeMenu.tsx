"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Gavel, Search } from "lucide-react";
import { createJudgeProfileLookup } from "../judge-paradigms/client";
import type { JudgeProfile } from "../paradigms";
import { FramedOverlay } from "./FramedOverlay";
import { JudgeLookupCard } from "./JudgeLookupCard";
import { JudgeProfileView } from "./JudgeProfileView";
import { Button, Input, buttonVariants, cn } from "./primitives";
import { useOptionalTournaments } from "./shared";

/** Splits `"First Last"` / `"First Middle Last"` into first + last for the profile API. */
export function splitJudgeSearchName(raw: string): { first: string; last: string } | null {
  const parts = raw.trim().replace(/\s+/g, " ").split(" ").filter(Boolean);
  if (parts.length < 2) return null;
  return { first: parts[0], last: parts.slice(1).join(" ") };
}

/**
 * Compact Judges control for the tournaments toolbar: Judge Lookup (Tabroom
 * paradigm + voting record, with "Full paradigm & qualifications" opening the
 * whole {@link JudgeProfileView} in a modal). It no longer lists Tabroom's
 * judging and account pages: the web app does not link out to Tabroom.
 *
 * The menu panel is portalled to `document.body` and positioned `fixed` under
 * the trigger. The upcoming list's sticky controls row uses `overflow-x-auto`,
 * which (per CSS) also clips overflow on the Y axis — an in-tree absolute
 * panel would open clipped and unclickable.
 */
export function TournamentJudgeMenu({
  lookupJudgeProfile: lookupProp,
  size = "xs",
}: {
  /**
   * Optional profile lookup (tests). Defaults to the tournaments context's
   * `lookupJudgeProfile`, then to `/api/judge-paradigms`.
   */
  lookupJudgeProfile?: (query: { personId: number | null; first: string; last: string }) => Promise<JudgeProfile | null>;
  size?: "xs" | "sm";
} = {}) {
  const ctx = useOptionalTournaments();
  const fallbackLookup = useMemo(() => createJudgeProfileLookup(), []);
  const lookup = lookupProp ?? ctx?.lookupJudgeProfile ?? fallbackLookup;

  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; right: number } | null>(null);
  const [query, setQuery] = useState("");
  const [searchedName, setSearchedName] = useState<string | null>(null);
  const [profile, setProfile] = useState<JudgeProfile | null | undefined>(undefined);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [fullOpen, setFullOpen] = useState(false);
  const closeFull = useCallback(() => setFullOpen(false), []);
  const root = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  useLayoutEffect(() => {
    if (!open) {
      setCoords(null);
      return;
    }
    const place = () => {
      const el = root.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      setCoords({
        top: rect.bottom + 4,
        right: Math.max(8, window.innerWidth - rect.right),
      });
    };
    place();
    window.addEventListener("resize", place);
    // Capture scroll from the sticky toolbar / page so the panel tracks the trigger.
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      // Panel is portalled outside `root`; treat both as inside the control.
      if (root.current?.contains(target) || panelRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const runLookup = async (raw: string) => {
    const parts = splitJudgeSearchName(raw);
    if (!parts) {
      setSearchError("Enter a first and last name.");
      setSearchedName(null);
      setProfile(undefined);
      return;
    }
    setSearchError(null);
    setSearchedName(`${parts.first} ${parts.last}`);
    setProfile(undefined);
    const found = await lookup({ personId: null, first: parts.first, last: parts.last });
    setProfile(found);
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void runLookup(query);
  };


  const panel =
    open && coords ? (
      <div
        ref={panelRef}
        id={panelId}
        role="menu"
        data-tournament-judge-menu=""
        style={{ position: "fixed", top: coords.top, right: coords.right }}
        className="z-50 max-h-[70vh] w-[min(24rem,calc(100vw-2rem))] overflow-y-auto rounded-md border bg-popover p-1 text-sm text-popover-foreground shadow-md"
      >
        <section className="py-1" data-judge-lookup-search="">
          <h3 className="px-2 py-1 text-xs font-semibold text-muted-foreground">Judge Lookup</h3>
          <form className="flex items-center gap-1 px-1 pb-1" onSubmit={onSubmit}>
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="First Last"
              aria-label="Search judge by name"
              className="h-8"
              autoComplete="off"
            />
            <Button type="submit" variant="outline" className="h-8 shrink-0 px-2.5" title="Look up judge" aria-label="Look up judge">
              <Search className="size-4" aria-hidden />
            </Button>
          </form>
          {searchError ? <p className="px-2 pb-1 text-xs text-destructive">{searchError}</p> : null}
          {searchedName ? (
            <div className="mx-1 mb-1 overflow-hidden rounded-md border bg-card">
              <JudgeLookupCard
                name={searchedName}
                profile={profile}
                onOpenFull={() => {
                  setOpen(false);
                  setFullOpen(true);
                }}
              />
            </div>
          ) : (
            <p className="px-2 pb-2 text-[11px] text-muted-foreground">Search any judge for paradigm, aff/neg split, and recent rounds.</p>
          )}
        </section>
      </div>
    ) : null;

  return (
    <div ref={root} className="relative shrink-0">
      <button
        type="button"
        className={buttonVariants({ variant: "outline", size, className: "shrink-0" })}
        title="Judges — look up paradigms"
        aria-label="Judges"
        aria-expanded={open}
        aria-controls={panelId}
        aria-haspopup="menu"
        onClick={() => setOpen((v) => !v)}
      >
        <Gavel aria-hidden />
        Judges
        <ChevronDown className={cn(size === "xs" ? "size-3" : "size-4", "transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {typeof document !== "undefined" && panel ? createPortal(panel, document.body) : null}
      {searchedName ? (
        <FramedOverlay
          open={fullOpen}
          onClose={closeFull}
          title={`${searchedName} — paradigm`}
          description="Their whole paradigm, qualifications and voting record."
          content={<JudgeProfileView name={searchedName} profile={profile} editHref={ctx?.paradigmEditorHref} />}
        />
      ) : null}
    </div>
  );
}
