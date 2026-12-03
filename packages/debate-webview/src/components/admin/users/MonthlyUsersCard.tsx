"use client";

import { useEffect, useRef, useState } from "react";
import { Badge } from "../../../ui/primitives/badge";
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
import {
  AmplitudeNotConfiguredError,
  fetchAmplitudeConnection,
  fetchMonthlyUsers,
  type AmplitudeConnectionStatus,
  type MonthlyUsersMetric,
  type MonthlyUsersPoint,
} from "../../../lib/admin/amplitude-users";

const METRICS: Array<{ value: MonthlyUsersMetric; label: string }> = [
  { value: "active", label: "Active" },
  { value: "new", label: "New" },
];
const MONTH_OPTIONS = [6, 12, 24, 36];

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})/;

/** "2026-04-16" as `short` ("Apr 26") for the axis and in full ("Apr 16, 2026") for tooltips; other labels pass through. */
function formatLabel(label: string, style: "short" | "full"): string {
  const match = ISO_DATE.exec(label);
  const month = match ? MONTH_NAMES[Number(match[2]) - 1] : undefined;
  if (!match || !month) return label;
  return style === "short"
    ? `${month} ${match[1].slice(2)}`
    : `${month} ${Number(match[3])}, ${match[1]}`;
}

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

function LineChart({ points, metricLabel }: { points: MonthlyUsersPoint[]; metricLabel: string }) {
  const top = niceMax(Math.max(...points.map((point) => point.users)));
  const innerWidth = WIDTH - PAD.left - PAD.right;
  const innerHeight = HEIGHT - PAD.top - PAD.bottom;
  const x = (index: number) =>
    PAD.left + (points.length === 1 ? innerWidth / 2 : (index / (points.length - 1)) * innerWidth);
  const y = (users: number) => PAD.top + innerHeight - (users / top) * innerHeight;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((fraction) => fraction * top);
  const labelEvery = Math.ceil(points.length / 8);

  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      role="img"
      aria-label={`${metricLabel} users per 30 days`}
      className="h-auto w-full"
    >
      {ticks.map((tick) => (
        <g key={tick}>
          <line x1={PAD.left} x2={WIDTH - PAD.right} y1={y(tick)} y2={y(tick)} className="stroke-border" strokeWidth={1} />
          <text x={PAD.left - 8} y={y(tick)} textAnchor="end" dominantBaseline="middle" className="fill-muted-foreground text-[11px]">
            {tick.toLocaleString()}
          </text>
        </g>
      ))}
      <polyline
        fill="none"
        className="stroke-primary"
        strokeWidth={2}
        strokeLinejoin="round"
        points={points.map((point, index) => `${x(index)},${y(point.users)}`).join(" ")}
      />
      {points.map((point, index) => (
        <g key={`${point.label}-${index}`}>
          <circle cx={x(index)} cy={y(point.users)} r={3.5} className="fill-primary">
            <title>{`${formatLabel(point.label, "full")}: ${point.users.toLocaleString()} users`}</title>
          </circle>
          {index % labelEvery === 0 && (
            <text x={x(index)} y={HEIGHT - 8} textAnchor="middle" className="fill-muted-foreground text-[11px]">
              {formatLabel(point.label, "short")}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
}

type State =
  | { status: "loading" }
  | { status: "not-configured" }
  | { status: "error"; message: string }
  | { status: "ready"; points: MonthlyUsersPoint[] };

type DebugState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; connection: AmplitudeConnectionStatus }
  | { status: "error"; message: string };

function PresenceBadge({ status }: { status: "set" | "missing" }) {
  return status === "set" ? (
    <Badge variant="secondary">Set</Badge>
  ) : (
    <Badge variant="destructive">Missing</Badge>
  );
}

function ApiBadge({ status }: { status: AmplitudeConnectionStatus["api"]["status"] }) {
  if (status === "ok") return <Badge variant="secondary">Working</Badge>;
  if (status === "skipped") return <Badge variant="outline">Skipped</Badge>;
  if (status === "unauthorized") return <Badge variant="destructive">Unauthorized</Badge>;
  if (status === "unreachable") return <Badge variant="destructive">Unreachable</Badge>;
  return <Badge variant="destructive">Error</Badge>;
}

function hostRegionLabel(region: AmplitudeConnectionStatus["host"]["region"]): string {
  if (region === "eu") return "EU";
  if (region === "us") return "US (default)";
  return "Custom";
}

/**
 * Live checklist of Amplitude bindings and a short Dashboard REST probe. Shown
 * instead of the old static setup copy when the chart cannot load.
 */
function AmplitudeConnectionDebug({
  state,
  onRetest,
}: {
  state: DebugState;
  onRetest: () => void;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-md border border-dashed p-4 text-sm" aria-live="polite">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-foreground font-medium">Amplitude connection</p>
        <Button size="sm" variant="outline" type="button" onClick={onRetest} disabled={state.status === "loading"}>
          {state.status === "loading" ? "Testing…" : "Retest"}
        </Button>
      </div>

      {state.status === "loading" && <p className="text-muted-foreground">Checking Worker secrets and Amplitude…</p>}
      {state.status === "error" && (
        <p className="text-destructive" role="alert">
          {state.message}
        </p>
      )}
      {state.status === "ready" && (
        <>
          <ul className="flex flex-col gap-2">
            <li className="flex flex-wrap items-center gap-2">
              <code>AMPLITUDE_API_KEY</code>
              <PresenceBadge status={state.connection.apiKey.status} />
            </li>
            <li className="flex flex-wrap items-center gap-2">
              <code>AMPLITUDE_SECRET_KEY</code>
              <PresenceBadge status={state.connection.secretKey.status} />
              {state.connection.secretKey.misnamedAsAmplitudeSecret && (
                <span className="text-destructive text-xs">
                  Found <code>AMPLITUDE_SECRET</code> instead — rename it to <code>AMPLITUDE_SECRET_KEY</code>.
                </span>
              )}
            </li>
            <li className="flex flex-wrap items-center gap-2">
              <code>AMPLITUDE_API_HOST</code>
              <Badge variant={state.connection.host.configured ? "secondary" : "outline"}>
                {state.connection.host.configured ? "Set" : "Using default"}
              </Badge>
              <span className="text-muted-foreground">
                {state.connection.host.value} · {hostRegionLabel(state.connection.host.region)}
              </span>
            </li>
            <li className="flex flex-wrap items-center gap-2">
              <span>Dashboard REST API</span>
              <ApiBadge status={state.connection.api.status} />
              <span className="text-muted-foreground">{state.connection.api.message}</span>
            </li>
          </ul>
          {state.connection.workerHint && (
            <p className="text-muted-foreground text-xs">{state.connection.workerHint}</p>
          )}
        </>
      )}
    </div>
  );
}

/**
 * Admin → Users: monthly active (or new) users from Amplitude, as a line
 * chart with an Active / New toggle and a 6 / 12 / 24 / 36 month window. The
 * numbers come from `/api/admin/amplitude/monthly-users`, which needs the
 * AMPLITUDE_API_KEY and AMPLITUDE_SECRET_KEY Worker secrets; without them (or
 * when Amplitude rejects the call) a live connection debug checklist replaces
 * the old static setup hint.
 */
export function MonthlyUsersCard() {
  const [metric, setMetric] = useState<MonthlyUsersMetric>("active");
  const [months, setMonths] = useState(12);
  const [state, setState] = useState<State>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [debug, setDebug] = useState<DebugState>({ status: "idle" });
  const [debugAttempt, setDebugAttempt] = useState(0);
  const latest = useRef(0);
  const latestDebug = useRef(0);

  useEffect(() => {
    const request = ++latest.current;
    const controller = new AbortController();
    setState({ status: "loading" });
    fetchMonthlyUsers(metric, months, controller.signal).then(
      (data) => {
        if (request === latest.current) setState({ status: "ready", points: data.points });
      },
      (error: unknown) => {
        if (request !== latest.current) return;
        if (error instanceof AmplitudeNotConfiguredError) setState({ status: "not-configured" });
        else setState({ status: "error", message: error instanceof Error ? error.message : "Failed to load Amplitude data" });
      },
    );
    return () => controller.abort();
  }, [metric, months, attempt]);

  const needsDebug = state.status === "not-configured" || state.status === "error";

  useEffect(() => {
    if (!needsDebug) {
      setDebug({ status: "idle" });
      return;
    }
    const request = ++latestDebug.current;
    const controller = new AbortController();
    setDebug({ status: "loading" });
    fetchAmplitudeConnection(controller.signal).then(
      (connection) => {
        if (request === latestDebug.current) setDebug({ status: "ready", connection });
      },
      (error: unknown) => {
        if (request !== latestDebug.current) return;
        setDebug({
          status: "error",
          message: error instanceof Error ? error.message : "Failed to check Amplitude connection",
        });
      },
    );
    return () => controller.abort();
  }, [needsDebug, debugAttempt, state.status]);

  const metricLabel = METRICS.find((entry) => entry.value === metric)!.label;

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-1.5">
            <CardTitle>Monthly users</CardTitle>
            <CardDescription>{metricLabel} users per 30 days, from Amplitude.</CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <div role="group" aria-label="Metric" className="flex gap-1">
              {METRICS.map((entry) => (
                <Button
                  key={entry.value}
                  size="sm"
                  type="button"
                  variant={metric === entry.value ? "default" : "outline"}
                  aria-pressed={metric === entry.value}
                  onClick={() => setMetric(entry.value)}
                >
                  {entry.label}
                </Button>
              ))}
            </div>
            <Select value={String(months)} onValueChange={(value) => setMonths(Number(value))}>
              <SelectTrigger className="w-32" aria-label="Months">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MONTH_OPTIONS.map((option) => (
                  <SelectItem key={option} value={String(option)}>
                    {option} months
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {state.status === "loading" && <p className="text-muted-foreground text-sm">Loading Amplitude data…</p>}
        {state.status === "not-configured" && (
          <AmplitudeConnectionDebug state={debug} onRetest={() => setDebugAttempt((count) => count + 1)} />
        )}
        {state.status === "error" && (
          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-3">
              <p className="text-destructive text-sm" role="alert">
                {state.message}
              </p>
              <Button size="sm" variant="outline" type="button" onClick={() => setAttempt((count) => count + 1)}>
                Retry
              </Button>
            </div>
            <AmplitudeConnectionDebug state={debug} onRetest={() => setDebugAttempt((count) => count + 1)} />
          </div>
        )}
        {state.status === "ready" && state.points.length === 0 && (
          <p className="text-muted-foreground text-sm">Amplitude has no user data for this period.</p>
        )}
        {state.status === "ready" && state.points.length > 0 && (
          <LineChart points={state.points} metricLabel={metricLabel} />
        )}
      </CardContent>
    </Card>
  );
}
