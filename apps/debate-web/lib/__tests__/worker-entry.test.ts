/**
 * @fileoverview Worker entry branches that never need a real D1 or vinext:
 * missing hashed build files, host/path redirects, a request that reaches
 * the mocked app handler, `/_vinext/image`, anonymous scraper `/api` 403,
 * and each scheduled cron dispatching its mocked job.
 */
import { describe, expect, it, vi } from "vite-plus/test";

const jobs = vi.hoisted(() => ({
  runDailyYouTubeScan: vi.fn(async () => {}),
  runWeeklyYouTubeSync: vi.fn(async () => {}),
  openAutoMarkets: vi.fn(async () => {}),
  seedPresetMarkets: vi.fn(async () => {}),
  purgeOldReuseCheckLogRows: vi.fn(async () => {}),
  maintainCardSearchIndexes: vi.fn(async () => {}),
  runWeeklyDbBackup: vi.fn(async () => {}),
  runHourlyCardTextMove: vi.fn(async () => {}),
  runHourlyRoundFlow: vi.fn(async () => {}),
  runHourlyRankedScrape: vi.fn(async () => {}),
  runHourlyPairingInvites: vi.fn(async () => {}),
  runScheduledDigest: vi.fn(async () => {}),
  runDailySentryReport: vi.fn(async () => ({ status: "ok" as const })),
  runTabroomHistoricalScrapeCron: vi.fn(async () => {}),
  handleTabroomRequest: vi.fn(async () => new Response("ok")),
  runDailyTopicStarterIndex: vi.fn(async () => {}),
  backfillFileStats: vi.fn(async () => {}),
  runDailySchoolRankingsRefresh: vi.fn(async () => {}),
  runDailyNpdlRankingsRefresh: vi.fn(async () => {}),
  runRankBaselineCapture: vi.fn(async () => [] as string[]),
  runWeeklyEloSnapshot: vi.fn(async () => null),
  runDailySchoolSeasonsRefresh: vi.fn(async () => {}),
  runDailySchoolDirectoryRefresh: vi.fn(async () => 0),
  runDailyTournamentYearStrip: vi.fn(async () => {}),
  getSchoolRankings: vi.fn(async () => []),
  handleMcpRequest: vi.fn(async () => new Response("mcp")),
  getUserIdFromRequest: vi.fn(async () => null),
  handleGuestWatchBeaconPost: vi.fn(async () => new Response("beacon")),
}));

vi.mock("vinext/server/app-router-entry", () => ({
  default: { fetch: async () => new Response("<html><head></head><body>app</body></html>", { headers: { "content-type": "text/html" } }) },
}));
vi.mock("vinext/server/image-optimization", () => ({
  handleImageOptimization: async () => new Response("image"),
  DEFAULT_DEVICE_SIZES: [640],
  DEFAULT_IMAGE_SIZES: [32],
}));
vi.mock("@sentry/cloudflare", () => ({
  withSentry: (_opts: unknown, worker: unknown) => worker,
}));

