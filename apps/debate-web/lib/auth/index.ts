import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { oneTap, openAPI, magicLink, anonymous, bearer, admin } from "better-auth/plugins";
import { oneTimeToken } from "better-auth/plugins/one-time-token";
import { organization } from "better-auth/plugins/organization";
import { getDBFromContext } from "../database/context";
import * as schema from "../database/schema";
import { Resend } from "resend";
import { APP_NAME, APP_EMAIL, APP_ORIGIN, NEXT_PUBLIC_BASE_URL } from "@debate-ai/webview/lib/config/site";
import { buildAllowedHosts, buildTrustedOrigins, isAllowedHost } from "./hosts";
import { OAUTH_STATE_COOKIE_MAX_AGE_SECONDS, SIGN_IN_ERROR_URL } from "./oauth-state";
import { getEnv } from "../env";
import { ensureOrganizationTables, ORGANIZATION_TABLES_GUARD } from "../organizations/ensure-tables";
import { columnsGuardKey, ensureTableColumns } from "../database/ensure-columns";
import { withD1Timeout } from "../database/d1-retry";
import { describeError } from "../database/errors";
import { isSchemaReady } from "../database/schema-guard";
import { adminPluginGuard, IMPERSONATION_SESSION_SECONDS } from "./impersonation";
import { ensureSecurityTables, SECURITY_TABLES_GUARD } from "./ensure-security-tables";
import { relyingPartyFor, securityPlugins, type RelyingParty } from "./security-plugins";
import { multiSessionPlugins } from "./multi-session";

/**
 * Providers are only registered when both halves of their credential pair are
 * present. Registering google with `clientId: undefined` (the previous
 * behaviour when the secret was missing) leaves better-auth advertising a
 * provider that can only fail — including the One Tap callback, which verifies
 * the Google id token against the configured client id.
 */
