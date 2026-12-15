/**
 * @fileoverview Server side of Admin → Users' users chart: reads the Amplitude
 * Dashboard REST API's `/api/2/users` endpoint with the project's API key and
 * secret and maps it to chart points.
 *
 * `i=1` asks Amplitude for daily windows (DAU / new users per day). The
 * lookback still uses ~30-day months (`months * 30`) so a "12 months" window
 * spans about a year of daily points. Buckets follow the project's timezone,
 * so counts can differ slightly from a calendar chart inside Amplitude.
 * Trailing today and/or yesterday points at exactly 0 are dropped before
 * caching — Amplitude often includes incomplete recent days as zero, which
 * would otherwise cliff the chart. Older zeros stay.
 * Results are cached per request URL for an hour in this isolate's memory —
 * best effort on Workers, where each isolate keeps its own copy. The key and
 * secret are only ever put in the outgoing `Authorization` header; they are
 * never logged or returned.
 */

import { getEnv } from "../env";

export type AmplitudeMetric = "active" | "new";

export interface MonthlyUsersPoint {
  label: string;
  users: number;
}

export interface MonthlyUsersResponse {
  metric: AmplitudeMetric;
  points: MonthlyUsersPoint[];
}

export const DEFAULT_MONTHS = 12;
export const MAX_MONTHS = 36;
export const DEFAULT_AMPLITUDE_HOST = "https://amplitude.com";
export const CACHE_TTL_MS = 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 64;
/** Days per Amplitude `/api/2/users` interval — `1` = daily granularity. */
const INTERVAL_DAYS = 1;
/** Approximate calendar-month length used to turn the months selector into a lookback. */
const LOOKBACK_DAYS_PER_MONTH = 30;
const DAY_MS = 86_400_000;

export type MonthlyUsersResult =
  | { ok: true; status: 200; body: MonthlyUsersResponse }
  | { ok: false; status: number; error: string; message: string };

/** Presence of one env binding. Never carries the value. */
export type AmplitudeKeyPresence = "set" | "missing";

export type AmplitudeHostRegion = "us" | "eu" | "custom";

export type AmplitudeApiProbeStatus =
  | "ok"
  | "unauthorized"
  | "error"
  | "unreachable"
  | "skipped";

/**
 * Admin debug payload for the Daily users card: which Amplitude pieces the
 * Worker has, and whether a short Dashboard REST call succeeds. Never includes
 * key or secret values.
 */
export interface AmplitudeConnectionStatus {
  apiKey: { status: AmplitudeKeyPresence };
  secretKey: {
    status: AmplitudeKeyPresence;
    /**
     * True when the secret came from `AMPLITUDE_SECRET` because
     * `AMPLITUDE_SECRET_KEY` was unset. Both names are accepted.
     */
    usingAmplitudeSecretAlias: boolean;
  };
  host: {
    /** Whether `AMPLITUDE_API_HOST` itself is set (else the US default is used). */
    configured: boolean;
    /** Effective host the Worker would call (trailing slashes stripped). */
    value: string;
    region: AmplitudeHostRegion;
  };
  api: {
    status: AmplitudeApiProbeStatus;
    httpStatus?: number;
    message: string;
  };
  /**
   * Reminder that production has two Workers (`debate-ai-com` for debate-ai.com
   * / ss.ebate.app, `d-ebate-app` for d.ebate.app / ebate.app) and secrets must
   * be set on the one serving this hostname.
   */
  workerHint: string;
}

export const AMPLITUDE_WORKER_HINT =
  "Production serves two Workers: debate-ai.com and ss.ebate.app use debate-ai-com; d.ebate.app and ebate.app use d-ebate-app. Set AMPLITUDE_API_KEY and AMPLITUDE_SECRET_KEY (or AMPLITUDE_SECRET) on the Worker that handles this hostname.";

const EU_AMPLITUDE_HOST = "https://analytics.eu.amplitude.com";

const cache = new Map<string, { expires: number; body: MonthlyUsersResponse }>();

/** Empties the in-memory cache; tests use it between cases. */
export function clearMonthlyUsersCache() {
  cache.clear();
}

function readKey(name: string): string | undefined {
  const raw = getEnv(name);
  const trimmed = raw?.trim();
  return trimmed || undefined;
}

