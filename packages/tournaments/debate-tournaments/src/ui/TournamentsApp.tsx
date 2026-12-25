"use client";

/**
 * The whole tournaments UI behind one component, so a host app mounts it with
 * a single catch-all page:
 *
 * ```tsx
 * // app/tournaments/[[...slug]]/page.tsx
 * <TournamentsApp segments={slug} basePath="/tournaments" apiBase="/api/tournaments" Link={Link} />
 * ```
 *
 * It resolves `segments` with `matchTournamentRoute` and renders that page;
 * data comes from the tournaments API mounted at `apiBase`, plus live Tabroom
 * through `liveApiBase` when given (see `createTournamentsClient`).
 *
 * A tournament URL names it by year and slug (`/2026/yale-invitational`),
 * which `client.resolve` turns into its tourn id. One that names it by id
 * (`/38436`) renders straight away, then has its address rewritten in place
 * to the named form once the tournament's name is known.
 */

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { matchTournamentRoute, nearestTournamentSegments, tournamentHrefs, type TournamentPageRoute, type TournamentRoute } from "../routes";
import { TournamentsApiError, createTournamentsClient } from "./client";
import { Empty, Loaded, TournamentsContext, defaultLink, useApi, useTournaments, type LinkLike } from "./shared";
import { TournamentNav, type TournamentTab } from "./TournamentNav";
import { UpcomingTournamentsPage } from "./pages/UpcomingTournamentsPage";
import { HostTournamentPage } from "./pages/HostTournamentPage";
import { TabroomTournamentPage } from "./pages/TabroomTournamentPage";
import { TournamentAdminPage } from "./pages/TournamentAdminPage";
import { TournamentInviteLinks } from "./TournamentInviteDialog";
import { TournamentBallotDialog } from "./TournamentBallotDialog";
import { TournamentPricingDialog } from "./TournamentPricingDialog";
import { TournamentJudgeSignupDialog } from "./TournamentJudgeSignupDialog";
import { RoundPage } from "./pages/RoundPage";
import { ResultsPage } from "./pages/ResultsPage";
import { ResultSetPage } from "./pages/ResultSetPage";
import { TournamentSeasonContext, tournamentSeasonYear, type JudgeParadigmLookup, type JudgeProfileLookup, type RatingBadgeComponent, type TeamHoverCardComponent, type TeamRatingLookup } from "./enrichment";

export interface TournamentsAppProps {
  /** Path segments after `basePath` (a catch-all route's params). */
  segments?: readonly string[];
  /** Where the UI is mounted (default `/tournament`). */
  basePath?: string;
  /** Where the API handler is mounted (default `/api/tournaments`). Hosting and the admin view use it. */
  apiBase?: string;
  /** A read-only proxy to live Tabroom (e.g. `/api/tabroom-beta`), merged into the list when set. */
  liveApiBase?: string;
  /** The host's client-side link component (e.g. `next/link`); defaults to `<a>`. */
  Link?: LinkLike;
  /**
   * Replaces the current address without adding a history entry (e.g. a
   * Next.js router's `replace`). Used to send a page that does not exist to
   * the nearest one that does; defaults to `window.location.replace`.
   */
  replace?: (href: string) => void;
  /**
   * The host app's judge ballot API (e.g. `/api/judge-ballots`). When set,
   * every tournament gets a **Ballot** button that opens a modal where a
   * judge whose signed-in email matches their Tabroom account submits a
   * ballot, stored by that API and optionally sent on to Tabroom. See
   * `../ballots`. The `/ballot` address still opens that modal.
   */
  ballotApiBase?: string;
  /**
   * Looks an entry up in the team rankings for its event's format and the
   * season the tournament ran in (`query.season`). When set, pairings and
   * results show a matched entry's school logo, debaters' last names and
   * rating; an entry with no confident match is shown as before. See
   * `./enrichment`.
   */
  lookupTeamRating?: TeamRatingLookup;
  /**
   * The host's team stats hover card. When set, hovering an entry's label in
   * pairings and results opens it. See `./enrichment`.
   */
  TeamHoverCard?: TeamHoverCardComponent;
  /**
   * The host's rating badge. When set, a matched entry's label in pairings and
   * results shows the tier its rating earns (Elite, Legend, Perfect 10) at its
   * bottom; no rating or no tier shows nothing. See `./enrichment`.
   */
  RatingBadge?: RatingBadgeComponent;
  /**
   * Finds a judge's Tabroom paradigm by first and last name, for judges whose
   * pairing doesn't already carry one. A judge with a paradigm opens it in an
   * overlay when clicked.
   */
  lookupJudgeParadigm?: JudgeParadigmLookup;
  /**
   * Loads a live Tabroom judge's paradigm and voting record, by person id or
   * name. When set, every judge in pairings opens a dialog with both; a
   * hosted tournament's judges are read from `apiBase` without it.
   */
  lookupJudgeProfile?: JudgeProfileLookup;
  /** Where a judge edits their own paradigm on the host site, linked from the judge dialog. */
  paradigmEditorHref?: string;
}

