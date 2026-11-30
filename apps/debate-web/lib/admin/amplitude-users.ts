/**
 * @fileoverview Server side of Admin → Users' "Monthly users" chart: reads the
 * Amplitude Dashboard REST API's `/api/2/users` endpoint with the project's
 * API key and secret and maps it to chart points.
 *
 * `i=30` asks Amplitude for 30-day windows, not calendar months, and it
 * buckets by the project's timezone, so counts can differ slightly from a
 * calendar-month chart inside Amplitude. Results are cached per request URL
 * for an hour in this isolate's memory — best effort on Workers, where each
 * isolate keeps its own copy. The key and secret are only ever put in the
 * outgoing `Authorization` header; they are never logged or returned.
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
const WINDOW_DAYS = 30;
const DAY_MS = 86_400_000;

export type MonthlyUsersResult =
  | { ok: true; status: 200; body: MonthlyUsersResponse }
  | { ok: false; status: number; error: string; message: string };

const cache = new Map<string, { expires: number; body: MonthlyUsersResponse }>();

/** Empties the in-memory cache; tests use it between cases. */
export function clearMonthlyUsersCache() {
  cache.clear();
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

export async function getMonthlyUsers(
  metric: AmplitudeMetric,
  months: number,
  now = new Date(),
): Promise<MonthlyUsersResult> {
  const apiKey = getEnv("AMPLITUDE_API_KEY");
  const secretKey = getEnv("AMPLITUDE_SECRET_KEY");
  if (!apiKey || !secretKey) {
    return {
      ok: false,
      status: 503,
      error: "amplitude_not_configured",
      message: "Set AMPLITUDE_API_KEY and AMPLITUDE_SECRET_KEY to load Amplitude data.",
    };
  }

  const params = new URLSearchParams({
    start: formatAmplitudeDate(new Date(now.getTime() - months * WINDOW_DAYS * DAY_MS)),
    end: formatAmplitudeDate(now),
    i: String(WINDOW_DAYS),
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

  const points = parsePoints(await response.json().catch(() => null));
  if (!points) {
    return { ok: false, status: 502, error: "amplitude_bad_response", message: "Amplitude returned an unexpected response." };
  }

  const body: MonthlyUsersResponse = { metric, points };
  if (cache.size >= MAX_CACHE_ENTRIES) cache.delete(cache.keys().next().value as string);
  cache.set(url, { expires: now.getTime() + CACHE_TTL_MS, body });
  return { ok: true, status: 200, body };
}