/**
 * Dashboard REST secret: prefers `AMPLITUDE_SECRET_KEY`, then the shorter
 * `AMPLITUDE_SECRET` alias used on some production Workers.
 */
export function readAmplitudeSecretKey(): { value: string | undefined; usingAlias: boolean } {
  const preferred = readKey("AMPLITUDE_SECRET_KEY");
  if (preferred) return { value: preferred, usingAlias: false };
  const alias = readKey("AMPLITUDE_SECRET");
  if (alias) return { value: alias, usingAlias: true };
  return { value: undefined, usingAlias: false };
}

export function classifyAmplitudeHost(host: string): AmplitudeHostRegion {
  if (host === DEFAULT_AMPLITUDE_HOST) return "us";
  if (host === EU_AMPLITUDE_HOST) return "eu";
  return "custom";
}

export function parseMetric(raw: string | null | undefined): AmplitudeMetric {
  return raw === "new" ? "new" : "active";
}

/** A whole number of months, clamped to 1..{@link MAX_MONTHS}; anything unreadable is {@link DEFAULT_MONTHS}. */
export function parseMonths(raw: string | null | undefined): number {
  const months = Number.parseInt(raw ?? "", 10);
  if (!Number.isFinite(months)) return DEFAULT_MONTHS;
  return Math.min(MAX_MONTHS, Math.max(1, months));
}

/** `YYYYMMDD` in UTC, the date format Amplitude's `start` and `end` take. */
export function formatAmplitudeDate(date: Date): string {
  return date.toISOString().slice(0, 10).replaceAll("-", "");
}

function trimHost(raw: string | undefined): string {
  return (raw?.trim() || DEFAULT_AMPLITUDE_HOST).replace(/\/+$/, "");
}

function parsePoints(payload: unknown): MonthlyUsersPoint[] | null {
  const data = (payload as { data?: { xValues?: unknown; series?: unknown } } | null)?.data;
  if (!data || !Array.isArray(data.xValues) || !Array.isArray(data.series)) return null;
  const first = data.series[0];
  if (data.series.length > 0 && !Array.isArray(first)) return null;
  const values: unknown[] = Array.isArray(first) ? first : [];
  return data.xValues.map((label, index) => ({
    label: String(label),
    users: Number(values[index]) || 0,
  }));
}

/**
 * Near-zero threshold for incomplete trailing days on the Daily users chart.
 * Counts are whole users from Amplitude; only exact 0 is treated as near-zero.
 */
export const TRAILING_NEAR_ZERO_USERS = 0;

/**
 * Amplitude's `/api/2/users` end date includes recent incomplete days, which
 * often arrive as trailing zeros and draw a false cliff on the Daily users
 * chart. Drop the last point when it is today's UTC date and still near zero,
 * then drop yesterday the same way if it becomes the new trailing point.
 * Keep a non-zero today/yesterday, and keep older historical zeros.
 */
export function dropIncompleteTodayZero(
  points: MonthlyUsersPoint[],
  now = new Date(),
): MonthlyUsersPoint[] {
  if (points.length === 0) return points;
  const today = now.toISOString().slice(0, 10);
  const yesterday = new Date(now.getTime() - DAY_MS).toISOString().slice(0, 10);
  let result = points;
  const last = () => result[result.length - 1]!;
  if (result.length > 0 && last().label === today && last().users === TRAILING_NEAR_ZERO_USERS) {
    result = result.slice(0, -1);
  }
  if (result.length > 0 && last().label === yesterday && last().users === TRAILING_NEAR_ZERO_USERS) {
    result = result.slice(0, -1);
  }
  return result;
}

