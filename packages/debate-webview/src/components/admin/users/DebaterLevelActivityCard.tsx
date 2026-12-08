"use client";

/**
 * @fileoverview Admin → Users card: per-debater Debater Level activity
 * counts (cards cut, drills practiced, practice wins, …) from the
 * account-synced `debaterLevel` tool records. Data from
 * `GET /api/admin/debater-level/activity`.
 */

import { useCallback, useEffect, useState } from "react";
import { Button } from "../../../ui/primitives/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../../../ui/primitives/card";

interface ActivityKindMeta {
  kind: string;
  label: string;
}

interface DebaterRow {
  userId: string;
  name: string;
  email: string;
  totalXp: number;
  counts: Record<string, number>;
  updatedAt: string | null;
}

interface ActivityResponse {
  activityKinds: ActivityKindMeta[];
  debaters: DebaterRow[];
}

type State =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; data: ActivityResponse };

const dateFormatter = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  year: "numeric",
});

function formatDate(value: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : dateFormatter.format(date);
}

/** Compact header labels so activity columns still fit. */
const SHORT_LABELS: Record<string, string> = {
  card_cut: "Cards",
  rebuttal_redo: "Rebuttals",
  speech_delivered: "Speeches",
  drill_practiced: "Drills",
  practice_round: "Practice",
  practice_win: "Pr. wins",
  challenge_played: "Challenges",
  challenge_won: "Ch. wins",
  challenge_boost: "Streaks",
  video_watched: "Videos",
  wiki_card_synced: "Wiki",
  article_read: "Articles",
};

export function DebaterLevelActivityCard() {
  const [state, setState] = useState<State>({ status: "loading" });

  const load = useCallback(async () => {
    setState({ status: "loading" });
    try {
      const res = await fetch("/api/admin/debater-level/activity");
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error || `Failed (${res.status})`);
      }
      const data = (await res.json()) as ActivityResponse;
      setState({ status: "ready", data });
    } catch (error) {
      setState({
        status: "error",
        message: error instanceof Error ? error.message : "Failed to load",
      });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const kinds = state.status === "ready" ? state.data.activityKinds : [];
  const debaters = state.status === "ready" ? state.data.debaters : [];

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
        <div className="space-y-1.5">
          <CardTitle>Debater Level activity</CardTitle>
          <CardDescription>
            Lifetime counts for each auto-tracked practice action, from each
            account&apos;s synced Debater Level progress. Only accounts that
            have earned XP appear here.
          </CardDescription>
        </div>
        <Button variant="outline" size="sm" onClick={() => void load()} disabled={state.status === "loading"}>
          {state.status === "loading" ? "Loading…" : "Refresh"}
        </Button>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {state.status === "error" && <p className="text-destructive text-sm">{state.message}</p>}
        {state.status === "loading" && debaters.length === 0 && (
          <p className="text-muted-foreground text-sm">Loading Debater Level activity…</p>
        )}
        {state.status === "ready" && debaters.length === 0 && (
          <p className="text-muted-foreground text-sm">
            No synced Debater Level progress yet. Counts appear after debaters
            earn XP in-product and their account syncs.
          </p>
        )}
        {debaters.length > 0 && (
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full min-w-[64rem] text-sm">
              <thead className="bg-muted">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">Debater</th>
                  <th className="px-3 py-2 text-right font-medium" title="Total XP">
                    XP
                  </th>
                  {kinds.map((kind) => (
                    <th
                      key={kind.kind}
                      className="px-2 py-2 text-right font-medium"
                      title={kind.label}
                    >
                      {SHORT_LABELS[kind.kind] ?? kind.label}
                    </th>
                  ))}
                  <th className="px-3 py-2 text-left font-medium">Updated</th>
                </tr>
              </thead>
              <tbody>
                {debaters.map((row) => (
                  <tr key={row.userId} className="border-t hover:bg-accent/40">
                    <td className="px-3 py-2">
                      <div className="flex flex-col">
                        <span className="font-medium">{row.name || "—"}</span>
                        <span className="text-muted-foreground text-xs">{row.email}</span>
                      </div>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{row.totalXp.toLocaleString()}</td>
                    {kinds.map((kind) => (
                      <td key={kind.kind} className="px-2 py-2 text-right tabular-nums">
                        {(row.counts[kind.kind] ?? 0).toLocaleString()}
                      </td>
                    ))}
                    <td className="px-3 py-2 text-muted-foreground whitespace-nowrap">
                      {formatDate(row.updatedAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
