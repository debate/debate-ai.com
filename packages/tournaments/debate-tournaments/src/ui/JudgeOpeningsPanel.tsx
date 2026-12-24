"use client";

/**
 * Paired judge-pool listings for a hosted tournament's openings.
 *
 * The host names how many judges each event needs. The site pairs those
 * openings with listed judges who are free on the tournament dates; this
 * panel reads that pairing from `/api/judge-pool/openings`.
 */

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "./primitives";

export interface HostJudgeOpening {
  eventId: number;
  eventAbbr: string;
  eventName: string;
  judgesNeeded: number;
  remaining: number;
  judges: Array<{ id: string; name: string }>;
}

export function JudgeOpeningsPanel({ tournId }: { tournId: number }) {
  const [openings, setOpenings] = useState<HostJudgeOpening[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/judge-pool/openings?tournId=${tournId}`, { credentials: "include", headers: { accept: "application/json" } })
      .then(async (response) => {
        if (!response.ok) throw new Error("Could not load paired judges.");
        return (await response.json()) as { openings?: HostJudgeOpening[] };
      })
      .then((body) => {
        if (!cancelled) setOpenings(body.openings ?? []);
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(cause instanceof Error ? cause.message : "Could not load paired judges.");
      });
    return () => {
      cancelled = true;
    };
  }, [tournId]);

  if (error) {
    return (
      <p className="text-sm text-muted-foreground" role="status">
        {error}
      </p>
    );
  }
  if (!openings) {
    return <p className="text-sm text-muted-foreground">Looking for judges who are free on these dates…</p>;
  }
  if (openings.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Paired judges</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <p className="text-muted-foreground">
          Listed judges who judge these events and are available on the tournament dates. A judge who is not
          free those dates is not paired.
        </p>
        <ul className="space-y-3">
          {openings.map((opening) => (
            <li key={opening.eventId} className="rounded-lg border p-3">
              <p className="font-medium">
                {opening.eventName}{" "}
                <span className="font-normal text-muted-foreground">
                  · {opening.judges.length} of {opening.judgesNeeded} filled
                </span>
              </p>
              {opening.judges.length > 0 ? (
                <ul className="mt-2 list-disc pl-5">
                  {opening.judges.map((judge) => (
                    <li key={judge.id}>{judge.name}</li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-muted-foreground">No listed judge is available for this event on these dates.</p>
              )}
              {opening.remaining > 0 ? (
                <p className="mt-1 text-xs text-muted-foreground">
                  {opening.remaining} {opening.remaining === 1 ? "opening" : "openings"} still unfilled.
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
