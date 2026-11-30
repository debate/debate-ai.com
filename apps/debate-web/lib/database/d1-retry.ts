/**
 * @fileoverview A time budget and a short, jittered retry for D1 reads on hot
 * request paths.
 *
 * D1 refuses work for a moment once a database has used its share of compute
 * in a 10 second window ("D1 DB is overloaded. Too many resources consumed
 * within a 10 second window"), and a statement queued behind that load can
 * sit for 30+ seconds before it fails. Production saw exactly that:
 * `GET /api/doc/documents/file-index` answered 503 after 34 s because the
 * session lookup's schema bootstrap waited that long on one `CREATE TABLE`.
 *
 * {@link withD1Retry} bounds both halves of that:
 *
 *  - every attempt races a timeout, so a stuck statement becomes a
 *    {@link D1TimeoutError} (answered `503 busy` by `withRouteErrors`) within
 *    a few seconds instead of holding the request for the length of D1's own
 *    deadline;
 *  - an overload or transient fault is retried a small number of times after a
 *    full-jitter backoff, so the isolates that all failed in the same window
 *    do not come back in lockstep, and the whole thing stops once a deadline
 *    is spent.
 *
 * A timeout is never retried: the statement is still running on D1, and
 * sending it again only adds to the load that made it slow.
 *
 * Only wrap reads, or writes that are safe to apply twice (an idempotent
 * `CREATE … IF NOT EXISTS`, an upsert): an overloaded D1 rejects a statement
 * before running it, but a dropped connection does not say whether it landed.
 *
 * @module lib/database/d1-retry
 */

import { isD1Overloaded, isD1Transient } from "./errors";

/** A D1 operation took longer than its budget. Matched by name in `withRouteErrors`. */
export class D1TimeoutError extends Error {
  constructor(label: string, timeoutMs: number) {
    super(`D1 operation "${label}" took longer than ${timeoutMs} ms`);
    this.name = "D1TimeoutError";
  }
}

/** Whether `error` is a {@link D1TimeoutError} (by name, so it survives bundling). */
export function isD1Timeout(error: unknown): boolean {
  return error instanceof Error && error.name === "D1TimeoutError";
}

/** Options for {@link withD1Retry}. */
export interface D1RetryOptions {
  /** Name used in the timeout error and logs. */
  label?: string;
  /** Total tries, the first included. Defaults to 3. */
  attempts?: number;
  /** Upper bound of the first retry's jittered pause. Defaults to 200 ms. */
  baseDelayMs?: number;
  /** Cap on any single pause. Defaults to 1500 ms. */
  maxDelayMs?: number;
  /** Budget for one attempt. Defaults to 5000 ms; 0 disables it. */
  timeoutMs?: number;
  /** Budget for all attempts and pauses together. No retry starts past it. Defaults to 8000 ms. */
  deadlineMs?: number;
  /** Source of jitter in [0, 1). Defaults to `Math.random`. */
  random?: () => number;
}

/** Whether a D1 failure is worth another try after a pause. */
export function isRetryableD1Error(error: unknown): boolean {
  return !isD1Timeout(error) && (isD1Overloaded(error) || isD1Transient(error));
}

/** Full-jitter backoff: a uniform pause in [0, min(cap, base·2^(retry-1))). */
export function backoffDelayMs(retry: number, baseDelayMs: number, maxDelayMs: number, random: () => number): number {
  const ceiling = Math.min(maxDelayMs, baseDelayMs * 2 ** Math.max(0, retry - 1));
  return Math.floor(random() * ceiling);
}

/** Resolves or rejects with `promise`, or rejects with a {@link D1TimeoutError} after `timeoutMs`. */
export function withD1Timeout<T>(promise: Promise<T>, timeoutMs: number, label = "query"): Promise<T> {
  if (!(timeoutMs > 0)) return promise;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new D1TimeoutError(label, timeoutMs)), timeoutMs);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Runs a D1 operation with a per-attempt timeout, retrying overload and
 * transient faults with jittered exponential backoff until `attempts` or
 * `deadlineMs` runs out. Any other error is thrown at once.
 */
export async function withD1Retry<T>(operation: () => Promise<T>, options: D1RetryOptions = {}): Promise<T> {
  const {
    label = "query",
    attempts = 3,
    baseDelayMs = 200,
    maxDelayMs = 1500,
    timeoutMs = 5000,
    deadlineMs = 8000,
    random = Math.random,
  } = options;
  const started = Date.now();
  for (let attempt = 1; ; attempt++) {
    const remaining = deadlineMs - (Date.now() - started);
    const budget = timeoutMs > 0 ? Math.min(timeoutMs, Math.max(1, remaining)) : 0;
    try {
      return await withD1Timeout(operation(), budget, label);
    } catch (error) {
      if (attempt >= attempts || !isRetryableD1Error(error)) throw error;
      const delay = backoffDelayMs(attempt, baseDelayMs, maxDelayMs, random);
      // No point pausing for a try that would start with no time left.
      if (Date.now() - started + delay >= deadlineMs) throw error;
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
}
