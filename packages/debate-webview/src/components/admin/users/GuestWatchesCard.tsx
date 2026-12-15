"use client";

/**
 * @fileoverview Admin → Users card for guest (signed-out) video watching:
 * how many videos guests have opened, hours watched, and a compact
 * leaderboard of guest visitors by watch activity with coarse city from
 * Cloudflare edge metadata. Data from `GET /api/admin/videos/guest-watches`.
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

interface GuestWatchTotals {
  totalWatches: number;
  uniqueGuests: number;
  uniqueVideos: number;
  totalWatchSeconds: number;
}

interface TopGuestByIp {
  ipHash: string;
  watches: number;
  watchedSeconds: number;
  lastWatchedAt: number;
  city: string | null;
  region: string | null;
  country: string | null;
}

interface GuestWatchesResponse {
  totals: GuestWatchTotals;
  topGuests: TopGuestByIp[];
}

type State =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; data: GuestWatchesResponse };

const dateFormatter = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
});

function formatWatchedAt(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "—";
  return dateFormatter.format(new Date(seconds * 1000));
}

/** Short label for a salted IP hash — never the raw address. */
function guestHashLabel(ipHash: string): string {
  return `${ipHash.slice(0, 8)}…`;
}

/**
 * Human place label for a guest row. Prefers city, then region, then country;
 * falls back to the salted hash when Cloudflare had nothing to report (local
 * dev, CF anycast / WARP exits, or rows written before location columns existed).
 */
function guestPlaceLabel(guest: TopGuestByIp): string {
  const parts = [guest.city, guest.region, guest.country].filter(
    (part): part is string => typeof part === "string" && part.trim().length > 0,
  );
  if (parts.length === 0) return guestHashLabel(guest.ipHash);
  if (guest.city && guest.region) return `${guest.city}, ${guest.region}`;
  if (guest.city && guest.country) return `${guest.city}, ${guest.country}`;
  if (guest.city) return guest.city;
  if (guest.region && guest.country) return `${guest.region}, ${guest.country}`;
  return parts[0]!;
}

/** Hours with one decimal when under 10, otherwise whole hours. */
function formatWatchHours(seconds: number): string {
  const hours = Math.max(0, seconds) / 3600;
  if (hours <= 0) return "0";
  if (hours < 10) return hours.toFixed(1);
  return Math.round(hours).toLocaleString();
}

type SummaryTile =
  | { key: "totalWatches" | "uniqueGuests" | "uniqueVideos"; label: string; hint: string; kind: "count" }
  | { key: "totalWatchSeconds"; label: string; hint: string; kind: "hours" };

const SUMMARY_TILES: SummaryTile[] = [
  { key: "totalWatches", label: "Opens", hint: "Distinct guest video opens", kind: "count" },
  { key: "uniqueGuests", label: "IPs", hint: "Distinct salted guest addresses", kind: "count" },
  { key: "uniqueVideos", label: "Videos", hint: "Distinct videos opened by guests", kind: "count" },
  {
    key: "totalWatchSeconds",
    label: "Hours",
    hint: "Accumulated guest playback time",
    kind: "hours",
  },
];

export function GuestWatchesCard() {
  const [state, setState] = useState<State>({ status: "loading" });

  const load = useCallback(async () => {
    setState({ status: "loading" });
    try {
      const res = await fetch("/api/admin/videos/guest-watches", { credentials: "include" });
      const body = (await res.json().catch(() => ({}))) as GuestWatchesResponse & { error?: string };
      if (!res.ok) throw new Error(body?.error || `Request failed: ${res.status}`);
      setState({ status: "ready", data: body });
    } catch (err) {
      setState({ status: "error", message: (err as Error).message });
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <Card data-testid="guest-watches-card">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0 px-4 py-3">
        <div className="min-w-0 space-y-0.5">
          <CardTitle className="text-base">Guest video watches</CardTitle>
          <CardDescription className="text-xs">
            Ranked by salted guest IP. Re-opening the same video does not count twice; hours from
            playback progress. Signed-in watches stay on the Users table above.
          </CardDescription>
        </div>
        <Button size="sm" variant="outline" className="h-7 shrink-0 px-2 text-xs" onClick={load} disabled={state.status === "loading"}>
          {state.status === "loading" ? "…" : "Refresh"}
        </Button>
      </CardHeader>
      <CardContent className="space-y-2 px-4 pb-3 pt-0 text-xs">
        {state.status === "error" && (
          <p role="alert" className="text-destructive">
            {state.message}
          </p>
        )}

        {state.status === "loading" && <p className="text-muted-foreground">Loading…</p>}

        {state.status === "ready" && (
          <>
            <div className="grid grid-cols-4 gap-1.5">
              {SUMMARY_TILES.map((tile) => (
                <div key={tile.key} className="rounded-md border px-2 py-1" title={tile.hint}>
                  <div className="text-muted-foreground text-[11px] leading-tight">{tile.label}</div>
                  <div className="text-sm font-semibold tabular-nums leading-tight">
                    {tile.kind === "hours"
                      ? formatWatchHours(state.data.totals.totalWatchSeconds)
                      : state.data.totals[tile.key].toLocaleString()}
                  </div>
                </div>
              ))}
            </div>

            {state.data.topGuests.length === 0 ? (
              <p className="text-muted-foreground">No guest watches recorded yet.</p>
            ) : (
              <div className="max-h-48 overflow-auto rounded-md border">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 border-b bg-muted/40 text-muted-foreground">
                    <tr>
                      <th className="px-2 py-1 font-medium">#</th>
                      <th className="px-2 py-1 font-medium">City</th>
                      <th className="px-2 py-1 font-medium text-right">Videos</th>
                      <th className="px-2 py-1 font-medium text-right">Hours</th>
                      <th className="px-2 py-1 font-medium">Last</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {state.data.topGuests.map((guest, index) => (
                      <tr key={guest.ipHash}>
                        <td className="px-2 py-1 tabular-nums text-muted-foreground">{index + 1}</td>
                        <td className="max-w-[10rem] truncate px-2 py-1" title={`${guestPlaceLabel(guest)} · ${guest.ipHash}`}>
                          {guestPlaceLabel(guest)}
                        </td>
                        <td className="px-2 py-1 text-right tabular-nums font-medium">
                          {guest.watches.toLocaleString()}
                        </td>
                        <td className="px-2 py-1 text-right tabular-nums font-medium">
                          {formatWatchHours(guest.watchedSeconds ?? 0)}
                        </td>
                        <td className="whitespace-nowrap px-2 py-1 text-muted-foreground">
                          {formatWatchedAt(guest.lastWatchedAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
