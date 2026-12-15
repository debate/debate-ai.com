/**
 * @fileoverview Per-user Tabroom email + password (Settings → Debate Account).
 *
 * Passwords and session tokens are AES-GCM sealed with the same secret and
 * crypto as Admin → Service logins. Client responses never include the
 * password or token — only status (`UserTabroomLoginStatus`).
 *
 * {@link resolveUserTabroomToken} is what ballot submission uses when the
 * request has no `x-tabroom-token` header: a cached session if still valid,
 * otherwise a fresh login with the saved password.
 *
 * @module lib/user-tabroom-login
 */

import { getEnv } from "@/lib/env";
import { loginTabroom } from "../service-logins/providers";
import { serviceLoginSecret } from "../service-logins";
import { ServiceLoginError } from "../service-logins/session";
import {
  type Database,
  deleteUserTabroomLogin,
  loadUserTabroomSecrets,
  readUserTabroomLoginRow,
  saveUserTabroomCredentials,
  saveUserTabroomFailure,
  saveUserTabroomToken,
} from "./store";

export {
  deleteUserTabroomLogin,
  ensureUserTabroomLoginsTable,
  loadUserTabroomSecrets,
  readUserTabroomLoginRow,
  resetUserTabroomLoginsTable,
  saveUserTabroomCredentials,
  type Database,
  type UserTabroomLoginRow,
} from "./store";

export { ServiceLoginError };

/** Re-export so callers share one secret helper with service logins. */
export { serviceLoginSecret };

/** What the settings UI and ballot account check show. Never holds the password or token. */
export interface UserTabroomLoginStatus {
  /** A Tabroom email and password are saved (and readable with the current secret). */
  configured: boolean;
  /** The saved Tabroom email, or `null` when none. */
  email: string | null;
  /** A saved session token that hasn't expired. */
  connected: boolean;
  lastLoginAt: number | null;
  expiresAt: number | null;
  lastError: string | null;
  lastFailureAt: number | null;
  updatedAt: number | null;
}

export async function userTabroomLoginStatus(db: Database, userId: string, now = Date.now()): Promise<UserTabroomLoginStatus> {
  const row = await readUserTabroomLoginRow(db, userId);
  const secrets = row ? await loadUserTabroomSecrets(db, userId, serviceLoginSecret()) : null;
  const unreadable = Boolean(row?.passwordEnc && !secrets);
  const expired = row?.tokenExpiresAt != null && now >= row.tokenExpiresAt;
  return {
    configured: Boolean(secrets?.email && secrets.password),
    email: secrets?.email ?? row?.email ?? null,
    connected: Boolean(secrets?.token) && !expired,
    lastLoginAt: row?.lastLoginAt ?? null,
    expiresAt: row?.tokenExpiresAt ?? null,
    lastError: unreadable
      ? "The saved login can't be decrypted (the server secret changed). Enter it again."
      : (row?.lastError ?? null),
    lastFailureAt: row?.lastFailureAt ?? null,
    updatedAt: row?.updatedAt ?? null,
  };
}

/** Saves credentials and signs into Tabroom now. Returns status + any login error. */
export async function saveAndSignInUserTabroom(
  db: Database,
  userId: string,
  credentials: { email: string; password: string },
  fetchImpl: typeof fetch = fetch,
  now = Date.now(),
): Promise<{ status: UserTabroomLoginStatus; error: string | null }> {
  const secret = serviceLoginSecret();
  await saveUserTabroomCredentials(db, userId, credentials, secret, now);
  return signInUserTabroom(db, userId, fetchImpl, now);
}

/** Signs in with the saved login and stores the session token. */
export async function signInUserTabroom(
  db: Database,
  userId: string,
  fetchImpl: typeof fetch = fetch,
  now = Date.now(),
): Promise<{ status: UserTabroomLoginStatus; error: string | null }> {
  const secret = serviceLoginSecret();
  const secrets = await loadUserTabroomSecrets(db, userId, secret);
  if (!secrets) {
    return { status: await userTabroomLoginStatus(db, userId, now), error: "Save your Tabroom email and password first." };
  }
  try {
    const { token, expiresAt } = await loginTabroom(secrets.email, secrets.password, fetchImpl);
    await saveUserTabroomToken(db, userId, token, expiresAt, secret, now);
    return { status: await userTabroomLoginStatus(db, userId, now), error: null };
  } catch (caught) {
    const message = caught instanceof ServiceLoginError ? caught.message : "The Tabroom login failed.";
    const row = await readUserTabroomLoginRow(db, userId);
    await saveUserTabroomFailure(db, userId, message, now, (row?.failureCount ?? 0) + 1);
    return { status: await userTabroomLoginStatus(db, userId, now), error: message };
  }
}

/**
 * A Tabroom session token for `userId`: the cached one when still valid,
 * otherwise a fresh login. `null` when no credentials are saved or login fails.
 */
export async function resolveUserTabroomToken(
  db: Database,
  userId: string,
  fetchImpl: typeof fetch = fetch,
  now = Date.now(),
): Promise<string | null> {
  const secret = serviceLoginSecret();
  const secrets = await loadUserTabroomSecrets(db, userId, secret);
  if (!secrets) return null;
  const expired = secrets.tokenExpiresAt != null && now >= secrets.tokenExpiresAt;
  if (secrets.token && !expired) return secrets.token;

  try {
    const { token, expiresAt } = await loginTabroom(secrets.email, secrets.password, fetchImpl);
    await saveUserTabroomToken(db, userId, token, expiresAt, secret, now);
    return token;
  } catch (caught) {
    const message = caught instanceof ServiceLoginError ? caught.message : "The Tabroom login failed.";
    const row = await readUserTabroomLoginRow(db, userId);
    await saveUserTabroomFailure(db, userId, message, now, (row?.failureCount ?? 0) + 1);
    return null;
  }
}

/** Clears the login and returns the empty status. */
export async function clearUserTabroomLogin(db: Database, userId: string): Promise<UserTabroomLoginStatus> {
  await deleteUserTabroomLogin(db, userId);
  return userTabroomLoginStatus(db, userId);
}

/** True when the Worker still has the site Tabroom env fallback (documentation only). */
export function siteTabroomEnvConfigured(): boolean {
  return Boolean(getEnv("TABROOM_API_KEY") || getEnv("TABROOM_SESSION_TOKEN"));
}
