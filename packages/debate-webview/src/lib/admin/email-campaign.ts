/**
 * @fileoverview Client side of the admin Emails section's bulk send: the
 * shapes `/api/admin/emails/campaign` returns, and the loop that sends a list
 * one batch at a time so the panel can show progress and stop on an error.
 */

export type EmailProvider = "resend" | "cloudflare";

export const EMAIL_PROVIDER_LABELS: Record<EmailProvider, string> = {
  resend: "Resend",
  cloudflare: "Cloudflare Worker",
};

/** One address's outcome. `skipped` means it had unsubscribed. */
export interface SendResult {
  email: string;
  status: "sent" | "failed" | "skipped";
  id?: string;
  error?: string;
}

export interface SendTotals {
  sent: number;
  failed: number;
  skipped: number;
}

/** One `/api/admin/emails/campaign` POST response. */
export interface BatchResponse {
  results: SendResult[];
  totals: SendTotals;
  /** Addresses in the whole list. */
  total: number;
  /** Where the next batch starts, or `null` after the last. */
  nextOffset: number | null;
}

export function tally(results: readonly SendResult[]): SendTotals {
  const totals: SendTotals = { sent: 0, failed: 0, skipped: 0 };
  for (const result of results) totals[result.status] += 1;
  return totals;
}

export interface BatchRun {
  results: SendResult[];
  /** Every batch went out. */
  completed: boolean;
  /** Why the run stopped early (a request failed or `shouldStop` returned true). */
  error: string | null;
  /** Where a resumed run would start. */
  nextOffset: number | null;
}

/**
 * Calls `sendBatch(offset)` from `startOffset` until a response has no
 * `nextOffset`, collecting every result. A batch that throws ends the run with
 * its message, keeping the results so far; `onBatch` sees each batch as it
 * lands.
 */
export async function sendInBatches(
  sendBatch: (offset: number) => Promise<BatchResponse>,
  options: {
    startOffset?: number;
    onBatch?: (batch: BatchResponse, all: SendResult[]) => void;
    shouldStop?: () => boolean;
  } = {},
): Promise<BatchRun> {
  const results: SendResult[] = [];
  let offset: number | null = options.startOffset ?? 0;
  while (offset !== null) {
    if (options.shouldStop?.()) return { results, completed: false, error: "Stopped.", nextOffset: offset };
    let batch: BatchResponse;
    try {
      batch = await sendBatch(offset);
    } catch (error) {
      return { results, completed: false, error: (error as Error).message || "The send failed.", nextOffset: offset };
    }
    results.push(...batch.results);
    options.onBatch?.(batch, results);
    offset = batch.nextOffset;
  }
  return { results, completed: true, error: null, nextOffset: null };
}

/** Fetches an admin email endpoint and returns its JSON, throwing the route's `error` message otherwise. */
export async function adminEmailApi<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: init?.body ? { "Content-Type": "application/json", ...init.headers } : init?.headers,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error((data as { error?: string }).error || `Request failed (${response.status}).`);
  return data as T;
}

export type CloudflareEmailBindingPresence = "bound" | "missing" | "invalid";
export type CloudflareEmailStepStatus = "ok" | "missing" | "manual" | "failed" | "unknown";

export type CloudflareEmailCheckId =
  | "worker-context"
  | "binding-present"
  | "binding-send"
  | "from-address"
  | "onboard-domain"
  | "test-send";

export interface CloudflareEmailSetupStep {
  id: CloudflareEmailCheckId;
  label: string;
  detail: string;
  status: CloudflareEmailStepStatus;
  fix?: string;
  docsUrl?: string;
}

export type CloudflareEmailFailureKind =
  | "binding-missing"
  | "binding-invalid"
  | "domain-not-onboarded"
  | "domain-not-ready"
  | "sender-not-allowed"
  | "recipient-not-allowed"
  | "plan-restricted"
  | "rate-limited"
  | "validation"
  | "other";

/** Shape of `GET /api/admin/emails/cloudflare` — never includes secrets. */
export interface CloudflareEmailStatus {
  binding: {
    name: string;
    status: CloudflareEmailBindingPresence;
    hasSend: boolean;
    contextPresent: boolean;
  };
  from: { address: string; display: string; domain: string };
  ready: boolean;
  steps: CloudflareEmailSetupStep[];
  workerHint: string;
  dashboard: {
    emailSending: string;
    destinationAddresses: string;
    docsSendBindings: string;
    docsWorkersApi: string;
  };
}

export interface CloudflareEmailProbeSuccess {
  ok: true;
  to: string;
  messageId?: string;
  steps: CloudflareEmailSetupStep[];
}

export interface CloudflareEmailProbeFailure {
  ok: false;
  error: string;
  kind: CloudflareEmailFailureKind;
  fix: string;
  code?: string;
  docsUrl?: string;
  steps: CloudflareEmailSetupStep[];
}

/** Live checklist for the Cloudflare Worker email provider. */
export async function fetchCloudflareEmailStatus(signal?: AbortSignal): Promise<CloudflareEmailStatus> {
  const body = await adminEmailApi<CloudflareEmailStatus>("/api/admin/emails/cloudflare", { signal });
  if (!body?.binding || !body.from || !Array.isArray(body.steps)) {
    throw new Error("Unexpected response from the server");
  }
  return body;
}

/**
 * Sends a one-off diagnostic message through the Worker's EMAIL binding.
 * On failure throws an Error whose `message` is the route `error`, with
 * optional `fix` / `kind` / `steps` copied onto the error for the panel.
 */
export async function sendCloudflareEmailProbe(to?: string): Promise<CloudflareEmailProbeSuccess> {
  const response = await fetch("/api/admin/emails/cloudflare", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(to ? { to } : {}),
  });
  // JSON body is untyped; do not intersect Success & Failure (`ok` becomes `never`).
  const data = (await response.json().catch(() => ({}))) as {
    ok?: boolean;
    to?: string;
    messageId?: string;
    error?: string;
    kind?: CloudflareEmailFailureKind;
    fix?: string;
    code?: string;
    docsUrl?: string;
    steps?: CloudflareEmailSetupStep[];
  };
  if (!response.ok || data.ok === false) {
    const error = new Error(data.error || `Request failed (${response.status}).`) as Error & {
      kind?: CloudflareEmailFailureKind;
      fix?: string;
      code?: string;
      docsUrl?: string;
      steps?: CloudflareEmailSetupStep[];
    };
    error.kind = data.kind;
    error.fix = data.fix;
    error.code = data.code;
    error.docsUrl = data.docsUrl;
    error.steps = data.steps;
    throw error;
  }
  if (!data.ok || typeof data.to !== "string") {
    throw new Error("Unexpected response from the server");
  }
  return {
    ok: true,
    to: data.to,
    messageId: data.messageId,
    steps: data.steps ?? [],
  };
}
