/**
 * @fileoverview `/api/admin/site-config`: admins only, read-only (GET is the
 * only method), and never returns a secret's value.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

let isAdmin = true;
const envValues: Record<string, string> = {};

vi.mock("@/lib/auth/admin", () => ({
  getAdminAccess: async () => ({ isAdmin, email: isAdmin ? "admin@example.com" : "mod@example.com" }),
}));
vi.mock("@/lib/env", () => ({ getEnv: (key: string) => envValues[key] }));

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

  it("returns the read-only report uncached, with secrets reported as set", async () => {
    envValues.STRIPE_WEBHOOK_SECRET = "whsec_secret_value";
    const res = await route.GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const text = await res.text();
    expect(text).not.toContain("whsec_secret_value");
    const body = JSON.parse(text);
    expect(body.readOnly).toBe(true);
    expect(body.parts.map((part: { key: string }) => part.key)).toEqual(["site", "stripe", "api-limits", "rate-limits"]);
  });

  it("has no write handlers", () => {
    expect(Object.keys(route).filter((name) => ["POST", "PUT", "PATCH", "DELETE"].includes(name))).toEqual([]);
  });
});
