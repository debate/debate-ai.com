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
