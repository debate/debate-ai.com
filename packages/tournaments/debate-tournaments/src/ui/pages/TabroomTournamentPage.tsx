"use client";

import { BackLink, useTournaments } from "../shared";

/** The Tabroom site framed for this specific tournament, so you can register,
 * submit ballots and access Tabroom-only admin tools without leaving the app.
 * No longer linked from the tournament nav. */
export function TabroomTournamentPage({ tournId, name }: { tournId: number; name?: string }) {
  const { hrefs, ballotApiBase } = useTournaments();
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
        <div className="mt-2 flex items-center gap-2">
          <a
            href={src}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm text-primary hover:underline"
          >
            Open Tabroom registration page
          </a>
          {ballotApiBase ? (
            <a
              href={hrefs.ballot(tournId)}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm text-primary hover:underline ml-2"
            >
              Submit ballot
            </a>
          ) : null}
        </div>
      </div>
    </div>
  );
}
