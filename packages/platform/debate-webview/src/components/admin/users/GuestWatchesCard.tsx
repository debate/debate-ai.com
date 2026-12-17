"use client";

/**
 * @fileoverview Admin → Users card for guest (signed-out) video watching:
 * summary totals plus a daily line chart of distinct guest video opens.
 * Data from `GET /api/admin/videos/guest-watches`. Chart shape matches
 * Admin → Overview's Daily users (Amplitude) SVG line chart.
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../../ui/primitives/select";

interface GuestWatchTotals {
  totalWatches: number;
  uniqueGuests: number;
  uniqueVideos: number;
  totalWatchSeconds: number;
}

interface GuestWatchDayPoint {
  label: string;
  watches: number;
}

interface GuestWatchesResponse {
  totals: GuestWatchTotals;
  daily: GuestWatchDayPoint[];
  days: number;
}

type State =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; data: GuestWatchesResponse };

const DAYS_OPTIONS = [7, 30, 90];

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})/;

/** "2026-04-16" as `short` ("Apr 16") for the axis and in full ("Apr 16, 2026") for tooltips. */
function formatLabel(label: string, style: "short" | "full"): string {
  const match = ISO_DATE.exec(label);
  const month = match ? MONTH_NAMES[Number(match[2]) - 1] : undefined;
  if (!match || !month) return label;
  const day = Number(match[3]);
  return style === "short" ? `${month} ${day}` : `${month} ${day}, ${match[1]}`;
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

const WIDTH = 640;
const HEIGHT = 240;
const PAD = { top: 16, right: 16, bottom: 28, left: 48 };

/** Rounds `max` up to 1, 2 or 5 times a power of ten so the gridlines land on tidy numbers. */
function niceMax(max: number): number {
  if (max <= 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(max));
  const step = [1, 2, 5, 10].find((candidate) => candidate * magnitude >= max) ?? 10;
  return step * magnitude;
}

function chartSummary(points: GuestWatchDayPoint[]) {
  const values = points.map((point) => point.watches);
  const total = values.reduce((sum, value) => sum + value, 0);
  const peak = Math.max(...values);
  const peakPoint = points.find((point) => point.watches === peak)!;
  const latest = points[points.length - 1]!;
  const activeDays = values.filter((value) => value > 0).length;
  return {
    latest,
    peak,
    peakPoint,
    average: total / points.length,
    activeDays,
  };
}

function LineChart({ points }: { points: GuestWatchDayPoint[] }) {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const top = niceMax(Math.max(...points.map((point) => point.watches)));
  const innerWidth = WIDTH - PAD.left - PAD.right;
  const innerHeight = HEIGHT - PAD.top - PAD.bottom;
  const x = (index: number) =>
    PAD.left + (points.length === 1 ? innerWidth / 2 : (index / (points.length - 1)) * innerWidth);
  const y = (watches: number) => PAD.top + innerHeight - (watches / top) * innerHeight;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((fraction) => fraction * top);
  const labelEvery = Math.ceil(points.length / 8);
  const linePoints = points.map((point, index) => `${x(index)},${y(point.watches)}`).join(" ");
  const areaPath = [
    `M ${x(0)} ${y(0)}`,
    ...points.map((point, index) => `L ${x(index)} ${y(point.watches)}`),
    `L ${x(points.length - 1)} ${y(0)}`,
    "Z",
  ].join(" ");
  const hovered = hoverIndex === null ? null : points[hoverIndex];

  return (
    <div className="relative" data-testid="guest-watches-chart" onMouseLeave={() => setHoverIndex(null)}>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label="Guest video watches per day"
        className="h-auto w-full"
      >
        <defs>
          <linearGradient id="guest-watches-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-primary, currentColor)" stopOpacity="0.22" />
            <stop offset="100%" stopColor="var(--color-primary, currentColor)" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={PAD.left} x2={WIDTH - PAD.right} y1={y(tick)} y2={y(tick)} className="stroke-border" strokeWidth={1} />
            <text x={PAD.left - 8} y={y(tick)} textAnchor="end" dominantBaseline="middle" className="fill-muted-foreground text-[11px]">
              {tick.toLocaleString()}
            </text>
          </g>
        ))}
        <path d={areaPath} fill="url(#guest-watches-fill)" />
        <polyline
          fill="none"
          className="stroke-primary"
          strokeWidth={2}
          strokeLinejoin="round"
          points={linePoints}
        />
        {hoverIndex !== null && (
          <line
            x1={x(hoverIndex)}
            x2={x(hoverIndex)}
            y1={PAD.top}
            y2={HEIGHT - PAD.bottom}
            className="stroke-muted-foreground/40"
            strokeWidth={1}
            strokeDasharray="4 4"
          />
        )}
        {points.map((point, index) => (
          <g key={`${point.label}-${index}`}>
            <circle
              cx={x(index)}
              cy={y(point.watches)}
              r={hoverIndex === index ? 5 : 3.5}
              className="fill-primary"
              onMouseEnter={() => setHoverIndex(index)}
              style={{ cursor: "pointer" }}
            >
              <title>{`${formatLabel(point.label, "full")}: ${point.watches.toLocaleString()} watches`}</title>
            </circle>
            {/* Invisible hit target so sparse days are easier to hover. */}
            <circle
              cx={x(index)}
              cy={y(point.watches)}
              r={10}
              fill="transparent"
              onMouseEnter={() => setHoverIndex(index)}
              style={{ cursor: "pointer" }}
            />
            {index % labelEvery === 0 && (
              <text x={x(index)} y={HEIGHT - 8} textAnchor="middle" className="fill-muted-foreground text-[11px]">
                {formatLabel(point.label, "short")}
              </text>
            )}
          </g>
        ))}
      </svg>
      {hovered && hoverIndex !== null && (
        <div
          data-testid="guest-watches-hover"
          className="bg-foreground text-background pointer-events-none absolute z-10 max-w-56 -translate-x-1/2 rounded-md px-3 py-2 text-xs shadow-md"
          style={{
            left: `${(x(hoverIndex) / WIDTH) * 100}%`,
            top: `${Math.max(8, (y(hovered.watches) / HEIGHT) * 100 - 12)}%`,
          }}
        >
          <p className="font-medium">{formatLabel(hovered.label, "full")}</p>
          <p className="mt-0.5">
            {hovered.watches.toLocaleString()} guest {hovered.watches === 1 ? "watch" : "watches"}
          </p>
          <p className="text-background/70 mt-1">Distinct guest video opens that day.</p>
        </div>
      )}
    </div>
  );
}

