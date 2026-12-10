"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, ExternalLink, Gavel } from "lucide-react";
import { fetchOwnParadigm } from "../judge-paradigms/client";
import { TABROOM_CLASSIC_ORIGIN } from "../sidebar";
import { buttonVariants, cn } from "./primitives";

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

/**
 * Compact Judge control for the tournaments toolbar: opens a dropdown of the
 * viewer's Tabroom judging and account links. Loads `person_id` from
 * `/api/judge-paradigms/me` when the account has linked a Tabroom judge.
 *
 * The menu panel is portalled to `document.body` and positioned `fixed` under
 * the trigger. The upcoming list's sticky controls row uses `overflow-x-auto`,
 * which (per CSS) also clips overflow on the Y axis — an in-tree absolute
 * panel would open clipped and unclickable.
 */
export function TournamentJudgeMenu({
  personId: personIdProp,
  loadPersonId = true,
}: {
  /** Linked Tabroom judge id when already known (tests); otherwise loaded. */
  personId?: number | null;
  /** When false, skip the own-paradigm fetch (tests that pass `personId`). */
  loadPersonId?: boolean;
} = {}) {
  const [open, setOpen] = useState(false);
  const [personId, setPersonId] = useState<number | null>(personIdProp ?? null);
  const [coords, setCoords] = useState<{ top: number; right: number } | null>(null);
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

  const groups = tabroomJudgeMenuGroups(personId);

  const panel =
    open && coords ? (
      <div
        ref={panelRef}
        id={panelId}
        role="menu"
        data-tournament-judge-menu=""
        style={{ position: "fixed", top: coords.top, right: coords.right }}
        className="z-50 max-h-[70vh] w-[min(22rem,calc(100vw-2rem))] overflow-y-auto rounded-md border bg-popover p-1 text-sm text-popover-foreground shadow-md"
      >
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
        title="Judge — Tabroom judging and account links"
        aria-label="Judge"
        aria-expanded={open}
        aria-controls={panelId}
        aria-haspopup="menu"
        onClick={() => setOpen((v) => !v)}
      >
        <Gavel aria-hidden />
        Judge
        <ChevronDown className={cn("transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {typeof document !== "undefined" && panel ? createPortal(panel, document.body) : null}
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
