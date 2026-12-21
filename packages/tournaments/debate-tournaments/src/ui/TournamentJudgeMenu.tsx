"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, ExternalLink, Gavel, Search } from "lucide-react";
import { createJudgeProfileLookup, fetchOwnParadigm } from "../judge-paradigms/client";
import type { JudgeProfile } from "../paradigms";
import { TABROOM_CLASSIC_ORIGIN } from "../sidebar";
import { FramedOverlay } from "./FramedOverlay";
import { JudgeLookupCard } from "./JudgeLookupCard";
import { JudgeProfileView } from "./JudgeProfileView";
import { Button, Input, buttonVariants, cn } from "./primitives";
import { useOptionalTournaments } from "./shared";

const paradigmUrl = (personId: number) => `https://www.tabroom.com/index/paradigm.mhtml?judge_person_id=${personId}`;

/** One outbound Tabroom link in the Judge menu. */
export interface JudgeMenuLink {
  label: string;
  href: string;
}

/** A titled group of Tabroom links in the Judge menu. */
export interface JudgeMenuGroup {
  title: string;
  links: JudgeMenuLink[];
}

/**
 * Tabroom's judge and account pages for the signed-in Debate AI user.
 * `personId` is their linked Tabroom judge id when known; History and Offer
 * Hired Judging append `?person_id=` only then.
 */
export function tabroomJudgeMenuGroups(personId: number | null): JudgeMenuGroup[] {
  const withPerson = (path: string) =>
    personId != null ? `${TABROOM_CLASSIC_ORIGIN}${path}?person_id=${personId}` : `${TABROOM_CLASSIC_ORIGIN}${path}`;
  return [
    {
      title: "Judging",
      links: [
        { label: "Upcoming", href: `${TABROOM_CLASSIC_ORIGIN}/user/judge/index.mhtml` },
        { label: "History", href: withPerson("/user/judge/history.mhtml") },
        { label: "Standing Conflicts", href: `${TABROOM_CLASSIC_ORIGIN}/user/judge/conflicts.mhtml` },
        { label: "Your Paradigm", href: `${TABROOM_CLASSIC_ORIGIN}/user/judge/paradigm.mhtml` },
        { label: "Judge Certifications", href: `${TABROOM_CLASSIC_ORIGIN}/user/judge/certifications.mhtml` },
        { label: "Offer Hired Judging", href: withPerson("/user/judge/hire.mhtml") },
      ],
    },
    {
      title: "Your Account",
      links: [
        { label: "Edit Live Updates/Parent Memos", href: `${TABROOM_CLASSIC_ORIGIN}/user/unfollow.mhtml` },
        { label: "Create a new school/team", href: `${TABROOM_CLASSIC_ORIGIN}/user/chapter/create.mhtml` },
        { label: "Request a new tournament", href: `${TABROOM_CLASSIC_ORIGIN}/user/tourn/request.mhtml` },
        { label: "Link your account to a judge", href: `${TABROOM_CLASSIC_ORIGIN}/user/judge/search.mhtml` },
        { label: "Link your account to a competitor", href: `${TABROOM_CLASSIC_ORIGIN}/user/student/search.mhtml` },
      ],
    },
  ];
}

/** Splits `"First Last"` / `"First Middle Last"` into first + last for the profile API. */
export function splitJudgeSearchName(raw: string): { first: string; last: string } | null {
  const parts = raw.trim().replace(/\s+/g, " ").split(" ").filter(Boolean);
  if (parts.length < 2) return null;
  return { first: parts[0], last: parts.slice(1).join(" ") };
}

/**
 * Compact Judges control for the tournaments toolbar: Judge Lookup (Tabroom
 * paradigm + voting record, with "Full paradigm & qualifications" opening the
 * whole {@link JudgeProfileView} in a modal) plus the viewer's Tabroom judging and account
 * links. Loads `person_id` from `/api/judge-paradigms/me` when the account
 * has linked a Tabroom judge.
 *
 * The menu panel is portalled to `document.body` and positioned `fixed` under
 * the trigger. The upcoming list's sticky controls row uses `overflow-x-auto`,
 * which (per CSS) also clips overflow on the Y axis — an in-tree absolute
 * panel would open clipped and unclickable.
 */
