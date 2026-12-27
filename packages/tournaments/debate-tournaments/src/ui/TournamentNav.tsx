"use client";

import type { TournamentInvite, TournamentSource } from "./client";
import { Badge, buttonVariants } from "./primitives";
import { ClipboardCheck, DollarSign, Send, Settings2, UserPlus } from "lucide-react";
import { BackLink, useTournaments } from "./shared";
import { TournamentLinksMenu } from "./TournamentLinksMenu";
import { TournamentRegisterButton } from "./TournamentRegisterButton";

/**
 * Buttons for one tournament's page. **Invite** opens the invitation modal.
 * Given the invite, an **Info & links** dropdown carries the tournament's
 * Tabroom sidebar (see `TournamentLinksMenu`). **Pricing** opens the events
 * and fees modal. **Sign up to judge** opens volunteer, paid-job and
 * school-need posts. **Ballot**, when the host has a ballot API, is a button
 * that opens the ballot modal. A tournament hosted on this site also gets an
 * **Admin** button.
 */
export function TournamentNav({
  tournId,
  name,
  source = "hosted",
  invite,
  onOpenInvite,
  onOpenBallot,
  onOpenPricing,
  onOpenJudgeSignup,
}: {
  tournId: number;
  name?: string;
  source?: TournamentSource;
  invite?: TournamentInvite;
  onOpenInvite?: () => void;
  onOpenBallot?: () => void;
  onOpenPricing?: () => void;
  onOpenJudgeSignup?: () => void;
}) {
  const { hrefs, Link, ballotApiBase } = useTournaments();
  const admin = source === "hosted";
  return (
    <div className="space-y-3">
     
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className={buttonVariants({ variant: "outline", size: "sm" })}
          aria-haspopup="dialog"
          onClick={() => onOpenInvite?.()}
        >
          <Send />
          Invite
        </button>
        {admin ? (
          <Link href={hrefs.admin(tournId)} className={buttonVariants({ variant: "outline", size: "sm" })}>
            <Settings2 />
            Admin
          </Link>
        ) : null}
        {invite ? <TournamentLinksMenu invite={invite} source={source} /> : null}
        <button
          type="button"
          className={buttonVariants({ variant: "outline", size: "sm" })}
          aria-haspopup="dialog"
          onClick={() => onOpenPricing?.()}
        >
          <DollarSign />
          Pricing
        </button>
        {ballotApiBase ? (
          <button
            type="button"
            className={buttonVariants({ variant: "outline", size: "sm" })}
            aria-haspopup="dialog"
            onClick={() => onOpenBallot?.()}
          >
            <ClipboardCheck />
            Ballot
          </button>
        ) : null}
        <button
          type="button"
          className={buttonVariants({ variant: "outline", size: "sm" })}
          aria-haspopup="dialog"
          onClick={() => onOpenJudgeSignup?.()}
        >
          <UserPlus />
          Sign up to judge
        </button>
        {/* Keyed so another tournament never starts from this one's saved form. */}
        <TournamentRegisterButton
          key={tournId}
          target={{ tournId, tournName: name || invite?.name || `Tournament ${tournId}`, tournSource: source }}
        />
      </div>
       {name && (
        <h1 className="flex flex-wrap items-center gap-2 text-2xl font-bold tracking-tight">
          {name}
          {admin ? <Badge variant="outline">Hosted here</Badge> : null}
        </h1>
      )}
    </div>
  );
}
