/**
 * @fileoverview Runtime schema checks that cost one read once the schema is
 * there, and never turn into a retry storm when D1 is overloaded.
 *
 * Several features (auth's organization/passkey tables, forums, drills, …)
 * create their tables at runtime because no app migrations ship with a deploy
 * (see ./ensure-columns.ts). Each used to send every `CREATE TABLE IF NOT
 * EXISTS` / `CREATE INDEX IF NOT EXISTS` it knew on the first request of every
 * isolate. Those are no-ops on a database that already has the tables, but
 * they are still writes: D1 sends them to the primary and counts them against
 * the 10 second compute window. Under load one of them waited 34 s and failed
 * with "D1 DB is overloaded", and because a failure was forgotten at once, the
 * next request in the isolate sent the whole list again.
 *
 * Two pieces fix that:
 *
 *  - {@link createMissingSchemaObjects} reads `sqlite_master` once and only
 *    runs the statements whose table or index is absent. On a migrated
 *    database (`apps/debate-web/migrations/`) that is a single read and no
 *    DDL at all.
 *  - {@link ensureSchemaOnce} memoizes a check per isolate. A failure is
 *    reported to the requests that waited on it, then the key is left alone
 *    for a jittered cooldown: calls in that window resolve at once without
 *    touching D1 (the schema almost always exists; a route that really lacks
 *    a table answers the "missing tables" 503 from `withRouteErrors`), and one
 *    request retries after it.
 *
 * @module lib/database/schema-guard
 */

import { sql } from "drizzle-orm";
import { withD1Retry } from "./d1-retry";

/** Shortest wait before a failed check is tried again in the same isolate. */
export const SCHEMA_RETRY_COOLDOWN_MS = 30_000;
/** Extra random wait on top, so isolates that failed together retry apart. */
export const SCHEMA_RETRY_JITTER_MS = 30_000;

/** Budget for one schema read or DDL statement, retries included. */
export const SCHEMA_QUERY_OPTIONS = { timeoutMs: 2500, deadlineMs: 4000 } as const;

type GuardState = { done: boolean; inFlight?: Promise<void>; retryAt: number };

const guards = new Map<string, GuardState>();

/**
 * Runs `init` once per isolate for `key`. Concurrent callers share one run.
 * After a failure, calls skip `init` (resolving at once) until a 30–60 s
 * cooldown has passed, so an overloaded D1 sees one retry per isolate per
 * cooldown instead of one per request.
 */
export function ensureSchemaOnce(key: string, init: () => Promise<void>, random: () => number = Math.random): Promise<void> {
  const state = guards.get(key) ?? { done: false, retryAt: 0 };
  guards.set(key, state);
  if (state.done) return Promise.resolve();
  if (state.inFlight) return state.inFlight;
  if (Date.now() < state.retryAt) return Promise.resolve();

  const run = (async () => {
    try {
      await init();
      state.done = true;
    } catch (error) {
      state.retryAt = Date.now() + SCHEMA_RETRY_COOLDOWN_MS + Math.floor(random() * SCHEMA_RETRY_JITTER_MS);
      throw error;
    } finally {
      state.inFlight = undefined;
    }
  })();
  state.inFlight = run;
  return run;
}

/** Whether `key`'s check has completed in this isolate. */
export function isSchemaReady(key: string): boolean {
  return guards.get(key)?.done === true;
}

/** Forgets `key` (or, with `prefix: true`, every key starting with it), so the next call checks again. */
export function forgetSchemaGuard(key: string, { prefix = false }: { prefix?: boolean } = {}): void {
  if (!prefix) {
    guards.delete(key);
    return;
  }
  for (const name of [...guards.keys()]) if (name.startsWith(key)) guards.delete(name);
}

/** Test-only: forget every check. */
export function resetSchemaGuards(): void {
  guards.clear();
}

const SCHEMA_OBJECT =
  /^\s*CREATE\s+(?:UNIQUE\s+)?(TABLE|INDEX)\s+(?:IF\s+NOT\s+EXISTS\s+)?["`[]?([A-Za-z0-9_]+)["`\]]?/i;

/** The table or index a `CREATE` statement makes, or `null` for anything else. */
export function schemaObjectOf(statement: string): { type: "table" | "index"; name: string } | null {
  const match = SCHEMA_OBJECT.exec(statement);
  if (!match) return null;
  return { type: match[1].toLowerCase() as "table" | "index", name: match[2] };
}

/**
 * The statements whose object is not in `existing`, in their original order.
 * A statement that creates no named table or index is always kept.
 */
export function planMissingSchemaObjects(statements: readonly string[], existing: Iterable<string>): string[] {
  const present = new Set(Array.from(existing, (name) => name.toLowerCase()));
  return statements.filter((statement) => {
    const object = schemaObjectOf(statement);
    return !object || !present.has(object.name.toLowerCase());
  });
}

type RawDB = {
  all(query: ReturnType<typeof sql>): Promise<unknown>;
  run(query: ReturnType<typeof sql.raw>): Promise<unknown>;
};

function rowsOf(result: unknown): Array<{ name?: unknown }> {
  if (Array.isArray(result)) return result as Array<{ name?: unknown }>;
  return ((result as { results?: unknown[]; rows?: unknown[] })?.results ??
    (result as { rows?: unknown[] })?.rows ??
    []) as Array<{ name?: unknown }>;
}

/**
 * Creates whichever of `statements`' tables and indexes are missing.
 *
 * One `sqlite_master` read decides; only the absent objects' statements run,
 * in order. Every read and statement has a short timeout and a jittered
 * retry on overload ({@link withD1Retry}); the DDL is `IF NOT EXISTS`, so a
 * retry is harmless. Returns the statements that ran.
 */
export async function createMissingSchemaObjects(db: unknown, statements: readonly string[]): Promise<string[]> {
  const raw = db as RawDB;
  const names = statements.map(schemaObjectOf).flatMap((object) => (object ? [object.name] : []));
  let existing: string[] = [];
  if (names.length > 0) {
    const list = sql.join(
      names.map((name) => sql`${name}`),
      sql`, `,
    );
    const result = await withD1Retry(
      () => raw.all(sql`SELECT name FROM sqlite_master WHERE type IN ('table', 'index') AND name IN (${list})`),
      { label: "schema check", ...SCHEMA_QUERY_OPTIONS },
    );
    existing = rowsOf(result).map((row) => String(row.name));
  }
  const pending = planMissingSchemaObjects(statements, existing);
  for (const statement of pending) {
    await withD1Retry(() => raw.run(sql.raw(statement)), { label: "schema DDL", ...SCHEMA_QUERY_OPTIONS });
  }
  return pending;
}