export async function getMonthlyUsers(
  metric: AmplitudeMetric,
  months: number,
  now = new Date(),
): Promise<MonthlyUsersResult> {
  const apiKey = readKey("AMPLITUDE_API_KEY");
  const { value: secretKey } = readAmplitudeSecretKey();
  if (!apiKey || !secretKey) {
    return {
      ok: false,
      status: 503,
      error: "amplitude_not_configured",
      message: "Set AMPLITUDE_API_KEY and AMPLITUDE_SECRET_KEY (or AMPLITUDE_SECRET) to load Amplitude data.",
    };
  }

  const params = new URLSearchParams({
    start: formatAmplitudeDate(new Date(now.getTime() - months * LOOKBACK_DAYS_PER_MONTH * DAY_MS)),
    end: formatAmplitudeDate(now),
    i: String(INTERVAL_DAYS),
    m: metric,
  });
  const url = `${trimHost(getEnv("AMPLITUDE_API_HOST"))}/api/2/users?${params}`;

  const hit = cache.get(url);
  if (hit && hit.expires > now.getTime()) return { ok: true, status: 200, body: hit.body };

  let response: Response;
  try {
    response = await fetch(url, {
      headers: { Authorization: `Basic ${btoa(`${apiKey}:${secretKey}`)}` },
    });
  } catch {
    return { ok: false, status: 502, error: "amplitude_unreachable", message: "Could not reach Amplitude." };
  }

  if (!response.ok) {
    return {
      ok: false,
      status: response.status >= 400 ? response.status : 502,
      error: "amplitude_error",
      message: `Amplitude responded with ${response.status}.`,
    };
  }

  const parsed = parsePoints(await response.json().catch(() => null));
  if (!parsed) {
    return { ok: false, status: 502, error: "amplitude_bad_response", message: "Amplitude returned an unexpected response." };
  }

  const points = dropIncompleteTodayZero(parsed, now);
  const body: MonthlyUsersResponse = { metric, points };
  if (cache.size >= MAX_CACHE_ENTRIES) cache.delete(cache.keys().next().value as string);
  cache.set(url, { expires: now.getTime() + CACHE_TTL_MS, body });
  return { ok: true, status: 200, body };
}

/**
 * Checks which Amplitude env bindings this Worker has and probes `/api/2/users`
 * with a one-window request when both keys are present. Safe for the admin UI:
 * never returns key or secret values, only presence and probe outcome.
 */
export async function getAmplitudeConnectionStatus(now = new Date()): Promise<AmplitudeConnectionStatus> {
  const apiKey = readKey("AMPLITUDE_API_KEY");
  const { value: secretKey, usingAlias } = readAmplitudeSecretKey();
  const hostValue = trimHost(getEnv("AMPLITUDE_API_HOST"));
  const hostConfigured = Boolean(readKey("AMPLITUDE_API_HOST"));

  const base: AmplitudeConnectionStatus = {
    apiKey: { status: apiKey ? "set" : "missing" },
    secretKey: {
      status: secretKey ? "set" : "missing",
      usingAmplitudeSecretAlias: usingAlias,
    },
    host: {
      configured: hostConfigured,
      value: hostValue,
      region: classifyAmplitudeHost(hostValue),
    },
    api: {
      status: "skipped",
      message: "Skipped until both AMPLITUDE_API_KEY and AMPLITUDE_SECRET_KEY (or AMPLITUDE_SECRET) are set.",
    },
    workerHint: AMPLITUDE_WORKER_HINT,
  };

  if (!apiKey || !secretKey) return base;

  const params = new URLSearchParams({
    start: formatAmplitudeDate(new Date(now.getTime() - LOOKBACK_DAYS_PER_MONTH * DAY_MS)),
    end: formatAmplitudeDate(now),
    i: String(INTERVAL_DAYS),
    m: "active",
  });
  const url = `${hostValue}/api/2/users?${params}`;

  let response: Response;
  try {
    response = await fetch(url, {
      headers: { Authorization: `Basic ${btoa(`${apiKey}:${secretKey}`)}` },
    });
  } catch {
    return {
      ...base,
      api: { status: "unreachable", message: "Could not reach Amplitude from this Worker." },
    };
  }

  // Drain the body so the connection can close; never return it.
  await response.arrayBuffer().catch(() => null);

  if (response.ok) {
    return {
      ...base,
      api: { status: "ok", httpStatus: response.status, message: "Dashboard REST API accepted the credentials." },
    };
  }

  if (response.status === 401 || response.status === 403) {
    return {
      ...base,
      api: {
        status: "unauthorized",
        httpStatus: response.status,
        message: "Amplitude rejected the credentials (check the API key, secret key, and host region).",
      },
    };
  }

  return {
    ...base,
    api: {
      status: "error",
      httpStatus: response.status,
      message: `Amplitude responded with ${response.status}.`,
    },
  };
}
