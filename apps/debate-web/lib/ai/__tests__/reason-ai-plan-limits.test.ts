/**
 * @fileoverview `/api/reason-ai`'s plan limits against in-memory SQLite: the
 * plan's token cap, its daily limit, and a plan that can't be read, which is
 * served up to the free limit and then asked to try again, not to upgrade.
 */
import { drizzle } from "drizzle-orm/libsql";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import * as schema from "@/lib/database/schema";
import { freshSchemaClient } from "@/lib/database/__tests__/schema-sql";
import { utcDay } from "@/lib/stripe/usage";
import { limitsFor } from "@debate-ai/webview/lib/stripe/limits";

let db: ReturnType<typeof drizzle<typeof schema>>;
const chat = vi.hoisted(() => vi.fn());

vi.mock("@/lib/auth", () => ({ getAuth: async () => ({ api: { getSession: async () => ({ user: { id: "pro" } }) } }) }));
vi.mock("@/lib/database/context", () => ({ getCloudflareContext: () => null, getDBFromContext: async () => db }));
vi.mock("@/lib/env", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/env")>()),
  getEnv: (name: string) => (name === "ANTHROPIC_API_KEY" ? "sk-ant-shared" : undefined),
}));
vi.mock("@/lib/ai/write-language-chat", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai/write-language-chat")>()),
  writeLanguageChat: chat,
}));

const { POST } = await import("@/app/api/reason-ai/route");

const FREE = limitsFor("free");
const PRO = limitsFor("pro-vip");

const ask = () =>
  POST(
    new Request("https://debate-ai.com/api/reason-ai", {
      method: "POST",
      body: JSON.stringify({ messages: [{ role: "user", content: "Hi" }], maxTokens: 16_000 }),
    }),
  );

const setUsed = (count: number) =>
  db.insert(schema.usageCounters).values({ subject: "pro", metric: "llmRequests", day: utcDay(), count });

async function breakSubscriptions() {
  await db.$client.execute("DROP TABLE stripe_subscriptions");
  await db.$client.execute("CREATE TABLE stripe_subscriptions (unrelated text)");
}

beforeEach(async () => {
  db = drizzle(await freshSchemaClient(), { schema });
  const now = new Date();
  await db.insert(schema.user).values({ id: "pro", name: "Pro", email: "pro@example.com", createdAt: now, updatedAt: now });
  await db.insert(schema.stripeSubscriptions).values({ subscriptionId: "s", userId: "pro", plan: "pro-vip", status: "active" });
  chat.mockReset().mockResolvedValue({ text: "Hello", stopReason: "end_turn" });
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("/api/reason-ai plan limits", () => {
  it("serves a subscriber past the free limit at their plan's token cap", async () => {
    await setUsed(FREE.llmRequestsPerDay!);
    expect((await ask()).status).toBe(200);
    expect(chat.mock.calls[0][0].maxTokens).toBe(PRO.llmMaxTokens);
  });

  it("answers the plan-limit 429 once the plan's own limit is used up", async () => {
    await setUsed(PRO.llmRequestsPerDay!);
    const res = await ask();
    expect(res.status).toBe(429);
    expect(res.headers.get("x-plan-limit")).toBe("llmRequests");
    expect(await res.json()).toMatchObject({ limit: PRO.llmRequestsPerDay, tier: "pro-vip" });
    expect(chat).not.toHaveBeenCalled();
  });

  it("still answers within the free limit when the plan can't be read", async () => {
    await breakSubscriptions();
    expect((await ask()).status).toBe(200);
    expect(chat.mock.calls[0][0].maxTokens).toBe(FREE.llmMaxTokens);
  });

  it("answers busy, not a plan limit, past the free limit when the plan can't be read", async () => {
    await breakSubscriptions();
    await setUsed(FREE.llmRequestsPerDay!);
    const res = await ask();
    expect(res.status).toBe(503);
    expect(res.headers.get("x-plan-limit")).toBeNull();
    expect(res.headers.get("Retry-After")).toBe("5");
    expect(await res.json()).toMatchObject({ busy: true });
    expect(chat).not.toHaveBeenCalled();
  });
});
