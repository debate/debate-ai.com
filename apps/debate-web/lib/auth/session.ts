import { getAuth } from "./index";
import { headers } from "next/headers";
import { describeError } from "@/lib/database/errors";
import { withD1Retry } from "@/lib/database/d1-retry";

export interface AuthSession {
  session: {
    id: string;
    userId: string;
    expiresAt: Date;
    /** better-auth organization plugin: the organization this session works in, or null for the personal workspace. */
    activeOrganizationId?: string | null;
  };
  user: {
    id: string;
    name: string;
    email: string;
    image?: string;
  };
}

/**
 * The session lookup itself failed — better-auth's `Failed to get session`,
 * usually D1 being overloaded or unreachable — so whether the caller is
 * signed in is unknown. Distinct from "signed out" on purpose: a route that
 * answers 401 here tells the client its session ended, and the account-sync
 * clients stop syncing for the rest of the visit on a 401. `withRouteErrors`
 * answers this with a 503 the client retries instead.
 */
export class SessionUnavailableError extends Error {
  constructor(cause: unknown) {
    super("Could not look up the session; try again shortly.", { cause });
    this.name = "SessionUnavailableError";
  }
}

/**
 * Budget for one session lookup. Every account route waits on it, and a D1
 * read queued behind an overloaded database can otherwise take 30+ s to fail;
 * past this the route answers `503 busy` (via {@link SessionUnavailableError})
 * and the client keeps its local copy. One jittered retry covers a momentary
 * overload.
 */
export const SESSION_LOOKUP_RETRY = { label: "session lookup", attempts: 2, timeoutMs: 6000, deadlineMs: 8000 } as const;

/** Must match `ACCOUNT_BEARER` in lib/collab-relay/handler.ts and the editor's
 *  `ACCOUNT_SYNC_TOKEN`. The card-sharing clients send this marker so they do
 *  not refuse locally; it is not a better-auth session token. */
export const ACCOUNT_SESSION_BEARER = "account-session";

/** Drop the card-sharing marker bearer before a session lookup. The
 *  better-auth `bearer()` plugin treats any `Authorization: Bearer` value as a
 *  session token and then ignores the cookie, so leaving `account-session` on
 *  the request made a signed-in user look signed out and the relay answered
 *  401. A real session bearer (the browser extension) is left in place. */
export function headersForSessionLookup(headers: Headers): Headers {
  const auth = headers.get("authorization");
  if (!auth) return headers;
  const match = /^Bearer\s+(\S+)\s*$/i.exec(auth);
  if (match?.[1] !== ACCOUNT_SESSION_BEARER) return headers;
  const next = new Headers(headers);
  next.delete("authorization");
  return next;
}

async function lookupSession(requestHeaders?: Headers): Promise<AuthSession | null> {
  const auth = await getAuth();
  // The Worker answers POST /api/videos/watch-beacon before vinext starts the
  // App Router request, so `next/headers` has no async context and throws.
  // That caller passes the Request's headers; route handlers omit them.
  const resolvedHeaders = headersForSessionLookup(requestHeaders ?? (await headers()));
  const session = await withD1Retry(() => auth.api.getSession({ headers: resolvedHeaders }), SESSION_LOOKUP_RETRY);
  return session as AuthSession | null;
}

/**
 * The caller's session, or `null` when signed out — and also `null` when the
 * lookup fails, so a public route treats the caller as anonymous rather than
 * erroring. A route where "signed out" changes what the client does next
 * should use {@link getUserIdOrUnavailable} instead.
 */
export async function getSession(): Promise<AuthSession | null> {
  try {
    return await lookupSession();
  } catch (error) {
    console.error("Session retrieval error:", describeError(error));
    return null;
  }
}

export async function requireSession(): Promise<AuthSession> {
  const session = await getSession();
  if (!session) throw new Error("Unauthorized");
  return session;
}

export async function getUserId(): Promise<string | null> {
  const session = await getSession();
  return session?.user?.id ?? null;
}

/**
 * The signed-in user's id from a Request the caller already holds, or `null`
 * when signed out or when the lookup fails.
 *
 * The Worker entry runs before vinext installs the `next/headers` async
 * context. {@link getUserId} throws there (`headers() can only be called from
 * a Server Component...`), and {@link getSession} swallows that into `null`,
 * so every watch beacon was logged as an error and stored as a guest watch.
 */
export async function getUserIdFromRequest(request: Request): Promise<string | null> {
  try {
    const session = await lookupSession(request.headers);
    return session?.user?.id ?? null;
  } catch (error) {
    console.error("Session retrieval error:", describeError(error));
    return null;
  }
}

/**
 * The signed-in user's id, or `null` when signed out.
 *
 * @throws {SessionUnavailableError} When the session lookup itself failed, so
 *   an account-only route can answer 503 (try again) rather than 401 (signed out).
 */
export async function getUserIdOrUnavailable(): Promise<string | null> {
  const session = await getSessionOrUnavailable();
  return session?.user?.id ?? null;
}

/**
 * The caller's session, or `null` when signed out — for a route that needs
 * more than the id (the user's name) and must not mistake a failed lookup
 * for "signed out".
 *
 * @throws {SessionUnavailableError} When the session lookup itself failed.
 */
export async function getSessionOrUnavailable(): Promise<AuthSession | null> {
  try {
    return await lookupSession();
  } catch (error) {
    console.error("Session retrieval error:", describeError(error));
    throw new SessionUnavailableError(error);
  }
}

export async function requireUserId(): Promise<string> {
  const session = await requireSession();
  return session.user.id;
}