function DailyWatchesSummary({ points }: { points: GuestWatchDayPoint[] }) {
  const summary = chartSummary(points);
  const chips = [
    {
      label: "Latest",
      value: summary.latest.watches.toLocaleString(),
      detail: formatLabel(summary.latest.label, "full"),
    },
    {
      label: "Peak",
      value: summary.peak.toLocaleString(),
      detail: formatLabel(summary.peakPoint.label, "full"),
    },
    {
      label: "Average",
      value: Math.round(summary.average).toLocaleString(),
      detail: "Mean guest watches / day",
    },
    {
      label: "Active days",
      value: summary.activeDays.toLocaleString(),
      detail: "Days with at least one guest watch",
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4" data-testid="guest-watches-summary">
      {chips.map((chip) => (
        <div key={chip.label} className="rounded-md border px-2 py-1" title={chip.detail}>
          <div className="text-muted-foreground text-[11px] leading-tight">{chip.label}</div>
          <div className="text-sm font-semibold tabular-nums leading-tight">{chip.value}</div>
          <div className="text-muted-foreground truncate text-[11px] leading-tight">{chip.detail}</div>
        </div>
      ))}
    </div>
  );
}

export function GuestWatchesCard() {
  const [days, setDays] = useState(30);
  const [state, setState] = useState<State>({ status: "loading" });

  const load = useCallback(async () => {
    setState({ status: "loading" });
    try {
      const res = await fetch(`/api/admin/videos/guest-watches?days=${days}`, {
        credentials: "include",
      });
      const body = (await res.json().catch(() => ({}))) as GuestWatchesResponse & { error?: string };
      if (!res.ok) throw new Error(body?.error || `Request failed: ${res.status}`);
      setState({ status: "ready", data: body });
    } catch (err) {
      setState({ status: "error", message: (err as Error).message });
    }
  }, [days]);

  useEffect(() => {
    load();
  }, [load]);

  const hasActivity =
    state.status === "ready" &&
    (state.data.totals.totalWatches > 0 || state.data.daily.some((point) => point.watches > 0));

  return (
    <Card data-testid="guest-watches-card">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0 px-4 py-3">
        <div className="min-w-0 space-y-0.5">
          <CardTitle className="text-base">Guest video watches</CardTitle>
          <CardDescription className="text-xs">
            Guest video opens per day (UTC). Re-opening the same video does not count twice; hours
            from playback progress. Signed-in watches stay on the Users table above.
          </CardDescription>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Select value={String(days)} onValueChange={(value) => setDays(Number(value))}>
            <SelectTrigger className="h-7 w-28 text-xs" aria-label="Days">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {DAYS_OPTIONS.map((option) => (
                <SelectItem key={option} value={String(option)}>
                  {option} days
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            size="sm"
            variant="outline"
            className="h-7 px-2 text-xs"
            onClick={load}
            disabled={state.status === "loading"}
          >
            {state.status === "loading" ? "…" : "Refresh"}
          </Button>
        </div>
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

            {!hasActivity ? (
              <p className="text-muted-foreground">No guest watches recorded yet.</p>
            ) : (
              <div className="flex flex-col gap-3">
                <DailyWatchesSummary points={state.data.daily} />
                <LineChart points={state.data.daily} />
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
