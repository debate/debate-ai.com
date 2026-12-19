/**
 * @fileoverview Per-user Tabroom login store + status against an in-memory
 * SQLite database. Passwords are sealed; status never returns them.
 */

import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

let db: ReturnType<typeof drizzle>;
const env: Record<string, string | undefined> = {};

vi.mock("@/lib/env", () => ({ getEnv: (key: string) => env[key] }));

const {
  clearUserTabroomLogin,
  resetUserTabroomLoginsTable,
  resolveUserTabroomToken,
  saveAndSignInUserTabroom,
  userTabroomLoginStatus,
} = await import("../index");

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
    return new Response(JSON.stringify({ token: `$6$user${logins}` }), {
      status: 200,
      headers: { "set-cookie": `TabroomToken=%246%24user${logins}; Path=/; HttpOnly` },
    });
  }
  return new Response("{}", { status: 404 });
});

describe("user-tabroom-login", () => {
  beforeEach(() => {
    db = drizzle(createClient({ url: ":memory:" }));
    acceptPassword = "right";
    logins = 0;
    for (const key of Object.keys(env)) delete env[key];
    env.SERVICE_LOGINS_SECRET = "user-tabroom-test-secret";
    resetUserTabroomLoginsTable();
    upstream.mockClear();
    vi.stubGlobal("fetch", upstream);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("saves credentials encrypted and returns status without the password", async () => {
    const { status, error } = await saveAndSignInUserTabroom(
      db as never,
      "u1",
      { email: "judge@example.com", password: "right" },
      upstream as never,
    );
    expect(error).toBeNull();
    expect(status).toMatchObject({
      configured: true,
      connected: true,
      email: "judge@example.com",
      lastError: null,
    });

    const text = JSON.stringify(status);
    expect(text).not.toContain("right");
    expect(text).not.toContain("user1");

    const [row] = (await db.all(
      sql`SELECT password_enc AS p, token_enc AS t FROM user_tabroom_logins WHERE user_id = 'u1'`,
    )) as { p: string; t: string }[];
    expect(row.p).toMatch(/^v1\./);
    expect(row.p).not.toContain("right");
    expect(row.t).not.toContain("user1");
  });

  it("reports a refused login and keeps the password configured", async () => {
    const { status, error } = await saveAndSignInUserTabroom(
      db as never,
      "u1",
      { email: "judge@example.com", password: "wrong" },
      upstream as never,
    );
    expect(error).toMatch(/refused/);
    expect(status).toMatchObject({ configured: true, connected: false, email: "judge@example.com" });
    expect(status.lastError).toMatch(/refused/);
  });

  it("resolves a cached token without logging in again", async () => {
    await saveAndSignInUserTabroom(db as never, "u1", { email: "judge@example.com", password: "right" }, upstream as never);
    expect(logins).toBe(1);
    const token = await resolveUserTabroomToken(db as never, "u1", upstream as never);
    expect(token).toMatch(/user1/);
    expect(logins).toBe(1);
  });

  it("clears the login", async () => {
    await saveAndSignInUserTabroom(db as never, "u1", { email: "judge@example.com", password: "right" }, upstream as never);
    const status = await clearUserTabroomLogin(db as never, "u1");
    expect(status).toMatchObject({ configured: false, email: null, connected: false });
    expect(await resolveUserTabroomToken(db as never, "u1", upstream as never)).toBeNull();
    expect(await userTabroomLoginStatus(db as never, "u1")).toMatchObject({ configured: false });
  });
});
