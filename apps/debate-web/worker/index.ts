/**
 * Cloudflare Worker entry point (`main` in wrangler.jsonc).
 *
 * vinext scaffolded this file once, but it is hand-maintained source now: it
 * wires the crons, the Durable Object, the Turnstile gate, the per-IP D1
 * rate limit, redirects and D1 sessions around vinext's app-router handler.
 * vinext only generates an entry when `worker/index.ts` is missing, so this
 * file must stay committed — do not
 * gitignore it, and do not delete it to "regenerate" it. The real build output
 * (`dist/`, `.wrangler/`, `.vinext/`) is already gitignored.
 */
import { handleImageOptimization, DEFAULT_DEVICE_SIZES, DEFAULT_IMAGE_SIZES } from "vinext/server/image-optimization";
import type { ImageConfig } from "vinext/server/image-optimization";
import handler from "vinext/server/app-router-entry";
import * as Sentry from "@sentry/cloudflare";
import { getCorpusDBFromContext, getDBFromContext, pageWasBusy, runWithContext, sourceBrowseWasBusy } from "../lib/database/context";
import { withSourceBrowseBusyStatus } from "../lib/search/source-browse-status";
import { captureVisitorRequestMeta, stampVisitorLocationHeaders } from "../lib/http/visitor-request";
import { enforceD1IpRateLimit, type D1IpRateLimitEnv } from "../lib/http/d1-ip-rate-limit";
import { enforceBotCheck } from "../lib/http/bot-checker";
import { getUserIdFromRequest } from "../lib/auth/session";
import { handleGuestWatchBeaconPost } from "../lib/videos/guest-watch-beacon-handler";
import { describeError } from "../lib/database/errors";
import { applyD1Bookmark, runWithD1Session, runWithPrimaryD1Session } from "../lib/database/d1-session";
import { YOUTUBE_SCAN_CRON, runDailyYouTubeScan, runWeeklyYouTubeSync } from "../lib/youtube/weekly-sync";
import { openAutoMarkets } from "../lib/predictions/auto-markets";
import { seedPresetMarkets } from "../lib/predictions/presets";
import { purgeOldReuseCheckLogRows } from "../lib/evidence-reuse-check/purge-reuse-check-log";
import { maintainCardSearchIndexes } from "../lib/search/card-search-maintenance";
import { DB_BACKUP_CRON, runWeeklyDbBackup } from "../lib/admin/weekly-db-backup";
import { CARD_TEXT_MOVE_CRON, runHourlyCardTextMove } from "../lib/admin/card-text-cron";
import { ROUND_FLOW_CRON, runHourlyRoundFlow } from "../lib/videos/hourly-round-flow";
import { RANKED_SCRAPE_CRON, runHourlyRankedScrape } from "../lib/caselist/hourly-ranked-scrape";
import { PAIRING_INVITE_CRON, runHourlyPairingInvites } from "../lib/pairing-invites/cron";
import { DIGEST_CRON, runScheduledDigest } from "../lib/digest/cron";
import { SENTRY_DAILY_REPORT_CRON, runDailySentryReport } from "../lib/sentry/daily-report";
import { TABROOM_HISTORICAL_SCRAPE_CRON, runTabroomHistoricalScrapeCron } from "../lib/tournaments/tabroom-historical-scrape";
import { handleTabroomRequest } from "../lib/tournaments/handler";
import { TABROOM_CACHE_WARM_PATHS } from "../lib/tournaments/public-cache";
import {
  RANK_SNAPSHOT_CRON,
  SCHOOL_RANKINGS_CRON,
  SCHOOL_SEASONS_CRON,
  TABROOM_CACHE_WARM_CRON,
  TOPIC_STARTER_INDEX_CRON,
} from "../lib/cron/daily-schedule";
import { runDailyTopicStarterIndex } from "../lib/topic-starters/file-index";
import { backfillFileStats } from "../lib/file-stats/backfill";
import { getSchoolRankings, runDailySchoolRankingsRefresh } from "../lib/rankings/school-rankings-store";
import { runDailyNpdlRankingsRefresh } from "../lib/rankings/npdl-rankings-store";
import { defaultRankBaselineSources, runRankBaselineCapture } from "../lib/rankings/rank-baseline-store";
import { runWeeklyEloSnapshot } from "../lib/rankings/elo-snapshot-store";
import { currentRankingSeasonYear } from "@debate-ai/rankings";
import { runDailySchoolSeasonsRefresh } from "../lib/rankings/school-season-store";
import { runDailySchoolDirectoryRefresh } from "../lib/rankings/school-directory-store";
import { runDailyTournamentYearStrip } from "../lib/videos/strip-tournament-years";
import { handleTurnstileGate, type TurnstileEnv } from "../lib/turnstile";
import {
  handleCanonicalHostRedirect,
  handleCategoryPathRedirect,
  handleRankingsRedirect,
  handleVideoListingRedirect,
  archivedBuildFileResponse,
  missingBuildFileResponse,
  type BuildArchiveBucket,
  redirectNotFound,
} from "../lib/redirects";
import { brandAssetResponse, fetchBrandAsset, type BrandAssetBucket } from "../lib/brand-assets";
import { setSiteOriginReader } from "../lib/seo/site-url";
import { withCanonicalLink } from "../lib/seo/canonical-link";
import { youtubeWatchRedirect } from "../lib/youtube/video-redirect";
import { getAuth } from "../lib/auth";
import { normalizeRoomId } from "@debate-ai/round/src/webcam/room-protocol";
import { handleRoomSocket } from "../lib/webcam/debate-room";
import { handleMcpRequest } from "../lib/mcp/server";
import { verifySessionAuthorization } from "../lib/mcp/verify";