vi.mock("../../lib/youtube/weekly-sync", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../lib/youtube/weekly-sync")>();
  return { ...actual, runDailyYouTubeScan: jobs.runDailyYouTubeScan, runWeeklyYouTubeSync: jobs.runWeeklyYouTubeSync };
});
vi.mock("../../lib/predictions/auto-markets", () => ({ openAutoMarkets: jobs.openAutoMarkets }));
vi.mock("../../lib/predictions/presets", () => ({ seedPresetMarkets: jobs.seedPresetMarkets }));
vi.mock("../../lib/evidence-reuse-check/purge-reuse-check-log", () => ({
  purgeOldReuseCheckLogRows: jobs.purgeOldReuseCheckLogRows,
}));
vi.mock("../../lib/search/card-search-maintenance", () => ({
  maintainCardSearchIndexes: jobs.maintainCardSearchIndexes,
}));
vi.mock("../../lib/admin/weekly-db-backup", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../lib/admin/weekly-db-backup")>();
  return { ...actual, runWeeklyDbBackup: jobs.runWeeklyDbBackup };
});
vi.mock("../../lib/admin/card-text-cron", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../lib/admin/card-text-cron")>();
  return { ...actual, runHourlyCardTextMove: jobs.runHourlyCardTextMove };
});
vi.mock("../../lib/videos/hourly-round-flow", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../lib/videos/hourly-round-flow")>();
  return { ...actual, runHourlyRoundFlow: jobs.runHourlyRoundFlow };
});
vi.mock("../../lib/caselist/hourly-ranked-scrape", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../lib/caselist/hourly-ranked-scrape")>();
  return { ...actual, runHourlyRankedScrape: jobs.runHourlyRankedScrape };
});
vi.mock("../../lib/pairing-invites/cron", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../lib/pairing-invites/cron")>();
  return { ...actual, runHourlyPairingInvites: jobs.runHourlyPairingInvites };
});
vi.mock("../../lib/digest/cron", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../lib/digest/cron")>();
  return { ...actual, runScheduledDigest: jobs.runScheduledDigest };
});
vi.mock("../../lib/sentry/daily-report", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../lib/sentry/daily-report")>();
  return { ...actual, runDailySentryReport: jobs.runDailySentryReport };
});
vi.mock("../../lib/tournaments/tabroom-historical-scrape", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../lib/tournaments/tabroom-historical-scrape")>();
  return { ...actual, runTabroomHistoricalScrapeCron: jobs.runTabroomHistoricalScrapeCron };
});
vi.mock("../../lib/tournaments/handler", () => ({ handleTabroomRequest: jobs.handleTabroomRequest }));
vi.mock("../../lib/topic-starters/file-index", () => ({ runDailyTopicStarterIndex: jobs.runDailyTopicStarterIndex }));
vi.mock("../../lib/file-stats/backfill", () => ({ backfillFileStats: jobs.backfillFileStats }));
vi.mock("../../lib/rankings/school-rankings-store", () => ({
  getSchoolRankings: jobs.getSchoolRankings,
  runDailySchoolRankingsRefresh: jobs.runDailySchoolRankingsRefresh,
}));
vi.mock("../../lib/rankings/npdl-rankings-store", () => ({
  runDailyNpdlRankingsRefresh: jobs.runDailyNpdlRankingsRefresh,
}));
vi.mock("../../lib/rankings/rank-baseline-store", () => ({
  defaultRankBaselineSources: {},
  runRankBaselineCapture: jobs.runRankBaselineCapture,
}));
vi.mock("../../lib/rankings/elo-snapshot-store", () => ({ runWeeklyEloSnapshot: jobs.runWeeklyEloSnapshot }));
vi.mock("../../lib/rankings/school-season-store", () => ({
  runDailySchoolSeasonsRefresh: jobs.runDailySchoolSeasonsRefresh,
}));
vi.mock("../../lib/rankings/school-directory-store", () => ({
  runDailySchoolDirectoryRefresh: jobs.runDailySchoolDirectoryRefresh,
}));
vi.mock("../../lib/videos/strip-tournament-years", () => ({
  runDailyTournamentYearStrip: jobs.runDailyTournamentYearStrip,
}));
vi.mock("../../lib/mcp/server", () => ({ handleMcpRequest: jobs.handleMcpRequest }));
vi.mock("../../lib/auth/session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../lib/auth/session")>();
  return { ...actual, getUserIdFromRequest: jobs.getUserIdFromRequest };
});
vi.mock("../../lib/videos/guest-watch-beacon-handler", () => ({
  handleGuestWatchBeaconPost: jobs.handleGuestWatchBeaconPost,
}));
vi.mock("../../lib/database/context", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../lib/database/context")>();
  return { ...actual, getDBFromContext: async () => ({}), getCorpusDBFromContext: async () => ({}) };
});

