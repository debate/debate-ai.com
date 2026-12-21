"use client";

import { BackLink, useTournaments } from "../shared";

/** The Tabroom site framed for this specific tournament, so you can register,
 * submit ballots and access Tabroom-only admin tools without leaving the app.
 * No longer linked from the tournament nav. */
export function TabroomTournamentPage({ tournId, name }: { tournId: number; name?: string }) {
  const { hrefs } = useTournaments();
  const src = `https://beta.tabroom.com/invite/${tournId}`;
  return (
    <div className="space-y-3">
      <BackLink href={hrefs.tournament(tournId)}>{name || "Tournament"} overview</BackLink>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          You are viewing Tabroom's own page for this tournament. Use it to register, enter ballots and manage entries.
        </p>
      </div>
      <div className="rounded-lg border bg-card">
        <iframe
          src={src}
          title={`Tabroom: ${name ?? tournId}`}
          loading="lazy"
          className="h-[calc(100dvh-140px)] w-full border-0"
        />
      </div>
    </div>
  );
}