export function TournamentsApp({
  segments = [],
  basePath = "/tournament",
  apiBase = "/api/tournaments",
  liveApiBase,
  Link = defaultLink,
  replace = defaultReplace,
  ballotApiBase,
  lookupTeamRating,
  TeamHoverCard,
  RatingBadge,
  lookupJudgeParadigm,
  lookupJudgeProfile,
  paradigmEditorHref,
}: TournamentsAppProps) {
  const value = useMemo(() => {
    const client = createTournamentsClient(apiBase, undefined, { liveApiBase });
    return {
      client,
      hrefs: tournamentHrefs(basePath, client.slugOf),
      Link,
      ballotApiBase,
      lookupTeamRating,
      TeamHoverCard,
      RatingBadge,
      lookupJudgeParadigm,
      lookupJudgeProfile,
      paradigmEditorHref,
    };
  }, [apiBase, liveApiBase, basePath, Link, ballotApiBase, lookupTeamRating, TeamHoverCard, RatingBadge, lookupJudgeParadigm, lookupJudgeProfile, paradigmEditorHref]);
  const route = matchTournamentRoute(segments);
  const base = basePath.replace(/\/+$/, "");
  const nearest = nearestTournamentSegments(segments);
  const fallback = {
    // The nearest page above a mistyped one — the tournament for a bad
    // section, the list for anything else.
    nearest: nearest.length ? `${base}/${nearest.join("/")}` : base || "/",
    // A tournament name that resolves to nothing has no page above it.
    upcoming: base || "/",
    replace,
  };
  return (
    <TournamentsContext.Provider value={value}>
      <RouteView route={route} fallback={fallback} />
    </TournamentsContext.Provider>
  );
}

const TAB_FOR: Partial<Record<TournamentRoute["page"], TournamentTab>> = {
  tournament: "results",
  rounds: "rounds",
  round: "rounds",
  results: "results",
  resultSet: "results",
  tabroom: "tabroom",
  ballot: "results",
};

function defaultReplace(href: string) {
  if (typeof window !== "undefined") window.location.replace(href);
}

/** Where a page that does not exist sends the viewer instead. */
interface Fallback {
  nearest: string;
  upcoming: string;
  replace: (href: string) => void;
}

/** Replaces the address with `href` once mounted, showing `children` meanwhile. */
function RedirectTo({ href, replace, children }: { href: string; replace: (href: string) => void; children: ReactNode }) {
  useEffect(() => {
    replace(href);
  }, [href, replace]);
  return <Empty>{children}</Empty>;
}

function RouteView({ route, fallback }: { route: TournamentRoute; fallback: Fallback }) {
  switch (route.page) {
    case "upcoming":
      return <UpcomingTournamentsPage />;
    case "host":
      return <HostTournamentPage />;
    case "notFound":
      return (
        <RedirectTo href={fallback.nearest} replace={fallback.replace}>
          That tournament page does not exist.
        </RedirectTo>
      );
    default:
      return "tournId" in route.tourn ? (
        <TournamentRouteView route={route} tournId={route.tourn.tournId} />
      ) : (
        <ResolveTournament route={route} year={route.tourn.year} slug={route.tourn.slug} fallback={fallback} />
      );
  }
}

/** Looks up the tourn id a `/<year>/<slug>` route names, then renders its page. */
function ResolveTournament({
  route,
  year,
  slug,
  fallback,
}: {
  route: TournamentPageRoute;
  year: number;
  slug: string;
  fallback: Fallback;
}) {
  const { client } = useTournaments();
  const state = useApi(`resolve:${year}/${slug}`, (signal) => client.resolve(year, slug, signal));
  // No tournament by that name: back to the list rather than an error note.
  if (state.status === "error" && state.error instanceof TournamentsApiError && state.error.status === 404) {
    return (
      <RedirectTo href={fallback.upcoming} replace={fallback.replace}>
        {state.error.message}
      </RedirectTo>
    );
  }
  return (
    <div className={state.status === "ready" ? undefined : "mx-auto max-w-5xl p-4 md:p-6"}>
      <Loaded state={state}>{(tournId) => <TournamentRouteView route={route} tournId={tournId} />}</Loaded>
    </div>
  );
}

/**
 * Rewrites the address bar to the tournament's named URL (`/<year>/<slug>/…`)
 * once its name is known, without a navigation, so an id link or an old
 * `/practice/tournaments/<id>` bookmark settles on the canonical address.
 */
function useCanonicalHref(route: TournamentPageRoute, tournId: number, known: boolean) {
  const { hrefs, client } = useTournaments();
  useEffect(() => {
    if (!known || typeof window === "undefined" || !client.slugOf(tournId)) return;
    const href = hrefs.forRoute(route, tournId);
    const { pathname, search, hash } = window.location;
    if (decodeURI(pathname) !== decodeURI(href)) window.history.replaceState(window.history.state, "", `${href}${search}${hash}`);
  }, [route, tournId, known, hrefs, client]);
}