function buildSocialProviders() {
  const socialProviders: Record<string, { clientId: string; clientSecret: string }> = {};

  const pairs: [string, string, string][] = [
    ["google", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
    ["discord", "AUTH_DISCORD_ID", "AUTH_DISCORD_SECRET"],
    ["linkedin", "AUTH_LINKEDIN_ID", "AUTH_LINKEDIN_SECRET"],
  ];

  for (const [provider, idKey, secretKey] of pairs) {
    const clientId = getEnv(idKey);
    const clientSecret = getEnv(secretKey);
    if (clientId && clientSecret) {
      socialProviders[provider] = { clientId, clientSecret };
    }
  }

  return socialProviders;
}

/**
 * Brings the auth tables up to the columns the plugins below read and write.
 *
 * The organization plugin writes `session.active_organization_id` on every
 * sign-in, so its tables and that column have to exist first — see
 * ../organizations/ensure-tables. The admin plugin reads `user.role` /
 * `user.banned` and writes `session.impersonated_by`, and Drizzle names every
 * column, so those have to exist on a live D1 before auth handles anything (no
 * migrations folder ships — see ../database/ensure-columns). A session lookup
 * against a table missing one of them fails on every request with better-auth's
 * bare `INTERNAL_SERVER_ERROR`.
 *
 * All of it is created on deploy by `apps/debate-web/migrations/0001_auth_schema.sql`;
 * this is the safety net for a database the migration has not reached. On a
 * migrated database it is reads only (one `sqlite_master` lookup per table
 * group, one `PRAGMA` per table), never DDL — the per-isolate `CREATE TABLE
 * IF NOT EXISTS` it used to send is what held a request for 34 s and failed
 * with "D1 DB is overloaded".
 *
 * The checks run side by side under {@link AUTH_SCHEMA_BUDGET_MS}. Failures
 * are logged rather than thrown: on a database that already has the schema,
 * auth must still come up. A failed check is retried only after its cooldown
 * (lib/database/schema-guard.ts), so an overloaded D1 never sees one retry
 * per request.
 */
async function ensureAuthSchema(db: unknown): Promise<void> {
  const steps: Array<[string, () => Promise<void>]> = [
    ["organization tables", () => ensureOrganizationTables(db)],
    // Passkeys and two-factor (./security-plugins); `user.two_factor_enabled`
    // comes from the `ensureTableColumns(db, schema.user)` below.
    ["passkey / two-factor tables", () => ensureSecurityTables(db)],
    ["admin plugin user columns", () => ensureTableColumns(db, schema.user)],
    ["admin plugin session columns", () => ensureTableColumns(db, schema.session)],
  ];
  const settled = Promise.allSettled(steps.map(([, step]) => step())).then((results) => {
    results.forEach((result, i) => {
      if (result.status === "rejected") console.error(`Could not ensure ${steps[i][0]}:`, describeError(result.reason));
    });
  });
  try {
    await withD1Timeout(settled, AUTH_SCHEMA_BUDGET_MS, "auth schema check");
  } catch (error) {
    // The checks carry on in the background and settle their own guards.
    console.warn(describeError(error));
  }
}

/** Longest a request waits on {@link ensureAuthSchema} before auth proceeds without it. */
export const AUTH_SCHEMA_BUDGET_MS = 5000;

/** Whether every check in {@link ensureAuthSchema} has completed in this isolate. */
export function authSchemaReady(): boolean {
  return [
    ORGANIZATION_TABLES_GUARD,
    SECURITY_TABLES_GUARD,
    columnsGuardKey("user"),
    columnsGuardKey("session"),
  ].every(isSchemaReady);
}

/** How long a signed session snapshot in a cookie is trusted before D1 is asked again. */
export const SESSION_COOKIE_CACHE_SECONDS = 5 * 60;

/** The configured base URL and the hosts/origins this deployment answers on. */
function resolveHosts() {
  // An explicitly configured URL, when there is one. It is no longer the only
  // origin this instance answers on — see `baseURL` below — but it still wins
  // as the fallback and is always allowed.
  const configuredBaseURL =
    getEnv("BETTER_AUTH_URL") ||
    getEnv("NEXT_PUBLIC_APP_URL") ||
    getEnv("NEXT_PUBLIC_BASE_URL") ||
    NEXT_PUBLIC_BASE_URL ||
    undefined;

  // Hosts this deployment answers on (lib/auth/hosts.ts), extendable via
  // BETTER_AUTH_ALLOWED_HOSTS.
  const allowedHosts = buildAllowedHosts({
    configuredBaseURL,
    extraHosts: getEnv("BETTER_AUTH_ALLOWED_HOSTS"),
  });

  // Extra origin patterns for the CSRF origin check, on top of the ones
  // better-auth derives from `allowedHosts`. Comma-separated additions can be
  // supplied via BETTER_AUTH_TRUSTED_ORIGINS.
  const trustedOrigins = buildTrustedOrigins({
    configuredBaseURL,
    extraOrigins: getEnv("BETTER_AUTH_TRUSTED_ORIGINS"),
  });

  return { configuredBaseURL, allowedHosts, trustedOrigins };
}

/**
 * @param relyingParty The passkey relying party. {@link getAuth}'s shared
 *   instance uses the configured base URL's; {@link getAuthForRequest} builds
 *   one per allowlisted origin so passkey ceremonies match the page's host.
 */
async function buildAuth(relyingParty?: RelyingParty) {
  const db = await getDBFromContext();
  await ensureAuthSchema(db);
  const { configuredBaseURL, allowedHosts, trustedOrigins } = resolveHosts();

  return betterAuth({
    // Resolved per request against `allowedHosts` rather than pinned to one
    // origin. A single string here (or leaving it unset, which makes
    // better-auth latch onto whichever host happened to warm the Worker
    // isolate first) means every request arriving on any other domain this app
    // is served from is rejected by the CSRF origin check with a 403 "Invalid
    // origin" before it reaches the sign-in handler — which is what broke
    // Google sign-in, and so /admin, on ebate.app. Resolving per request also
    // keeps the OAuth callback, the session cookie and magic links on the
    // domain the visitor is actually using.
    baseURL: {
      allowedHosts,
      // Used when the host is missing (a direct `auth.api` call with no
      // headers) or not allowlisted; the origin check then rejects the
      // unknown host, which is the intended answer.
      fallback: configuredBaseURL || APP_ORIGIN,
    },
    trustedOrigins,
    // A failed OAuth callback lands on the app's own /login rather than
    // better-auth's built-in error page — see ./oauth-state.
    onAPIError: {
      errorURL: SIGN_IN_ERROR_URL,
    },
    advanced: {
      // Per-request base URLs are derived from the Host header, and better-auth
      // prefers `x-forwarded-host` over it whenever proxy headers are trusted —
      // which it does by default. Nothing sits in front of this Worker to set
      // that header, so an attacker could supply their own and have the magic
      // link we email built for their domain. Cloudflare routes on Host, so
      // taking the host from the request itself is both correct and forgeable
      // only by someone who already controls a routed hostname.
      trustedProxyHeaders: false,
      cookies: {
        // The OAuth `state` cookie outlives better-auth's five-minute default
        // so it cannot expire while the state row it is checked against is
        // still valid — see ./oauth-state.
        state: { attributes: { maxAge: OAUTH_STATE_COOKIE_MAX_AGE_SECONDS } },
      },
    },
    secret: getEnv("BETTER_AUTH_SECRET") || "dev-secret-change-in-production",
    session: {
      // Every page load asks `GET /api/auth/get-session`, and auth requests
      // are pinned to the D1 primary (lib/database/d1-session.ts), so without
      // this each one is a primary read — the busiest query the app sends,
      // and the one whose failures show a signed-in visitor as signed out.
      // With it, better-auth answers from a signed snapshot of the session in
      // a cookie and only reads D1 once the snapshot is older than this.
      // Signing out, switching organization and starting or stopping an
      // impersonation all rewrite the snapshot, so the only lag is a session
      // revoked from another device, which stays usable here for at most
      // this long.
      cookieCache: {
        enabled: true,
        maxAge: SESSION_COOKIE_CACHE_SECONDS,
      },
    },
    database: drizzleAdapter(db, {
      provider: "sqlite",
      schema,
    }),
    socialProviders: buildSocialProviders(),
    // A visitor can reach this app through several sign-in methods that share
    // one email (Google, Discord, LinkedIn, magic link), and the same person
    // is expected to end up as one account. By default better-auth refuses to
    // link a new provider onto an existing account unless that account's
    // local `emailVerified` flag is already true — and Discord's own profile
    // response doesn't always report a verified email, so an account created
    // there stays unverified and every later sign-in attempt for the same
    // person (Google One Tap included) fails closed with a 401 "account not
    // linked" error, even though the incoming identity is independently
    // verified. Every method this app offers already proves control of the
    // email out of band (an OAuth provider you're logged into, or a magic
    // link sent to the inbox), so relaxing this is safe here.
    account: {
      accountLinking: {
        enabled: true,
        requireLocalEmailVerified: false,
        trustedProviders: ["google", "discord", "linkedin"],
      },
    },
    // Locks the admin plugin down to impersonation by ADMIN_EMAILS admins —
    // see ./impersonation.
    hooks: {
      before: adminPluginGuard,
    },
    emailVerification: {
      sendOnSignUp: false,
      autoSignInAfterVerification: true,
    },
    plugins: [
      oneTap(),
      openAPI(),
      anonymous(),
      // Lets a caller present its session as `Authorization: Bearer <token>`
      // instead of a cookie. The browser extension (apps/debate-web-ext) has
      // no other option: its requests to this origin are cross-site, so the
      // `SameSite=Lax` session cookie is never attached to them, however many
      // host permissions the extension holds. The plugin converts the header
      // into the session cookie before the request is handled — including for
      // `auth.api.getSession({ headers })` calls made by this app's own routes
      // (e.g. /api/reason-ai), which is what makes those routes reachable from
      // the extension at all.
      bearer(),
      // Lets the @debate-ai/native-wrapper desktop/mobile shell (packages/native-wrapper)
      // hand off a session established in the system browser (required for
      // Google OAuth, which blocks embedded webviews) to the wrapper's own
      // webview: /auth/native-complete mints a short-lived, single-use token
      // from the browser session, the wrapper's deep link carries it back
      // in-app, and /auth/native-callback spends it to set the session
      // cookie there. See packages/native-wrapper/docs/OAUTH.md.
      oneTimeToken({
        expiresIn: 5,
        storeToken: "hashed",
      }),
      // Shared groups a user can create and switch between from the sidebar's
      // account menu (packages/platform/debate-webview's nav-user). The active one is
      // `session.activeOrganizationId`; /api/contacts and /api/card-shares
      // narrow to its members while it is set. Members are added from the
      // creator's own contacts (/api/organizations/members), so no
      // invitation email is configured.
      organization({
        allowUserToCreateOrganization: (user) => !(user as { isAnonymous?: boolean }).isAnonymous,
        organizationLimit: 25,
      }),
      // "Impersonate" in /admin's Users table, and the "Return to admin"
      // banner (packages/platform/debate-webview's ImpersonationBanner). Only the
      // impersonate/stop endpoints are reachable, and only for the
      // ADMIN_EMAILS allowlist — ./impersonation enforces both. Admins can't
      // impersonate admins (the plugin's default, and checked there too).
      admin({
        impersonationSessionDuration: IMPERSONATION_SESSION_SECONDS,
      }),
      magicLink({
        sendMagicLink: async ({ email, url }) => {
          const resendKey = getEnv("RESEND_API_KEY") || getEnv("AUTH_RESEND_KEY");
          if (!resendKey) {
            console.log(`[dev] Magic link for ${email}: ${url}`);
            return;
          }
          const resend = new Resend(resendKey);
          await resend.emails.send({
            from: `${APP_NAME} <${APP_EMAIL}>`,
            to: email,
            subject: `Sign in to ${APP_NAME}`,
            html: `<p>Click the link below to sign in to ${APP_NAME}:</p><p><a href="${url}">Sign in</a></p><p>This link expires in 5 minutes.</p>`,
          });
        },
        expiresIn: 300,
        disableSignUp: false,
      }),
      // Passkeys + two-factor (TOTP and backup codes) for Settings → Debate
      // Account, and the gate that asks for the code after OAuth, magic-link
      // and One Tap sign-ins — see ./security-plugins.
      ...securityPlugins(relyingParty ?? relyingPartyFor(configuredBaseURL || APP_ORIGIN), APP_NAME),
      // Several accounts signed in on one browser at once, switched from the
      // sidebar's account menu (packages/platform/debate-webview's nav-user). No
      // schema: each account is an ordinary session row plus a signed
      // `_multi-` cookie — see ./multi-session.
      ...multiSessionPlugins(),
    ],
  });
}

// Lazy singleton
let authInstance: Awaited<ReturnType<typeof buildAuth>> | null = null;

export async function getAuth() {
  if (!authInstance) {
    authInstance = await buildAuth();
  } else if (!authSchemaReady()) {
    // The first attempt failed (D1 busy or unreachable while the isolate
    // warmed up). Each check is skipped without a query until its cooldown
    // passes, so this costs nothing on most requests.
    await ensureAuthSchema(await getDBFromContext());
  }
  return authInstance;
}

/** Per-origin instances for passkey ceremonies, keyed by origin. */
const relyingPartyInstances = new Map<string, Promise<Awaited<ReturnType<typeof buildAuth>>>>();

/**
 * The auth instance whose passkey relying party matches the page `request`
 * came from. A WebAuthn ceremony fails unless its rpID is the page's own
 * domain, and one Worker serves several (./hosts), so the passkey routes go
 * through an instance built for the request's origin. A host outside the
 * allowlist gets the shared instance, whose CSRF origin check rejects it as
 * it would any other route.
 */
export async function getAuthForRequest(request: Request) {
  const url = new URL(request.url);
  const { allowedHosts } = resolveHosts();
  if (!isAllowedHost(url.host, allowedHosts)) return getAuth();
  const relyingParty = relyingPartyFor(url);
  let instance = relyingPartyInstances.get(relyingParty.origin);
  if (!instance) {
    instance = buildAuth(relyingParty);
    relyingPartyInstances.set(relyingParty.origin, instance);
    instance.catch(() => relyingPartyInstances.delete(relyingParty.origin));
  }
  return instance;
}

// Keep initAuth for backwards compatibility
export async function initAuth() {
  return getAuth();
}
