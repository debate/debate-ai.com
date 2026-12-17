export type MonthlyUsersMetric = "active" | "new"

export interface MonthlyUsersPoint {
  label: string
  users: number
}

export interface MonthlyUsersData {
  metric: MonthlyUsersMetric
  points: MonthlyUsersPoint[]
}

/** The admin API answered 503 `amplitude_not_configured`: the Worker has no Amplitude keys yet. */
export class AmplitudeNotConfiguredError extends Error {
  constructor() {
    super("Amplitude is not configured")
    this.name = "AmplitudeNotConfiguredError"
  }
}

export type AmplitudeKeyPresence = "set" | "missing"
export type AmplitudeHostRegion = "us" | "eu" | "custom"
export type AmplitudeApiProbeStatus = "ok" | "unauthorized" | "error" | "unreachable" | "skipped"

/** Shape of `GET /api/admin/amplitude/connection` — never includes secret values. */
export interface AmplitudeConnectionStatus {
  apiKey: { status: AmplitudeKeyPresence }
  secretKey: {
    status: AmplitudeKeyPresence
    /** True when the Worker uses `AMPLITUDE_SECRET` instead of `AMPLITUDE_SECRET_KEY`. */
    usingAmplitudeSecretAlias: boolean
  }
  host: {
    configured: boolean
    value: string
    region: AmplitudeHostRegion
  }
  api: {
    status: AmplitudeApiProbeStatus
    httpStatus?: number
    message: string
  }
  workerHint: string
}

/**
 * Daily active (or new) users from `/api/admin/amplitude/monthly-users`,
 * which reads Amplitude's Dashboard REST API server-side (`i=1`). Throws
 * {@link AmplitudeNotConfiguredError} while the keys are unset and an `Error`
 * carrying the server's message for any other failure.
 */
export async function fetchMonthlyUsers(
  metric: MonthlyUsersMetric,
  months: number,
  signal?: AbortSignal,
): Promise<MonthlyUsersData> {
  const query = new URLSearchParams({ metric, months: String(months) })
  const res = await fetch(`/api/admin/amplitude/monthly-users?${query}`, { credentials: "include", signal })
  const body = (await res.json().catch(() => null)) as {
    error?: string
    message?: string
    metric?: MonthlyUsersMetric
    points?: MonthlyUsersPoint[]
  } | null

  if (!res.ok) {
    if (body?.error === "amplitude_not_configured") throw new AmplitudeNotConfiguredError()
    throw new Error(body?.message || body?.error || `Request failed (${res.status})`)
  }
  if (!body || !Array.isArray(body.points)) throw new Error("Unexpected response from the server")
  return { metric: body.metric === "new" ? "new" : "active", points: body.points }
}

/**
 * Connection debug for the Daily users card: which Amplitude bindings this
 * Worker has and whether a short Dashboard REST probe succeeds.
 */
export async function fetchAmplitudeConnection(signal?: AbortSignal): Promise<AmplitudeConnectionStatus> {
  const res = await fetch("/api/admin/amplitude/connection", { credentials: "include", signal })
  const body = (await res.json().catch(() => null)) as (AmplitudeConnectionStatus & { error?: string; message?: string }) | null
  if (!res.ok) throw new Error(body?.message || body?.error || `Request failed (${res.status})`)
  if (!body || !body.apiKey || !body.secretKey || !body.host || !body.api) {
    throw new Error("Unexpected response from the server")
  }
  return {
    apiKey: { status: body.apiKey.status === "set" ? "set" : "missing" },
    secretKey: {
      status: body.secretKey.status === "set" ? "set" : "missing",
      usingAmplitudeSecretAlias: Boolean(body.secretKey.usingAmplitudeSecretAlias),
    },
    host: {
      configured: Boolean(body.host.configured),
      value: String(body.host.value || ""),
      region: body.host.region === "eu" || body.host.region === "custom" ? body.host.region : "us",
    },
    api: {
      status: body.api.status,
      httpStatus: typeof body.api.httpStatus === "number" ? body.api.httpStatus : undefined,
      message: String(body.api.message || ""),
    },
    workerHint: String(body.workerHint || ""),
  }
}