function TournamentRouteView({ route, tournId }: { route: TournamentPageRoute; tournId: number }) {
  if (route.page === "admin") return <AdminRoute route={route} tournId={tournId} />;
  return (
    <TournamentShell route={route} tournId={tournId} tab={TAB_FOR[route.page] ?? "invite"}>
      {(invite) => {
        switch (route.page) {
          case "tournament":
          case "rounds":
          case "results":
          case "ballot":
            return <ResultsPage tournId={tournId} start={invite.start} end={invite.end} />;
          case "round":
            return <RoundPage tournId={tournId} eventAbbr={route.eventAbbr} roundName={route.roundName} />;
          case "resultSet":
            return <ResultSetPage tournId={tournId} resultSetId={route.resultSetId} />;
          case "tabroom":
            return <TabroomTournamentPage tournId={tournId} name={invite.name} />;
        }
      }}
    </TournamentShell>
  );
}

/**
 * Read from the hosting API directly, so a tournament that is not published
 * (or not public) still opens for its admins. Its name for the address bar
 * comes from the public invite when there is one.
 */
function AdminRoute({ route, tournId }: { route: TournamentPageRoute; tournId: number }) {
  const { client } = useTournaments();
  const state = useApi(`admin-name:${tournId}`, (signal) =>
    client.slugOf(tournId) ? Promise.resolve(true) : client.invite(tournId, signal).then(() => true, () => false),
  );
  useCanonicalHref(route, tournId, state.status === "ready" && state.data);
  return <TournamentAdminPage tournId={tournId} />;
}

/**
 * Loads the tournament's invite once, for its name and the invite tab, and
 * gives its pages the season it ran in, so rankings match that season.
 */
function TournamentShell({
  route,
  tournId,
  tab,
  children,
}: {
  route: TournamentPageRoute;
  tournId: number;
  tab: TournamentTab;
  children: (invite: Awaited<ReturnType<ReturnType<typeof createTournamentsClient>["invite"]>>) => ReactNode;
}) {
  const { client, hrefs } = useTournaments();
  const state = useApi(`invite:${tournId}`, (signal) => client.invite(tournId, signal));
  const [inviteOpen, setInviteOpen] = useState(false);
  const [invitePageId, setInvitePageId] = useState<number | null>(null);
  const [ballotOpen, setBallotOpen] = useState(route.page === "ballot");
  const [pricingOpen, setPricingOpen] = useState(false);
  const [judgeSignupOpen, setJudgeSignupOpen] = useState(false);
  useCanonicalHref(route, tournId, state.status === "ready");
  useEffect(() => {
    const openFromHash = () => {
      const match = /^#page-(\d+)$/.exec(window.location.hash);
      if (!match && window.location.hash !== "#invitation") return;
      setInvitePageId(match ? Number(match[1]) : null);
      setInviteOpen(true);
    };
    openFromHash();
    window.addEventListener("hashchange", openFromHash);
    return () => window.removeEventListener("hashchange", openFromHash);
  }, [tournId]);
  const openInvite = (pageId: number | null = null) => {
    setInvitePageId(pageId);
    setInviteOpen(true);
  };
  const closeInvite = () => {
    setInviteOpen(false);
    setInvitePageId(null);
    if (typeof window !== "undefined" && /^#(page-\d+|invitation)$/.test(window.location.hash)) {
      window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}`);
    }
  };
  const closeBallot = () => {
    setBallotOpen(false);
    if (route.page === "ballot" && typeof window !== "undefined") {
      window.history.replaceState(window.history.state, "", hrefs.tournament(tournId));
    }
  };
  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 md:p-6">
      <Loaded state={state}>
        {(invite) => (
          <TournamentSeasonContext.Provider value={tournamentSeasonYear(invite.start)}>
            <TournamentNav
              tournId={tournId}
              active={inviteOpen ? "invite" : tab}
              name={invite.name}
              source={client.sourceOf(tournId)}
              invite={invite}
              onOpenInvite={() => openInvite(null)}
              onOpenBallot={() => setBallotOpen(true)}
              onOpenPricing={() => setPricingOpen(true)}
              onOpenJudgeSignup={() => setJudgeSignupOpen(true)}
            />
            <TournamentInviteLinks
              invite={invite}
              open={inviteOpen}
              pageId={invitePageId}
              onOpen={(pageId) => openInvite(pageId ?? null)}
              onClose={closeInvite}
            />
            <TournamentBallotDialog
              open={ballotOpen}
              tournId={tournId}
              name={invite.name}
              events={(invite.Events ?? []).map((e) => e.abbr)}
              onClose={closeBallot}
            />
            <TournamentPricingDialog open={pricingOpen} events={invite.Events ?? []} onClose={() => setPricingOpen(false)} />
            <TournamentJudgeSignupDialog
              open={judgeSignupOpen}
              tournId={tournId}
              tournName={invite.name}
              start={invite.start}
              state={invite.state}
              events={invite.Events ?? []}
              onClose={() => setJudgeSignupOpen(false)}
            />
            {children(invite)}
          </TournamentSeasonContext.Provider>
        )}
      </Loaded>
    </div>
  );
}