// Durable Object classes must be exported from the Worker's main module.
export { DebateRoomSignal } from "../lib/webcam/debate-room";

interface Env extends TurnstileEnv, D1IpRateLimitEnv {
  ASSETS: Fetcher;
  IMAGES: {
    input(stream: ReadableStream): {
      transform(options: Record<string, unknown>): {
        output(options: { format: string; quality: number }): Promise<{ response(): Response }>;
      };
    };
  };
  debate_db: D1Database;
  // Shared content corpus (videos/cards/caselist). Bound in wrangler.jsonc;
  // live routing waits on D1_USE_CORPUS — see lib/database/d1-roles.ts.
  debate_db_corpus?: D1Database;
  // When truthy, getCorpusDBFromContext() / getDBFromContext("corpus") use
  // debate_db_corpus instead of debate_db. Set only after corpus schema + data
  // copy are verified.
  D1_USE_CORPUS?: string;
  // Content-table SQL backups (lib/admin/db-backup-r2.ts), bound in wrangler.jsonc.
  DB_BACKUPS?: unknown;
  // `.sql.7z` copies of those backups (lib/admin/db-backup-r2.ts).
  DB_BACKUPS_KV?: unknown;
  // vinext ISR / data cache (kvDataAdapter in vite.config.ts).
  VINEXT_KV_CACHE?: unknown;
  // Joined round recordings (lib/round-recordings/storage.ts), bound in wrangler.jsonc.
  ROUND_RECORDINGS?: unknown;
  // Per-speech MP3 clips of rounds (lib/videos/speech-audio-store.ts).
  SPEECH_AUDIO?: unknown;
  // Imported cards' full text and markup (lib/search/card-text-store.ts).
  CARD_TEXT?: unknown;
  // Every earlier deploy's hashed build files, so tabs on an older build keep
  // loading their chunks (lib/redirects/missing-build-file.ts).
  BUILD_ARCHIVE?: BuildArchiveBucket;
  // Workers AI, for the opt-in Cloudflare (Deepgram Aura) read-aloud voices in app/api/tts/route.ts.
  AI?: unknown;
  // Webcam-room signalling (lib/webcam/debate-room.ts), bound in wrangler.jsonc.
  DEBATE_ROOMS?: Parameters<typeof handleRoomSocket>[1];
  // See lib/database/d1-session.ts — "auto" (default), "primary",
  // "unconstrained" or "off". Settable as a plain Variable in the dashboard.
  D1_SESSION_MODE?: string;
  // When set, responses carry x-d1-served-by-region / -primary so you can see
  // which D1 instance answered.
  D1_SESSION_DEBUG?: string;
  BETTER_AUTH_SECRET?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  // Admin → Backups → Video Sheets (lib/admin/video-index-sheets.ts). Service
  // account for google-spreadsheet JWT auth; optional spreadsheet id to update.
  GOOGLE_SERVICE_ACCOUNT_EMAIL?: string;
  GOOGLE_PRIVATE_KEY?: string;
  GOOGLE_VIDEO_INDEX_SPREADSHEET_ID?: string;
  AUTH_DISCORD_ID?: string;
  AUTH_DISCORD_SECRET?: string;
  AUTH_LINKEDIN_ID?: string;
  AUTH_LINKEDIN_SECRET?: string;
  RESEND_API_KEY?: string;
  // Amplitude Dashboard REST API credentials for Admin → Users' "Daily
  // users" chart (lib/admin/amplitude-users.ts). Secrets; the chart shows a
  // setup hint while either is unset. AMPLITUDE_API_HOST is optional:
  // https://analytics.eu.amplitude.com for EU projects, else amplitude.com.
  AMPLITUDE_API_KEY?: string;
  AMPLITUDE_SECRET_KEY?: string;
  /** Shorter alias for AMPLITUDE_SECRET_KEY on some Workers. */
  AMPLITUDE_SECRET?: string;
  AMPLITUDE_API_HOST?: string;
  /**
   * Browser Amplitude project API key. Inlined at build when set in the deploy
   * env; also read at runtime by `/api/amplitude/config` when the client bundle
   * was built without it (Workers Builds / missing GitHub variable).
   */
  NEXT_PUBLIC_AMPLITUDE_API_KEY?: string;
  // Cloudflare Email Service binding for Admin → Emails' "Cloudflare Worker"
  // provider (lib/emails/campaign.ts). Declared as send_email EMAIL in
  // wrangler.jsonc; Admin → Emails → Compose has a live checklist + test send.
  EMAIL?: { send(message: Record<string, unknown>): Promise<unknown> };
  NEXT_PUBLIC_BASE_URL?: string;
  // Canonical origin for SEO metadata — /sitemap.xml's `<loc>`, the
  // `robots.txt` `Sitemap:` line, and every page's `metadataBase`. Unset in
  // production, where lib/seo/site-url.ts falls back to CANONICAL_HOST. Set it
  // (full origin or bare host) to point a preview or staging deployment at its
  // own domain instead. Consulted in the order listed in
  // lib/seo/site-url.ts's SITE_ORIGIN_VARS.
  CANONICAL_SITE_URL?: string;
  // Sentry error monitoring for the Worker (see the export at the bottom). A
  // secret or plain Variable; unset = monitoring off. SENTRY_ENVIRONMENT
  // optionally overrides the "production" label (e.g. "staging").
  SENTRY_DSN?: string;
  SENTRY_ENVIRONMENT?: string;
  // Cloudflare version metadata binding (`version_metadata` in wrangler /
  // cloudflare.config). @sentry/cloudflare reads CF_VERSION_METADATA.id as the
  // release when no explicit release / SENTRY_RELEASE is set.
  CF_VERSION_METADATA?: { id: string; tag?: string; timestamp?: string };
  // Daily Sentry issues digest (lib/sentry/daily-report.ts). Auth token + org
  // + project are required to fetch. Markdown lands in DB_BACKUPS under
  // sentry-reports/; email delivery is optional.
  SENTRY_AUTH_TOKEN?: string;
  SENTRY_ORG?: string;
  SENTRY_PROJECT?: string;
  SENTRY_REPORT_EMAIL?: string;
  ADMIN_EMAIL?: string;
  /** Admin toggle: set to "false" in the Cloudflare dashboard to disable the per-IP D1 rate limit entirely. Defaults to enabled. */
  D1_IP_RATE_LIMIT_ENABLED?: string;
}

interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

interface ScheduledEvent {
  cron: string;
  scheduledTime: number;
}

// Image security config. SVG sources with .svg extension auto-skip the
// optimization endpoint on the client side (served directly, no proxy).
// To route SVGs through the optimizer (with security headers), set
// dangerouslyAllowSVG: true in next.config.js and uncomment below:
// const imageConfig: ImageConfig = { dangerouslyAllowSVG: true };

const worker = {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    // Publish the bindings to the SEO origin lookup before anything else
    // reads it. `/sitemap.xml`, `/robots.txt` and every page's
    // `metadataBase` resolve the canonical domain through
    // `lib/seo/site-url.ts`, and this is the only place `env` is in scope
    // before `runWithContext` below publishes the request context.
    setSiteOriginReader(
      (name) => (env as unknown as Record<string, string | undefined>)[name],
    );

    // A hashed build file (`/_next/static/…`, `/assets/…`) only reaches the
    // Worker when the static-assets layer does not have it — a chunk from
    // another deploy. Answer with a plain 404 instead of the app's HTML
    // not-found page, which Safari reported as "'text/html' is not a valid
    // JavaScript MIME type". The page reloads itself on a failed chunk (see
    // lib/chunk-reload/script.ts). See lib/redirects/missing-build-file.ts.
    // First, though, serve it from the archive of earlier builds when it is
    // there: a tab from before the deploy then keeps working with no reload.
    // Logos, wordmarks and icons live in R2 rather than in the build
    // (lib/brand-assets).
    const brandAsset = await brandAssetResponse(request, env.BUILD_ARCHIVE as BrandAssetBucket | undefined);
    if (brandAsset) return brandAsset;

    const archivedBuildFile = await archivedBuildFileResponse(request, env.BUILD_ARCHIVE);
    if (archivedBuildFile) return archivedBuildFile;
    const missingBuildFile = missingBuildFileResponse(request);
    if (missingBuildFile) return missingBuildFile;

    // Canonical host, ahead of everything else: a request that arrived on the
    // `ebate.app` apex (or its `www.` form) is sent to `d.ebate.app` with its
    // path and query intact, before any work is done for it. Returns null for
    // every other host — `d.ebate.app`, `debate-ai.com`, previews and dev.
    // See lib/redirects/canonical-host.ts.
    const redirect = handleCanonicalHostRedirect(request);
    if (redirect) return redirect;

    // Pages moved under their sidebar category (`/cards` → `/research/cards`,
    // `/drills` → `/practice/drills`, …): an old URL gets a permanent redirect
    // to the new one, query intact. See lib/redirects/category-paths.ts.
    // The rankings page lives at `/rank/<format>?season=…`; its old
    // `/coaching/rankings?format=…` address (and older copies) 308 there with
    // the format moved into the path. College Policy's former `/rank/NDT`
    // slug 308s to `/rank/college-policy`. Ahead of the category table, which
    // maps the same paths but keeps `?format=`. See lib/redirects/rankings.ts.
    const rankings = handleRankingsRedirect(request);
    if (rankings) return rankings;

    const moved = handleCategoryPathRedirect(request);
    if (moved) return moved;

    // `/videos/<season>` and `/videos/<season>/<tournament>` — a video's
    // address trimmed back — open the library filtered to that season and
    // tournament. See lib/redirects/video-listing.ts.
    const listing = handleVideoListingRedirect(request);
    if (listing) return listing;

    // App-owned `/youtube` links are convenience links only: send the viewer
    // to YouTube's normal watch page. Do not proxy YouTube content, user
    // credentials, or account-specific entitlements through this Worker.
    const youtubeDestination = youtubeWatchRedirect(request);
    if (youtubeDestination) return Response.redirect(youtubeDestination, 302);

    // Cloudflare Turnstile, in front of everything else: a desktop browser's
    // first HTML page view is answered with a "just a moment" check until it
    // carries a pass this Worker signed. Returns null — and costs one HMAC
    // verify — for every other request, and for all of them when the
    // TURNSTILE_* variables are unset. Runs outside the D1 scopes below
    // because a challenged request never reaches the database.
    // See lib/turnstile/gate.ts.
    const gated = await handleTurnstileGate(request, env);
    if (gated) return gated;

    // Per-IP budget for requests that can query D1. Runs on the pristine
    // inbound Request so CF-Connecting-IP is the key — stampVisitorLocationHeaders
    // may copy a trusted fallback onto that header for analytics, and a
    // spoofed X-Forwarded-For must not become the rate-limit identity.
    // Rejected here, before a D1 session opens. See lib/http/d1-ip-rate-limit.ts.
    const rateLimited = await enforceD1IpRateLimit(request, env, env.D1_IP_RATE_LIMIT_ENABLED !== "false");
    if (rateLimited) return rateLimited;

    // Stamp visitor IP/geo from the pristine inbound Request before vinext
    // rebuilds it for App Router (`new Request()` drops `request.cf`). ALS
    // keeps the same snapshot for route handlers that must not hash an edge
    // hop from X-Forwarded-For. See lib/http/visitor-request.ts.
    const stampedRequest = stampVisitorLocationHeaders(request);
    const visitor = captureVisitorRequestMeta(stampedRequest);

    // Two nested scopes for the request: `runWithContext` publishes the
    // bindings, and `runWithD1Session` pins every D1 query the request makes
    // to one read-replication session (lib/database/d1-session.ts). The
    // session's closing bookmark rides back on the response so the client's
    // next request never reads an older version of the database than this one.
    return runWithD1Session(stampedRequest, env.D1_SESSION_MODE, () =>
      runWithContext(env, async () => {
        const url = new URL(stampedRequest.url);

        // Webcam rooms: `/api/rooms/:roomId/ws` upgrades go to the room's
        // Durable Object. Allow signed-in users and anonymous guests.
        const roomSocket = await handleRoomSocket(
          stampedRequest,
          env.DEBATE_ROOMS,
          async (req) => {
            const auth = await getAuth();
            const session = await auth.api.getSession({ headers: req.headers });
            if (session) {
              return session.user.name || session.user.email?.split("@")[0] || "Debater";
            }
            // No session: allow as "Guest" (Durable Object uses x-room-name or "Guest").
            return "Guest";
          },
          normalizeRoomId,
        );
        if (roomSocket) return roomSocket;

        // Image optimization via Cloudflare Images binding.
        if (url.pathname === "/_vinext/image") {
          const allowedWidths = [...DEFAULT_DEVICE_SIZES, ...DEFAULT_IMAGE_SIZES];
          return handleImageOptimization(stampedRequest, {
            fetchAsset: async (path) =>
              (await fetchBrandAsset(path, env.BUILD_ARCHIVE as BrandAssetBucket | undefined)) ??
              env.ASSETS.fetch(new Request(new URL(path, stampedRequest.url))),
            transformImage: async (body, { width, format, quality }) => {
              const result = await env.IMAGES.input(body).transform(width > 0 ? { width } : {}).output({ format, quality });
              return result.response();
            },
          }, allowedWidths);
        }

        // The hosted MCP server (lib/mcp/server.ts). Answered here rather than
        // by app/api/mcp/route.ts so each tool call — a request to another
        // `/api` route — is dispatched in-process through the app handler
        // instead of as a subrequest back to this Worker's own hostname.
        if (url.pathname === "/api/mcp") {
          const mcpResponse = await handleMcpRequest(stampedRequest, {
            dispatch: (sub) => handler.fetch(sub, env, ctx),
            verifyAuthorization: verifySessionAuthorization,
          });
          return applyD1Bookmark(mcpResponse, { debug: Boolean(env.D1_SESSION_DEBUG) });
        }

        // Guest watch beacon: answer from the pristine Worker snapshot so
        // vinext App Router reconstruction cannot lose CF-Connecting-IP /
        // request.cf and fall through to a colo hop that geolocates to NYC.
        // The session is read from this request. `getUserId()` uses
        // `next/headers`, which is not set until vinext handles the request,
        // so it threw on every beacon and recorded signed-in viewers as guests.
        if (url.pathname === "/api/videos/watch-beacon" && stampedRequest.method === "POST") {
          const userId = await getUserIdFromRequest(stampedRequest);
          const db = await getDBFromContext();
          const beaconResponse = await handleGuestWatchBeaconPost(stampedRequest, {
            userId,
            db,
            visitor,
          });
          return applyD1Bookmark(beaconResponse, { debug: Boolean(env.D1_SESSION_DEBUG) });
        }

        // Anonymous bot/scraper traffic to the API is refused before it opens
        // a D1 session, so a scraper cannot pull bulk rows out of the database
        // without a signed-in session. Signed-in callers pass through; pages
        // are handled by the Turnstile gate. Named crawlers may still GET the
        // public video library so /videos can fill its grid. See
        // lib/http/bot-checker.ts.
        const botBlocked = await enforceBotCheck(stampedRequest);
        if (botBlocked) return botBlocked;

        const rendered = await handler.fetch(stampedRequest, env, ctx);
        // A page that does not exist sends the viewer one segment up — a bad
        // `/tournament/…` address lands back on `/tournament` — rather than
        // on a bare 404. See lib/redirects/not-found.ts.
        const response = redirectNotFound(stampedRequest, rendered) ?? rendered;
        // A self-referencing canonical in <head> for every public page that
        // does not name its own, so the same page on debate-ai.com, over
        // http, or with a query string is not reported as a duplicate. See
        // lib/seo/canonical-link.ts.
        const linked = withCanonicalLink(stampedRequest, response);
        // `/source/{slug}` renders a busy HTML body when D1 is overloaded or
        // the browse select times out. vinext cannot set 503 from a Server
        // Component, so the Worker rewrites the status here. See
        // lib/search/source-browse-status.ts.
        const answered = sourceBrowseWasBusy() || pageWasBusy() ? withSourceBrowseBusyStatus(linked) : linked;
        return applyD1Bookmark(answered, { debug: Boolean(env.D1_SESSION_DEBUG) });
      }, visitor),
    );
  },

  // Scheduled maintenance (see the `triggers.crons` entries in wrangler.jsonc).
  // A daily cron (YOUTUBE_SCAN_CRON) scans the subscribed channels for new
  // videos; the weekly Monday tick refreshes every stored video's view count,
  // so neither depends on an admin remembering to press the buttons on /admin.
  // Both passes live in lib/youtube/weekly-sync.ts. The same weekly tick also
  // purges expired `reuse_check_log` rows (idea #7's retention/purge policy
  // follow-up) — an unrelated, independent job piggybacking on the weekly
  // trigger rather than a dedicated schedule of its own.
  //
  // The daily tick also rebuilds the Topic Starters file index and refreshes
  // the precomputed Rankings → Schools table and the Parli tab's NPDL
  // rankings, and builds the school pages' past seasons and ranks.
  //
  // A third cron (DB_BACKUP_CRON, Sundays) runs only the weekly content
  // backup to R2 — see lib/admin/weekly-db-backup.ts.
  //
  // An hourly cron (CARD_TEXT_MOVE_CRON) moves card text and caselist doc
  // HTML still in D1 into the CARD_TEXT R2 bucket, resuming from a cursor —
  // see lib/admin/card-text-cron.ts.
  //
  // Another hourly cron (ROUND_FLOW_CRON, at :15) gives the newest round with
  // no flow chart its last four speeches' summaries and its flow chart —
  // see lib/videos/hourly-round-flow.ts.
  //
  // An hourly cron (PAIRING_INVITE_CRON, at :20) watches published tournament
  // pairings for every account's registered team name and invites the
  // participants — see lib/pairing-invites/cron.ts.
  //
  // A third hourly cron (RANKED_SCRAPE_CRON, at :45) runs the admin Imports
  // card's "Scrape caselists by rank" for the next unsaved ranked teams,
  // opponents' speech docs included — see lib/caselist/hourly-ranked-scrape.ts.
  //
  // A monthly cron (DIGEST_CRON, 1st of the month) drives the monthly digest
  // email: it sends only if an admin turned sending on and a month has passed
  // since the last send — see lib/digest/run.ts.
  //
  // A daily cron (SENTRY_DAILY_REPORT_CRON, 14:00 UTC) fetches top unresolved
  // Sentry issues, LLM-summarizes them, writes Markdown to R2
  // (`sentry-reports/`), and optionally emails SENTRY_REPORT_EMAIL — see
  // lib/sentry/daily-report.ts.
  async scheduled(event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    // The jobs below never render a page, so nothing here needs the canonical
    // origin today — but a cron that logs a URL, or one that grows into sending
    // a notification, would otherwise silently fall back to the production
    // default. Publishing the bindings costs one call and keeps that impossible.
    setSiteOriginReader(
      (name) => (env as unknown as Record<string, string | undefined>)[name],
    );

    if (event.cron === YOUTUBE_SCAN_CRON) {
      ctx.waitUntil(
        // `runDailyYouTubeScan` reports a failed scan rather than throwing, so
        // this catch is only for something breaking outside it.
        runWithPrimaryD1Session(() => runWithContext(env, () => runDailyYouTubeScan())).catch((error) => {
          console.error("Scheduled YouTube scan failed:", describeError(error), error);
        }),
      );
      return;
    }

    if (event.cron === TOPIC_STARTER_INDEX_CRON) {
      // The daily Topic Starters file index (lib/topic-starters/file-index.ts):
      // names of every published file, which the sidebar caches in localStorage.
      // First counts size stats for any file still missing them
      // (lib/file-stats/backfill.ts), so the rebuilt index carries them.
      ctx.waitUntil(
        runWithContext(env, async () => {
          const db = await getDBFromContext();
          await backfillFileStats(db, { budgetMs: 15_000 }).catch((error) => {
            console.error("Scheduled file stats backfill failed:", describeError(error), error);
          });
          await runDailyTopicStarterIndex(db);
        }).catch((error) => {
          console.error("Scheduled Topic Starters index rebuild failed:", describeError(error), error);
        }),
      );
      return;
    }

    if (event.cron === SCHOOL_RANKINGS_CRON) {
      // The Rankings → Schools table (lib/rankings/school-rankings-store.ts):
      // rebuilds the current season and rewrites D1 only when it changed.
      ctx.waitUntil(
        runWithPrimaryD1Session(() =>
          runWithContext(env, async () => runDailySchoolRankingsRefresh(await getDBFromContext())),
        ).catch((error) => {
          console.error("Scheduled school rankings refresh failed:", describeError(error), error);
        }),
      );
      // The Parli tab's NPDL rankings (lib/rankings/npdl-rankings-store.ts):
      // re-scrapes the newest three seasons and rewrites D1 only when a
      // season's rows changed.
      ctx.waitUntil(
        runWithPrimaryD1Session(() =>
          runWithContext(env, async () => runDailyNpdlRankingsRefresh(await getDBFromContext())),
        ).catch((error) => {
          console.error("Scheduled NPDL rankings refresh failed:", describeError(error), error);
        }),
      );
      return;
    }

    if (event.cron === RANK_SNAPSHOT_CRON) {
      // The +/− column's monthly rank baselines (lib/rankings/rank-baseline-store.ts):
      // saves each list on its first run of a new month.
      ctx.waitUntil(
        runWithPrimaryD1Session(() =>
          runWithContext(env, async () => {
            const db = await getDBFromContext();
            const saved = await runRankBaselineCapture(db, {
              ...defaultRankBaselineSources,
              schools: () => getSchoolRankings(db, currentRankingSeasonYear()),
            });
            if (saved.length) console.log(`[rank-baselines] saved ${saved.join(", ")}`);
          }),
        ).catch((error) => {
          console.error("Scheduled rank baseline capture failed:", describeError(error), error);
        }),
      );
      // Weekly Elo snapshots (lib/rankings/elo-snapshot-store.ts): the first
      // run of each ISO week saves every team's rating and rank for that week,
      // for good, in one batched write with its scraper_log row. Other days
      // only read.
      ctx.waitUntil(
        runWithPrimaryD1Session(() =>
          runWithContext(env, async () => {
            const result = await runWeeklyEloSnapshot(await getDBFromContext());
            if (result) {
              console.log(
                `[elo-snapshot] ${result.month}: saved ${result.saved.map((s) => `${s.dataset} (${s.teams})`).join(", ") || "nothing"}` +
                  (result.failed.length ? `; failed ${result.failed.join(", ")}` : ""),
              );
            }
          }),
        ).catch((error) => {
          console.error("Scheduled Elo weekly snapshot failed:", describeError(error), error);
        }),
      );
      return;
    }

    if (event.cron === SCHOOL_SEASONS_CRON) {
      // School pages' Historical legend (lib/rankings/school-season-store.ts):
      // builds any finished season not yet stored and precomputes every high
      // school's all-time and last-decade rank.
      ctx.waitUntil(
        runWithPrimaryD1Session(() =>
          runWithContext(env, async () => {
            const db = await getDBFromContext();
            await runDailySchoolSeasonsRefresh(db);
            // Then the school directory (lib/rankings/school-directory-store.ts),
            // which reads the names those seasons saved.
            const rows = await runDailySchoolDirectoryRefresh(db);
            if (rows !== null) console.log(`[school-directory] rebuilt, ${rows} schools`);
          }),
        ).catch((error) => {
          console.error("Scheduled school seasons refresh failed:", describeError(error), error);
        }),
      );
      // Tournament names are saved without their year ("2024 TOC" -> "TOC");
      // this catches any row written another way (lib/videos/strip-tournament-years.ts).
      ctx.waitUntil(
        runWithPrimaryD1Session(() =>
          runWithContext(env, async () => runDailyTournamentYearStrip(await getDBFromContext())),
        ).catch((error) => {
          console.error("Scheduled tournament year strip failed:", describeError(error), error);
        }),
      );
      return;
    }

    if (event.cron === TABROOM_CACHE_WARM_CRON) {
      ctx.waitUntil(
        runWithContext(env, async () => {
          for (const path of TABROOM_CACHE_WARM_PATHS) {
            await handleTabroomRequest(new Request(`https://debate-ai.com${path}`));
          }
        }).catch((error) => {
          console.error("Scheduled Tabroom cache warm failed:", describeError(error), error);
        }),
      );
      return;
    }

    if (event.cron === CARD_TEXT_MOVE_CRON) {
      ctx.waitUntil(
        runWithPrimaryD1Session(() => runWithContext(env, () => runHourlyCardTextMove())).catch((error) => {
          console.error("Scheduled card text move failed:", describeError(error), error);
        }),
      );
      return;
    }

    if (event.cron === ROUND_FLOW_CRON) {
      ctx.waitUntil(
        runWithPrimaryD1Session(() => runWithContext(env, () => runHourlyRoundFlow())).catch((error) => {
          console.error("Scheduled round flow failed:", describeError(error), error);
        }),
      );
      return;
    }

    if (event.cron === PAIRING_INVITE_CRON) {
      ctx.waitUntil(
        runWithPrimaryD1Session(() => runWithContext(env, () => runHourlyPairingInvites())).catch((error) => {
          console.error("Scheduled pairing invites failed:", describeError(error), error);
        }),
      );
      return;
    }

    if (event.cron === RANKED_SCRAPE_CRON) {
      ctx.waitUntil(
        runWithPrimaryD1Session(() => runWithContext(env, () => runHourlyRankedScrape())).catch((error) => {
          console.error("Scheduled ranked caselist scrape failed:", describeError(error), error);
        }),
      );
      return;
    }

    if (event.cron === DIGEST_CRON) {
      ctx.waitUntil(
        runWithPrimaryD1Session(() => runWithContext(env, () => runScheduledDigest())).catch((error) => {
          console.error("Scheduled digest failed:", describeError(error), error);
        }),
      );
      return;
    }

    if (event.cron === TABROOM_HISTORICAL_SCRAPE_CRON) {
      ctx.waitUntil(
        runWithPrimaryD1Session(() =>
          runWithContext(env, () => runTabroomHistoricalScrapeCron()),
        ).catch((error) => {
          console.error("Scheduled tabroom historical scrape failed:", describeError(error), error);
        }),
      );
      return;
    }

    if (event.cron === SENTRY_DAILY_REPORT_CRON) {
      ctx.waitUntil(
        runWithContext(env, async () => {
          const outcome = await runDailySentryReport();
          if (outcome.status === "failed") {
            console.error("Scheduled Sentry daily report failed:", outcome.error);
          }
        }).catch((error) => {
          console.error("Scheduled Sentry daily report failed:", describeError(error), error);
        }),
      );
      return;
    }

    if (event.cron === DB_BACKUP_CRON) {
      ctx.waitUntil(
        runWithPrimaryD1Session(() => runWithContext(env, () => runWeeklyDbBackup())).catch((error) => {
          console.error("Scheduled DB backup failed:", describeError(error), error);
        }),
      );
      return;
    }

    // Both jobs write, and neither has a client bookmark to resume from, so
    // each runs in its own session started on the primary.
    ctx.waitUntil(
      // `runWeeklyYouTubeSync` reports a failed pass rather than throwing, so
      // this catch is only for something breaking outside the pass.
      runWithPrimaryD1Session(() => runWithContext(env, () => runWeeklyYouTubeSync())).catch((error) => {
        console.error("Scheduled YouTube sync failed:", describeError(error), error);
      }),
    );
    ctx.waitUntil(
      runWithPrimaryD1Session(() => runWithContext(env, () => purgeOldReuseCheckLogRows())).catch((error) => {
        console.error("Scheduled reuse-check log purge failed:", describeError(error), error);
      }),
    );
    // Finishes the card search's FTS index and sort indexes, which a search
    // request never builds for a large corpus (lib/search/card-search-maintenance.ts).
    ctx.waitUntil(
      runWithPrimaryD1Session(() =>
        runWithContext(env, async () => maintainCardSearchIndexes(await getCorpusDBFromContext())),
      ).catch((error) => {
        console.error("Scheduled card search index maintenance failed:", describeError(error), error);
      }),
    );
    ctx.waitUntil(
      runWithPrimaryD1Session(() =>
        runWithContext(env, async () => openAutoMarkets(await getDBFromContext())),
      ).catch((error) => {
        console.error("Scheduled auto-markets failed:", describeError(error), error);
      }),
    );
    ctx.waitUntil(
      runWithPrimaryD1Session(() =>
        runWithContext(env, async () => seedPresetMarkets(await getDBFromContext(), Math.floor(Date.now() / 1000))),
      ).catch((error) => {
        console.error("Scheduled preset markets failed:", describeError(error), error);
      }),
    );
  },
};

// Sentry wraps both handlers: an uncaught error in `fetch` or a cron is
// reported, and events are flushed with `ctx.waitUntil` before the isolate
// moves on. Render and route-handler errors that vinext catches itself are
// reported through `onRequestError` in instrumentation.ts. With no SENTRY_DSN
// the SDK stays disabled and the Worker behaves exactly as before.
export default Sentry.withSentry(
  (env: Env) => ({
    dsn: env.SENTRY_DSN,
    enabled: Boolean(env.SENTRY_DSN),
    environment: env.SENTRY_ENVIRONMENT || "production",
    // Prefer the Cloudflare deployment id when the version_metadata binding is
    // present; SDK also auto-reads CF_VERSION_METADATA on newer releases.
    release: env.CF_VERSION_METADATA?.id,
    // Request traces for 10% of requests.
    tracesSampleRate: 0.1,
  }),
  worker,
);
