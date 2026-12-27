"use client";

/**
 * Small building blocks shared by the tournament pages: the data hook, the
 * host-supplied link component, and loading/error/empty states. Built from the
 * shadcn primitives in `./primitives`, on the host's theme tokens (`bg-card`,
 * `text-muted-foreground`, …), so the pages pick up whichever theme is active.
 */

import { createContext, useContext, useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import { ChevronLeft, Loader2 } from "lucide-react";
import type { TournamentHrefs } from "../routes";
import type { TournamentsClient } from "./client";
import type { JudgeParadigmLookup, JudgeProfileLookup, RatingBadgeComponent, TeamHoverCardComponent, TeamRatingLookup } from "./enrichment";
import { Button, Card, CardHeader, CardTitle, buttonVariants } from "./primitives";

export type LinkLike = ComponentType<{
  href: string;
  className?: string;
  /** Anchor attributes the host's link component passes through to its `<a>`. */
  title?: string;
  "aria-label"?: string;
  children?: ReactNode;
}>;

const PlainLink: LinkLike = ({ href, className, title, "aria-label": ariaLabel, children }) => (
  <a href={href} className={className} title={title} aria-label={ariaLabel}>
    {children}
  </a>
);

export interface TournamentsContextValue {
  client: TournamentsClient;
  hrefs: TournamentHrefs;
  Link: LinkLike;
  /** The host app's judge ballot API (e.g. `/api/judge-ballots`); the Ballot button shows only when set. */
  ballotApiBase?: string;
  /** Finds an entry's current-season ranking; pairings and results show the team's rank inside the label when set. */
  lookupTeamRating?: TeamRatingLookup;
  /** Wraps an entry's label in the host's team stats hover card. */
  TeamHoverCard?: TeamHoverCardComponent;
  /** Draws a matched entry's rating tier badge at the bottom of its label. */
  RatingBadge?: RatingBadgeComponent;
  /** Finds a judge's Tabroom paradigm by name, for judges whose pairing doesn't carry one. */
  lookupJudgeParadigm?: JudgeParadigmLookup;
  /** Loads a live Tabroom judge's paradigm and voting record for the judge dialog. */
  lookupJudgeProfile?: JudgeProfileLookup;
  /** Where a judge edits their own paradigm on the host site; the judge dialog links to it. */
  paradigmEditorHref?: string;
}

export const TournamentsContext = createContext<TournamentsContextValue | null>(null);

export function useTournaments(): TournamentsContextValue {
  const ctx = useContext(TournamentsContext);
  if (!ctx) throw new Error("Tournament pages must render inside <TournamentsApp>.");
  return ctx;
}

/** The tournaments context, or `null` for a view rendered on its own (as tests do). */
export function useOptionalTournaments(): TournamentsContextValue | null {
  return useContext(TournamentsContext);
}

export const defaultLink = PlainLink;

type State<T> = { status: "loading" } | { status: "error"; error: Error } | { status: "ready"; data: T };

/** Runs `load` whenever `key` changes, cancelling the previous request. */
export function useApi<T>(key: string, load: (signal: AbortSignal) => Promise<T>): State<T> {
  const [state, setState] = useState<State<T>>({ status: "loading" });
  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading" });
    load(controller.signal).then(
      (data) => !controller.signal.aborted && setState({ status: "ready", data }),
      (error) => !controller.signal.aborted && setState({ status: "error", error }),
    );
    return () => controller.abort();
    // `load` is recreated each render; `key` identifies the request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return state;
}

/** A polled API state: the last good data stays on screen while a refresh runs. */
export interface LiveState<T> {
  state: State<T>;
  /** When the shown data was fetched (ms since epoch), or null before the first answer. */
  updatedAt: number | null;
  refreshing: boolean;
  /** Fetch again now. */
  refresh: () => void;
}

/**
 * Like {@link useApi}, but re-fetches every `intervalMs` (null = load once)
 * while the page is visible, and right away when the tab comes back into
 * view. A failed refresh keeps the last good data instead of blanking it.
 */
export function useLiveApi<T>(key: string, load: (signal: AbortSignal) => Promise<T>, intervalMs: number | null): LiveState<T> {
  const [state, setState] = useState<State<T>>({ status: "loading" });
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [tick, setTick] = useState(0);
  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => {
    setState({ status: "loading" });
    setUpdatedAt(null);
  }, [key]);

  useEffect(() => {
    const controller = new AbortController();
    setRefreshing(true);
    loadRef.current(controller.signal).then(
      (data) => {
        if (controller.signal.aborted) return;
        setState({ status: "ready", data });
        setUpdatedAt(Date.now());
        setRefreshing(false);
      },
      (error) => {
        if (controller.signal.aborted) return;
        setState((prev) => (prev.status === "ready" ? prev : { status: "error", error }));
        setRefreshing(false);
      },
    );
    return () => controller.abort();
  }, [key, tick]);

  useEffect(() => {
    if (intervalMs === null || typeof window === "undefined") return;
    const hidden = () => typeof document !== "undefined" && document.visibilityState === "hidden";
    const id = setInterval(() => {
      if (!hidden()) setTick((t) => t + 1);
    }, intervalMs);
    const onVisible = () => {
      if (!hidden()) setTick((t) => t + 1);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [key, intervalMs]);

  return { state, updatedAt, refreshing, refresh: () => setTick((t) => t + 1) };
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground" role="status">
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
      {label}
    </div>
  );
}

export function ErrorNote({ error }: { error: Error }) {
  return (
    <div className="m-4 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive" role="alert">
      {error.message}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="p-6 text-sm text-muted-foreground">{children}</p>;
}

/** Renders a loaded state, or its loading/error placeholder. With `onRetry`, an error comes with a **Try again** button. */
export function Loaded<T>({
  state,
  onRetry,
  children,
}: {
  state: State<T>;
  onRetry?: () => void;
  children: (data: T) => ReactNode;
}) {
  if (state.status === "loading") return <Loading />;
  if (state.status === "error") {
    return (
      <>
        <ErrorNote error={state.error} />
        {onRetry ? (
          <Button type="button" variant="outline" className="mx-4" onClick={onRetry}>
            Try again
          </Button>
        ) : null}
      </>
    );
  }
  return <>{children(state.data)}</>;
}

export function Section({ title, children, actions, id }: { title: string; children: ReactNode; actions?: ReactNode; id?: string }) {
  return (
    <Card id={id} className="overflow-hidden scroll-mt-4">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {actions}
      </CardHeader>
      <div>{children}</div>
    </Card>
  );
}

/** The "← All …" link at the top of a nested page, as a ghost button. */
export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  const { Link } = useTournaments();
  return (
    <Link href={href} className={buttonVariants({ variant: "ghost", size: "sm", className: "-ml-2 text-muted-foreground" })}>
      <ChevronLeft aria-hidden />
      {children}
    </Link>
  );
}

/** Formats a stored UTC timestamp in the tournament's time zone. */
export function formatDate(value: string | null | undefined, tz?: string | null, withTime = false): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  try {
    return date.toLocaleString("en-US", {
      timeZone: tz || "UTC",
      month: "short",
      day: "numeric",
      year: withTime ? undefined : "numeric",
      ...(withTime ? { hour: "numeric", minute: "2-digit", timeZoneName: "short" } : {}),
    });
  } catch {
    return date.toISOString().slice(0, 10);
  }
}