const worker = (await import("../../worker/index")).default as unknown as {
  fetch: (
    request: Request,
    env: Record<string, unknown>,
    ctx: { waitUntil: (p: Promise<unknown>) => void; passThroughOnException: () => void },
  ) => Promise<Response>;
  scheduled: (
    event: { cron: string; scheduledTime: number },
    env: Record<string, unknown>,
    ctx: { waitUntil: (p: Promise<unknown>) => void; passThroughOnException: () => void },
  ) => Promise<void>;
};

const env = {
  ASSETS: { fetch: async () => new Response("asset") },
  IMAGES: {},
  debate_db: {},
  D1_SESSION_MODE: "off",
};

const BROWSER = { "user-agent": "Mozilla/5.0 (Macintosh) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36" };

function ctxWithWait() {
  const pending: Promise<unknown>[] = [];
  return {
    pending,
    waitUntil: (p: Promise<unknown>) => {
      pending.push(p);
    },
    passThroughOnException: () => {},
  };
}

describe("worker fetch early exits", () => {
  const ctx = { waitUntil: () => {}, passThroughOnException: () => {} };

  it("answers a missing hashed build file with a plain 404", async () => {
    const res = await worker.fetch(new Request("https://debate-ai.com/_next/static/chunks/old.js"), env, ctx);
    expect(res.status).toBe(404);
    expect(res.headers.get("content-type")).toMatch(/text\/plain/);
  });

  it("redirects the eate apex to the canonical host", async () => {
    const res = await worker.fetch(new Request("https://ebate.app/videos?x=1"), env, ctx);
    expect(res.status).toBeGreaterThanOrEqual(300);
    expect(res.headers.get("location")).toMatch(/d\.ebate\.app/);
  });

  it("sends an app-owned /youtube link to YouTube", async () => {
    const res = await worker.fetch(new Request("https://debate-ai.com/youtube?v=dQw4w9WgXcQ"), env, ctx);
    expect([301, 302, 307, 308]).toContain(res.status);
    expect(res.headers.get("location")).toMatch(/youtube\.com/);
  });

  it("folds an old rankings address onto /rank/<format>", async () => {
    const res = await worker.fetch(
      new Request("https://debate-ai.com/coaching/rankings?format=VCX&season=all-time"),
      env,
      ctx,
    );
    expect(res.status).toBe(308);
    expect(res.headers.get("location")).toMatch(/\/rank\/VCX/);
  });

  it("sends College Policy's former /rank/NDT slug to /rank/college-policy", async () => {
    const res = await worker.fetch(new Request("https://debate-ai.com/rank/NDT?season=2015"), env, ctx);
    expect(res.status).toBe(308);
    expect(res.headers.get("location")).toMatch(/\/rank\/college-policy\?season=2015/);
  });

  it("moves an old category path onto its sidebar address", async () => {
    const res = await worker.fetch(new Request("https://debate-ai.com/cards"), env, ctx);
    expect(res.status).toBe(308);
    expect(res.headers.get("location")).toMatch(/\/research\/cards/);
  });
});

describe("worker fetch through the app handler", () => {
  it("hands a browser page request to vinext and returns its body", async () => {
    const ctx = ctxWithWait();
    const res = await worker.fetch(new Request("https://debate-ai.com/videos", { headers: BROWSER }), env, ctx);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("app");
  });

  it("optimizes /_vinext/image through the Images binding", async () => {
    const ctx = ctxWithWait();
    const res = await worker.fetch(new Request("https://debate-ai.com/_vinext/image?url=/logo.png&w=64&q=75"), env, ctx);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("image");
  });

  it("refuses an anonymous scraper on /api", async () => {
    const ctx = ctxWithWait();
    const res = await worker.fetch(
      new Request("https://debate-ai.com/api/cards", { headers: { "user-agent": "curl/8.0" } }),
      env,
      ctx,
    );
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ botBlocked: true });
  });

  it("dispatches /api/mcp in-process", async () => {
    const ctx = ctxWithWait();
    const res = await worker.fetch(new Request("https://debate-ai.com/api/mcp", { method: "POST" }), env, ctx);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("mcp");
  });

  it("answers the guest watch beacon without the app router", async () => {
    const ctx = ctxWithWait();
    const res = await worker.fetch(
      new Request("https://debate-ai.com/api/videos/watch-beacon", { method: "POST", headers: BROWSER }),
      env,
      ctx,
    );
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("beacon");
  });
});