export function TournamentJudgeMenu({
  personId: personIdProp,
  loadPersonId = true,
  lookupJudgeProfile: lookupProp,
}: {
  /** Linked Tabroom judge id when already known (tests); otherwise loaded. */
  personId?: number | null;
  /** When false, skip the own-paradigm fetch (tests that pass `personId`). */
  loadPersonId?: boolean;
  /**
   * Optional profile lookup (tests). Defaults to the tournaments context's
   * `lookupJudgeProfile`, then to `/api/judge-paradigms`.
   */
  lookupJudgeProfile?: (query: { personId: number | null; first: string; last: string }) => Promise<JudgeProfile | null>;
} = {}) {
  const ctx = useOptionalTournaments();
  const fallbackLookup = useMemo(() => createJudgeProfileLookup(), []);
  const lookup = lookupProp ?? ctx?.lookupJudgeProfile ?? fallbackLookup;

  const [open, setOpen] = useState(false);
  const [personId, setPersonId] = useState<number | null>(personIdProp ?? null);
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

  useEffect(() => {
    if (personIdProp !== undefined) setPersonId(personIdProp);
  }, [personIdProp]);

  useEffect(() => {
    if (!loadPersonId || personIdProp !== undefined) return;
    let cancelled = false;
    fetchOwnParadigm()
      .then((own) => {
        if (!cancelled) setPersonId(own?.tabroomPersonId ?? null);
      })
      .catch(() => {
        if (!cancelled) setPersonId(null);
      });
    return () => {
      cancelled = true;
    };
  }, [loadPersonId, personIdProp]);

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

  const groups = tabroomJudgeMenuGroups(personId);
  const tabroomUrl = profile?.personId ? paradigmUrl(profile.personId) : null;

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
        <section className="border-b py-1" data-judge-lookup-search="">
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
                tabroomUrl={tabroomUrl}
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
        {groups.map((group) => (
          <Group key={group.title} title={group.title}>
            {group.links.map((link) => (
              <OutLink key={link.href + link.label} link={link} />
            ))}
          </Group>
        ))}
      </div>
    ) : null;

  return (
    <div ref={root} className="relative shrink-0">
      <button
        type="button"
        className={buttonVariants({ variant: "outline", size: "sm", className: "h-9 shrink-0" })}
        title="Judges — lookup paradigms and Tabroom judging links"
        aria-label="Judges"
        aria-expanded={open}
        aria-controls={panelId}
        aria-haspopup="menu"
        onClick={() => setOpen((v) => !v)}
      >
        <Gavel aria-hidden />
        Judges
        <ChevronDown className={cn("transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {typeof document !== "undefined" && panel ? createPortal(panel, document.body) : null}
      {searchedName ? (
        <FramedOverlay
          open={fullOpen}
          onClose={closeFull}
          title={`${searchedName} — paradigm`}
          description="Their whole paradigm, qualifications and voting record."
          content={<JudgeProfileView name={searchedName} profile={profile} tabroomUrl={tabroomUrl} editHref={ctx?.paradigmEditorHref} />}
        />
      ) : null}
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-b py-1 last:border-b-0">
      <h3 className="px-2 py-1 text-xs font-semibold text-muted-foreground">{title}</h3>
      {children}
    </section>
  );
}

function OutLink({ link }: { link: JudgeMenuLink }) {
  return (
    <a
      href={link.href}
      target="_blank"
      rel="noopener noreferrer"
      role="menuitem"
      className="flex items-center gap-2 rounded-sm px-2 py-1.5 hover:bg-accent hover:text-accent-foreground"
      title={link.label}
    >
      <span className="min-w-0 flex-1 truncate">{link.label}</span>
      <ExternalLink className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
    </a>
  );
}
