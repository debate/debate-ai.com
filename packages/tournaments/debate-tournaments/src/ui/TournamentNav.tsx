"use client";

import type { TournamentInvite, TournamentSource } from "./client";
import { Badge, buttonVariants, tabsListClass, tabsTriggerClass } from "./primitives";
import { BackLink, useTournaments } from "./shared";
import { TournamentLinksMenu } from "./TournamentLinksMenu";
import { TournamentRegisterButton } from "./TournamentRegisterButton";

export type TournamentTab = "invite" | "rounds" | "results" | "tabroom" | "ballot" | "admin";

/**
 * Tab strip for one tournament's pages. The last tab depends on where the
 * tournament lives: one hosted on this site gets its **Admin** view (on the
 * hosting API), one on live Tabroom gets Tabroom's own page, framed. Given the
 * invite, an **Info & links** dropdown beside the tabs carries the tournament's
 * Tabroom sidebar (see `TournamentLinksMenu`). **Pricing** opens the events
 * and fees modal. **Sign up to judge** opens volunteer, paid-job and
 * school-need posts. **Ballot**, when the host has a ballot API, is a button
 * that opens the ballot modal rather than a tab.
 */
export function TournamentNav({
  tournId,
  active,
  name,
  source = "hosted",
  invite,
  onOpenInvite,
  onOpenBallot,
  onOpenPricing,
  onOpenJudgeSignup,
}: {
  tournId: number;
  active: TournamentTab;
  name?: string;
  source?: TournamentSource;
  invite?: TournamentInvite;
  onOpenInvite?: () => void;
  onOpenBallot?: () => void;
  onOpenPricing?: () => void;
  onOpenJudgeSignup?: () => void;
}) {
  const { hrefs, Link, ballotApiBase } = useTournaments();
  const tabs: Array<[TournamentTab, string, string]> = [
    ["rounds", "Pairings", hrefs.rounds(tournId)],
    ["results", "Results", hrefs.results(tournId)],
    // No Tabroom tab: the web app does not link out to Tabroom.
    ...(source === "hosted" ? [["admin", "Admin", hrefs.admin(tournId)] as [TournamentTab, string, string]] : []),
  ];
  return (
    <div className="space-y-3">
      <BackLink href={hrefs.upcoming()}>All tournaments</BackLink>
      {name && (
        <h1 className="flex flex-wrap items-center gap-2 text-2xl font-bold tracking-tight">
          {name}
          {source === "hosted" ? <Badge variant="outline">Hosted here</Badge> : null}
        </h1>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <nav className={tabsListClass} aria-label="Tournament sections">
          <button
            type="button"
            className={tabsTriggerClass(active === "invite")}
            aria-haspopup="dialog"
            onClick={() => onOpenInvite?.()}
          >
            Invite
          </button>
          {tabs.map(([key, label, href]) => (
            <Link key={key} href={href} className={tabsTriggerClass(key === active)} aria-current={key === active ? "page" : undefined}>
              {label}
            </Link>
          ))}
        </nav>
        {invite ? <TournamentLinksMenu invite={invite} source={source} /> : null}
        <button
          type="button"
          className={buttonVariants({ variant: "outline", size: "sm" })}
          aria-haspopup="dialog"
          onClick={() => onOpenPricing?.()}
        >
          Pricing
        </button>
        {ballotApiBase ? (
          <button
            type="button"
            className={buttonVariants({ variant: "outline", size: "sm" })}
            aria-haspopup="dialog"
            onClick={() => onOpenBallot?.()}
          >
            Ballot
          </button>
        ) : null}
        <button
          type="button"
          className={buttonVariants({ variant: "outline", size: "sm" })}
          aria-haspopup="dialog"
          onClick={() => onOpenJudgeSignup?.()}
        >
          Sign up to judge
        </button>
        <TournamentRegisterButton
          target={{ tournId, tournName: name || invite?.name || `Tournament ${tournId}`, tournSource: source }}
        />
      </div>
    </div>
  );
}