describe("worker scheduled crons", () => {
  async function tick(cron: string) {
    const ctx = ctxWithWait();
    await worker.scheduled({ cron, scheduledTime: Date.now() }, env, ctx);
    await Promise.all(ctx.pending);
  }

  it("runs the daily YouTube scan", async () => {
    await tick("0 6 * * *");
    expect(jobs.runDailyYouTubeScan).toHaveBeenCalled();
  });

  it("rebuilds the Topic Starters index after file-stats backfill", async () => {
    await tick("5 6 * * *");
    expect(jobs.backfillFileStats).toHaveBeenCalled();
    expect(jobs.runDailyTopicStarterIndex).toHaveBeenCalled();
  });

  it("refreshes school and NPDL rankings", async () => {
    await tick("10 6 * * *");
    expect(jobs.runDailySchoolRankingsRefresh).toHaveBeenCalled();
    expect(jobs.runDailyNpdlRankingsRefresh).toHaveBeenCalled();
  });

  it("captures rank baselines and Elo snapshots", async () => {
    await tick("20 6 * * *");
    expect(jobs.runRankBaselineCapture).toHaveBeenCalled();
    expect(jobs.runWeeklyEloSnapshot).toHaveBeenCalled();
  });

  it("refreshes school seasons, the directory, and tournament years", async () => {
    await tick("40 6 * * *");
    expect(jobs.runDailySchoolSeasonsRefresh).toHaveBeenCalled();
    expect(jobs.runDailySchoolDirectoryRefresh).toHaveBeenCalled();
    expect(jobs.runDailyTournamentYearStrip).toHaveBeenCalled();
  });

  it("warms the public Tabroom cache paths", async () => {
    await tick("50 * * * *");
    expect(jobs.handleTabroomRequest).toHaveBeenCalled();
  });

  it("moves card text, fills round flows, invites pairings, and scrapes ranked teams", async () => {
    await tick("30 * * * *");
    await tick("15 * * * *");
    await tick("20 * * * *");
    await tick("45 * * * *");
    expect(jobs.runHourlyCardTextMove).toHaveBeenCalled();
    expect(jobs.runHourlyRoundFlow).toHaveBeenCalled();
    expect(jobs.runHourlyPairingInvites).toHaveBeenCalled();
    expect(jobs.runHourlyRankedScrape).toHaveBeenCalled();
  });

  it("runs the monthly digest, historical Tabroom scrape, Sentry report, and DB backup", async () => {
    const { DIGEST_CRON } = await import("../../lib/digest/schedule");
    await tick(DIGEST_CRON);
    await tick("35 * * * *");
    await tick("0 14 * * *");
    await tick("0 7 * * SUN");
    expect(jobs.runScheduledDigest).toHaveBeenCalled();
    expect(jobs.runTabroomHistoricalScrapeCron).toHaveBeenCalled();
    expect(jobs.runDailySentryReport).toHaveBeenCalled();
    expect(jobs.runWeeklyDbBackup).toHaveBeenCalled();
  });

  it("treats an unknown cron as the weekly YouTube/markets tick", async () => {
    await tick("0 7 * * MON");
    expect(jobs.runWeeklyYouTubeSync).toHaveBeenCalled();
    expect(jobs.purgeOldReuseCheckLogRows).toHaveBeenCalled();
    expect(jobs.maintainCardSearchIndexes).toHaveBeenCalled();
    expect(jobs.openAutoMarkets).toHaveBeenCalled();
    expect(jobs.seedPresetMarkets).toHaveBeenCalled();
  });
});
