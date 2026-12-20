/**
 * @fileoverview Bot check: automation user-agents and verified bots are refused
 * anonymous access to `/api/`, and the SQL dump endpoints require a session
 * before anything touches D1.
 */
import { describe, expect, it } from "vite-plus/test";
import { enforceBotCheck, isBotRequest } from "@/lib/http/bot-checker";

function request(path: string, headers: Record<string, string> = {}): Request {
  return new Request(`https://debate-ai.com${path}`, { headers });
}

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
    expect(isBotRequest(request("/api/search", { "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" }))).toBe(true);
    expect(isBotRequest(request("/api/search", { "user-agent": "semrushbot/7~bl" }))).toBe(true);
  });

  it("lets ordinary browsers through", () => {
    expect(isBotRequest(request("/api/search", { "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120 Safari/537.36" }))).toBe(false);
    expect(isBotRequest(request("/api/search"))).toBe(false);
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
