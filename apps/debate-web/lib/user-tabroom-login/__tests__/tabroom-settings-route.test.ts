/**
 * @fileoverview `/api/settings/tabroom` against a real SQLite database, with
 * Tabroom login stubbed. Responses never carry the password or session token.
 */

import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

let db: ReturnType<typeof drizzle>;
let session: { user: { id: string; email: string; name: string } } | null = {
  user: { id: "u1", email: "judge@example.com", name: "Jo" },
};
const env: Record<string, string | undefined> = {};

vi.mock("@/lib/database/context", () => ({
  getDBFromContext: async () => db,
  getCorpusDBFromContext: async () => db,
  getCloudflareContext: () => undefined,
}));
vi.mock("@/lib/auth/session", () => ({ getSessionOrUnavailable: async () => session }));
vi.mock("@/lib/env", () => ({ getEnv: (key: string) => env[key] }));

const route = await import("@/app/api/settings/tabroom/route");
const { resetUserTabroomLoginsTable } = await import("../store");

let acceptPassword = "right";
let logins = 0;
const upstream = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
  const url = String(input);
  if (url === "https://api.tabroom.com/v1/auth/login") {
    const body = JSON.parse(String(init?.body));
    if (body.password !== acceptPassword) {
      return new Response(JSON.stringify({ title: "Invalid Credentials" }), { status: 401 });
    }
    logins++;
    return new Response(JSON.stringify({ token: `$6$session${logins}` }), {
      status: 200,
      headers: { "set-cookie": `TabroomToken=%246%24session${logins}; Path=/; HttpOnly` },
    });
  }
  return new Response("{}", { status: 404 });
});

const post = (body: unknown) =>
  route.POST(new Request("https://d.ebate.app/api/settings/tabroom", { method: "POST", body: JSON.stringify(body) }));

describe("/api/settings/tabroom", () => {
  beforeEach(() => {
    db = drizzle(createClient({ url: ":memory:" }));
    session = { user: { id: "u1", email: "judge@example.com", name: "Jo" } };
    acceptPassword = "right";
    logins = 0;
    for (const key of Object.keys(env)) delete env[key];
    env.SERVICE_LOGINS_SECRET = "test-secret";
    resetUserTabroomLoginsTable();
    upstream.mockClear();
    vi.stubGlobal("fetch", upstream);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("requires sign-in", async () => {
    session = null;
    expect((await route.GET()).status).toBe(401);
    expect((await post({ email: "a@b.c", password: "p" })).status).toBe(401);
    expect((await route.DELETE()).status).toBe(401);
  });

  it("saves a login, signs in, and never returns the password", async () => {
    const res = await post({ email: "Judge@Example.com", password: "right" });
    const text = await res.text();
    expect(res.status).toBe(200);
    expect(text).not.toContain("right");
    expect(text).not.toContain("session1");
    expect(JSON.parse(text).status).toMatchObject({
      configured: true,
      connected: true,
      email: "judge@example.com",
    });

    const [row] = (await db.all(sql`SELECT password_enc AS p FROM user_tabroom_logins WHERE user_id = 'u1'`)) as {
      p: string;
    }[];
    expect(row.p).toMatch(/^v1\./);
    expect(row.p).not.toContain("right");

    const listed = await (await route.GET()).text();
    expect(listed).not.toContain("right");
    expect(JSON.parse(listed).status.email).toBe("judge@example.com");
  });

  it("forgets a login on DELETE", async () => {
    await post({ email: "judge@example.com", password: "right" });
    const res = await route.DELETE();
    expect(res.status).toBe(200);
    expect((await res.json()).status).toMatchObject({ configured: false, email: null });
  });

  it("rejects a blank email or password", async () => {
    expect((await post({ email: "", password: "right" })).status).toBe(400);
    expect((await post({ email: "judge@example.com", password: "" })).status).toBe(400);
  });
});
