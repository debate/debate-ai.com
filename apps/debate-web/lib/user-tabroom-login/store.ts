/**
 * @fileoverview D1 storage for a signed-in user's Tabroom email and password
 * (Settings → Debate Account → Tabroom login). One row per user. The password
 * and session token are AES-GCM encrypted with the same crypto as Admin →
 * Service logins (`../service-logins/crypto.ts`); the email stays readable so
 * the settings UI and ballot form can show which Tabroom account is saved.
 *
 * The table is created here once per isolate (same pattern as `service_logins`).
 *
 * @module lib/user-tabroom-login/store
 */

import { sql } from "drizzle-orm";
import type { getDBFromContext } from "@/lib/database/context";
import { decryptSecret, encryptSecret } from "../service-logins/crypto";

export type Database = Awaited<ReturnType<typeof getDBFromContext>>;

const DDL = `CREATE TABLE IF NOT EXISTS "user_tabroom_logins" (
  "user_id" text PRIMARY KEY NOT NULL,
  "email" text,
  "password_enc" text,
  "token_enc" text,
  "token_expires_at" integer,
  "last_login_at" integer,
  "last_failure_at" integer,
  "failure_count" integer DEFAULT 0 NOT NULL,
  "last_error" text,
  "updated_at" integer NOT NULL
)`;

let ensured: Promise<void> | null = null;

/** Creates the table once per isolate; a failure is forgotten and retried. */
export function ensureUserTabroomLoginsTable(db: Database): Promise<void> {
  const pending = (ensured ??= db.run(sql.raw(DDL)).then(() => undefined));
  pending.catch(() => {
    if (ensured === pending) ensured = null;
  });
  return pending;
}

/** Forgets that the table was created (tests, which swap databases). */
export function resetUserTabroomLoginsTable(): void {
  ensured = null;
}

/** A stored row as read, secrets still sealed. */
export interface UserTabroomLoginRow {
  userId: string;
  email: string | null;
  passwordEnc: string | null;
  tokenEnc: string | null;
  tokenExpiresAt: number | null;
  lastLoginAt: number | null;
  lastFailureAt: number | null;
  failureCount: number;
  lastError: string | null;
  updatedAt: number;
}

const num = (value: unknown) => (value == null ? null : Number(value));

export async function readUserTabroomLoginRow(db: Database, userId: string): Promise<UserTabroomLoginRow | null> {
  await ensureUserTabroomLoginsTable(db);
  const [row] = (await db.all(
    sql`SELECT user_id AS userId, email, password_enc AS passwordEnc, token_enc AS tokenEnc,
               token_expires_at AS tokenExpiresAt, last_login_at AS lastLoginAt,
               last_failure_at AS lastFailureAt, failure_count AS failureCount,
               last_error AS lastError, updated_at AS updatedAt
        FROM user_tabroom_logins WHERE user_id = ${userId} LIMIT 1`,
  )) as Record<string, unknown>[];
  if (!row) return null;
  return {
    userId: String(row.userId),
    email: (row.email as string | null) ?? null,
    passwordEnc: (row.passwordEnc as string | null) ?? null,
    tokenEnc: (row.tokenEnc as string | null) ?? null,
    tokenExpiresAt: num(row.tokenExpiresAt),
    lastLoginAt: num(row.lastLoginAt),
    lastFailureAt: num(row.lastFailureAt),
    failureCount: Number(row.failureCount ?? 0),
    lastError: (row.lastError as string | null) ?? null,
    updatedAt: Number(row.updatedAt ?? 0),
  };
}

/** Saves a new email and password, dropping the old session and failure count. */
export async function saveUserTabroomCredentials(
  db: Database,
  userId: string,
  credentials: { email: string; password: string },
  secret: string,
  now = Date.now(),
): Promise<void> {
  await ensureUserTabroomLoginsTable(db);
  const passwordEnc = await encryptSecret(credentials.password, secret);
  await db.run(
    sql`INSERT INTO user_tabroom_logins (user_id, email, password_enc, token_enc, token_expires_at, last_login_at,
                                         last_failure_at, failure_count, last_error, updated_at)
        VALUES (${userId}, ${credentials.email}, ${passwordEnc}, NULL, NULL, NULL, NULL, 0, NULL, ${now})
        ON CONFLICT (user_id) DO UPDATE SET
          email = excluded.email, password_enc = excluded.password_enc, token_enc = NULL,
          token_expires_at = NULL, last_login_at = NULL, last_failure_at = NULL, failure_count = 0,
          last_error = NULL, updated_at = excluded.updated_at`,
  );
}

export async function deleteUserTabroomLogin(db: Database, userId: string): Promise<void> {
  await ensureUserTabroomLoginsTable(db);
  await db.run(sql`DELETE FROM user_tabroom_logins WHERE user_id = ${userId}`);
}

/** Saves a fresh session token after a successful Tabroom login. */
export async function saveUserTabroomToken(
  db: Database,
  userId: string,
  token: string,
  expiresAt: number | null,
  secret: string,
  at = Date.now(),
): Promise<void> {
  await ensureUserTabroomLoginsTable(db);
  const tokenEnc = await encryptSecret(token, secret);
  await db.run(
    sql`UPDATE user_tabroom_logins SET token_enc = ${tokenEnc}, token_expires_at = ${expiresAt}, last_login_at = ${at},
               last_failure_at = NULL, failure_count = 0, last_error = NULL
        WHERE user_id = ${userId}`,
  );
}

export async function saveUserTabroomFailure(
  db: Database,
  userId: string,
  error: string,
  at = Date.now(),
  failureCount = 1,
): Promise<void> {
  await ensureUserTabroomLoginsTable(db);
  await db.run(
    sql`UPDATE user_tabroom_logins SET last_failure_at = ${at}, failure_count = ${failureCount}, last_error = ${error.slice(0, 500)}
        WHERE user_id = ${userId}`,
  );
}

/** Decrypted secrets for one user, or `null` when nothing is saved / unreadable. */
export async function loadUserTabroomSecrets(
  db: Database,
  userId: string,
  secret: string,
): Promise<{ email: string; password: string; token: string | null; tokenExpiresAt: number | null } | null> {
  const row = await readUserTabroomLoginRow(db, userId);
  if (!row?.email) return null;
  const password = await decryptSecret(row.passwordEnc, secret);
  if (!password) return null;
  return {
    email: row.email,
    password,
    token: await decryptSecret(row.tokenEnc, secret),
    tokenExpiresAt: row.tokenExpiresAt,
  };
}
