/**
 * @fileoverview `/api/admin/site-config`: admins only; GET is the editable
 * report; POST validates changes (full save is covered in site-config-save).
 */
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

let isAdmin = true;
const envValues: Record<string, string> = {};

vi.mock("@/lib/auth/admin", () => ({
  getAdminAccess: async () => ({ isAdmin, email: isAdmin ? "admin@example.com" : "mod@example.com" }),
}));
vi.mock("@/lib/env", () => ({ getEnv: (key: string) => envValues[key] }));
vi.mock("@/lib/admin/site-config-save", async () => {
  const actual = await vi.importActual<typeof import("../site-config-save")>("../site-config-save");
  return {
    ...actual,
    saveSiteConfig: vi.fn(async () => ({ applied: 1, files: ["packages/platform/debate-webview/src/lib/config/site.ts"], env: [] })),
  };
});
vi.mock("@/lib/env-manager/http", async () => {
  const { NextResponse } = await import("next/server");
  return {
    fail: (message: unknown, status: number) => NextResponse.json({ error: String(message) }, { status }),
    forbidden: () => NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    json: (body: unknown, status = 200) => NextResponse.json(body, { status }),
    loadAll: async () => ({ db: {}, config: { cloudflare: {}, github: {} }, cf: null, gh: { token: "t" } }),
    secretsOf: () => [],
    throttle: async () => null,
    adminOnly: async () => (isAdmin ? { email: "admin@example.com" } : null),
  };
});

const route = await import("@/app/api/admin/site-config/route");

describe("/api/admin/site-config", () => {
  beforeEach(() => {
    isAdmin = true;
    for (const key of Object.keys(envValues)) delete envValues[key];
  });

  it("answers 403 to anyone but an admin", async () => {
    isAdmin = false;
    const res = await route.GET();
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "Forbidden" });
  });

  it("returns the editable report uncached, with secrets reported as set", async () => {
    envValues.STRIPE_WEBHOOK_SECRET = "whsec_secret_value";
    const res = await route.GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const text = await res.text();
    expect(text).not.toContain("whsec_secret_value");
    const body = JSON.parse(text);
    expect(body.readOnly).toBe(false);
    expect(body.needsSetup).toBe(false);
    expect(body.parts.map((part: { key: string }) => part.key)).toEqual(["site", "stripe", "api-limits", "rate-limits"]);
    expect(body.parts[0].groups[0].items[0].id).toBe("site.app_name");
  });

  it("POST rejects non-admins and unknown fields", async () => {
    isAdmin = false;
    expect((await route.POST(new Request("http://local/api/admin/site-config", { method: "POST", body: "{}" }))).status).toBe(403);
    isAdmin = true;
    const bad = await route.POST(
      new Request("http://local/api/admin/site-config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ changes: [{ id: "nope", value: "x" }] }),
      }),
    );
    expect(bad.status).toBe(400);
  });

  it("POST accepts a known change", async () => {
    const res = await route.POST(
      new Request("http://local/api/admin/site-config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ changes: [{ id: "site.app_name", value: "Acme" }], rebuild: false }),
      }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ applied: 1 });
  });
});
