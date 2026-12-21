/**
 * @fileoverview Bot check: automation user-agents and verified bots are refused
 * anonymous access to `/api/`, named crawlers may still GET the public video
 * library, and the SQL dump endpoints require a session before anything
 * touches D1.
 */
import { describe, expect, it } from "vite-plus/test";
import { enforceBotCheck, isBotRequest, isPublicVideoLibraryRead } from "@/lib/http/bot-checker";

function request(path: string, headers: Record<string, string> = {}, method = "GET"): Request {
  return new Request(`https://debate-ai.com${path}`, { headers, method });
}

const GOOGLEBOT_UA =
  "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";

const noSession = async (): Promise<string | null> => null;
const userSession = async (): Promise<string | null> => "user_123";

describe("isBotRequest", () => {
  it("flags curl, wget and other automation user-agents", () => {
    expect(isBotRequest(request("/api/search", { "user-agent": "curl/8.1.2" }))).toBe(true);
    expect(isBotRequest(request("/api/search", { "user-agent": "Wget/1.21.4" }))).toBe(true);
    expect(isBotRequest(request("/api/search", { "user-agent": "python-requests/2.31.0" }))).toBe(true);
    expect(isBotRequest(request("/api/search", { "user-agent": "axios/1.6" }))).toBe(true);
    expect(isBotRequest(request("/api/search", { "user-agent": "go-http-client/1.1" }))).toBe(true);
  });

  it("flags verified bots and named crawlers", () => {
    const verifiedBot = request("/api/search", { "user-agent": "Mozilla/5.0 Chrome/120" });
    (verifiedBot as { cf?: { verifiedBotCategory?: string } }).cf = { verifiedBotCategory: "likely_automated" };
    expect(isBotRequest(verifiedBot)).toBe(true);
    expect(isBotRequest(request("/api/search", { "user-agent": GOOGLEBOT_UA }))).toBe(true);
    expect(isBotRequest(request("/api/search", { "user-agent": "semrushbot/7~bl" }))).toBe(true);
  });

  it("lets ordinary browsers through", () => {
    expect(isBotRequest(request("/api/search", { "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120 Safari/537.36" }))).toBe(false);
    expect(isBotRequest(request("/api/search"))).toBe(false);
  });
});

describe("isPublicVideoLibraryRead", () => {
  it("covers the paginated feed and its companion GETs", () => {
    expect(isPublicVideoLibraryRead(request("/api/videos"), "/api/videos")).toBe(true);
    expect(isPublicVideoLibraryRead(request("/api/videos/meta"), "/api/videos/meta")).toBe(true);
    expect(isPublicVideoLibraryRead(request("/api/videos/related"), "/api/videos/related")).toBe(true);
  });

  it("does not cover writes or unrelated APIs", () => {
    expect(isPublicVideoLibraryRead(request("/api/videos/watch-beacon", {}, "POST"), "/api/videos/watch-beacon")).toBe(false);
    expect(isPublicVideoLibraryRead(request("/api/homepage/latest-videos"), "/api/homepage/latest-videos")).toBe(false);
    expect(isPublicVideoLibraryRead(request("/videos"), "/videos")).toBe(false);
  });
});

describe("enforceBotCheck", () => {
  it("never touches non-API traffic", async () => {
    expect(await enforceBotCheck(request("/research/cards", { "user-agent": "curl/8" }), noSession)).toBeNull();
  });

  it("leaves auth, MCP and Stripe webhook paths open", async () => {
    expect(await enforceBotCheck(request("/api/auth/signin", { "user-agent": "curl/8" }), noSession)).toBeNull();
    expect(await enforceBotCheck(request("/api/mcp", { "user-agent": "curl/8" }), noSession)).toBeNull();
    expect(await enforceBotCheck(request("/api/stripe/webhook", { "user-agent": "curl/8" }), noSession)).toBeNull();
  });

  it("blocks an anonymous scraper on a data API route", async () => {
    const res = await enforceBotCheck(request("/api/comments", { "user-agent": "curl/8.1.2" }), noSession);
    expect(res).not.toBeNull();
    expect(res!.status).toBe(403);
    expect(res!.headers.get("X-Bot-Check")).toBe("blocked");
    expect(await res!.json()).toMatchObject({ botBlocked: true, error: expect.any(String) });
  });

  it("lets a scraper through when it carries a session", async () => {
    expect(await enforceBotCheck(request("/api/comments", { "user-agent": "curl/8.1.2" }), userSession)).toBeNull();
  });

  it("lets a browser without a session through on normal API reads", async () => {
    expect(await enforceBotCheck(request("/api/comments"), noSession)).toBeNull();
  });

  it("lets a named crawler GET the public video library without a session", async () => {
    const crawler = { "user-agent": GOOGLEBOT_UA };
    expect(await enforceBotCheck(request("/api/videos?limit=3", crawler), noSession)).toBeNull();
    expect(await enforceBotCheck(request("/api/videos/meta", crawler), noSession)).toBeNull();
    expect(await enforceBotCheck(request("/api/videos/stacks", crawler), noSession)).toBeNull();
  });

  it("lets a Cloudflare-verified bot GET the public video library without a session", async () => {
    const verified = request("/api/videos?limit=3", { "user-agent": "Mozilla/5.0 Chrome/120" });
    (verified as { cf?: { verifiedBotCategory?: string } }).cf = { verifiedBotCategory: "Search Engine Crawler" };
    expect(await enforceBotCheck(verified, noSession)).toBeNull();
  });

  it("still blocks a named crawler on other anonymous API reads", async () => {
    const res = await enforceBotCheck(request("/api/comments", { "user-agent": GOOGLEBOT_UA }), noSession);
    expect(res?.status).toBe(403);
    expect(res?.headers.get("X-Bot-Check")).toBe("blocked");
  });

  it("still blocks a scraper user-agent on the public video library", async () => {
    const res = await enforceBotCheck(request("/api/videos?limit=3", { "user-agent": "curl/8.1.2" }), noSession);
    expect(res?.status).toBe(403);
  });

  it("still blocks a crawler POST under /api/videos", async () => {
    const res = await enforceBotCheck(
      request("/api/videos/watch-beacon", { "user-agent": GOOGLEBOT_UA }, "POST"),
      noSession,
    );
    expect(res?.status).toBe(403);
  });

  it("requires a session for the SQL dump endpoints even from a browser", async () => {
    const res = await enforceBotCheck(request("/api/admin/db-backup/download"), noSession);
    expect(res).not.toBeNull();
    expect(res!.status).toBe(403);
    expect(await res!.json()).toMatchObject({ error: "Database dumps require a signed-in administrator session." });

    const tableExport = await enforceBotCheck(request("/api/admin/table-export/download"), noSession);
    expect(tableExport?.status).toBe(403);
  });

  it("lets a signed-in caller reach the dump endpoints (the route still checks admin)", async () => {
    expect(await enforceBotCheck(request("/api/admin/db-backup/download"), userSession)).toBeNull();
    expect(await enforceBotCheck(request("/api/admin/table-export/download"), userSession)).toBeNull();
  });
});
