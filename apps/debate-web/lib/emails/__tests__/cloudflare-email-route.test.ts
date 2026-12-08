/**
 * @fileoverview `/api/admin/emails/cloudflare`: admin-only debug of the
 * Worker's EMAIL send_email binding and a one-off diagnostic send.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

let isAdmin = true;
const cloudflare = vi.hoisted(() => ({
  context: undefined as undefined | { env: Record<string, unknown> },
}));

vi.mock("@/lib/database/context", () => ({
  getDBFromContext: async () => ({}),
  getCloudflareContext: () => cloudflare.context,
}));
vi.mock("@/lib/auth/admin", () => ({
  getAdminAccess: async () => ({ isAdmin, email: isAdmin ? "admin@example.com" : null }),
}));
vi.mock("@/lib/env", () => ({ getEnv: () => undefined }));

const route = await import("@/app/api/admin/emails/cloudflare/route");
const {
  CLOUDFLARE_EMAIL_BINDING,
  CLOUDFLARE_EMAIL_WORKER_HINT,
  getCloudflareEmailStatus,
  probeCloudflareEmail,
} = await import("../campaign");

const get = () => route.GET();
const post = (body?: unknown) =>
  route.POST(
    new NextRequest("https://d.ebate.app/api/admin/emails/cloudflare", {
      method: "POST",
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    }),
  );

beforeEach(() => {
  isAdmin = true;
  cloudflare.context = undefined;
});

describe("auth", () => {
  it("refuses non-admins before reading the binding", async () => {
    isAdmin = false;
    expect((await get()).status).toBe(403);
    expect((await post({})).status).toBe(403);
  });
});

describe("GET status", () => {
  it("reports a missing binding and a manual onboard step", async () => {
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    const body = await res.json();
    expect(body).toMatchObject({
      binding: { name: CLOUDFLARE_EMAIL_BINDING, status: "missing" },
      from: { address: "support@debate-ai.com", display: "Debate AI <support@debate-ai.com>" },
      ready: false,
      workerHint: CLOUDFLARE_EMAIL_WORKER_HINT,
    });
    expect(body.steps.map((step: { id: string; status: string }) => [step.id, step.status])).toEqual([
      ["onboard-domain", "manual"],
      ["wrangler-binding", "missing"],
      ["redeploy", "missing"],
    ]);
  });

  it("marks the wrangler and redeploy steps done when EMAIL.send is bound", async () => {
    cloudflare.context = { env: { EMAIL: { send: async () => ({ messageId: "x" }) } } };
    const body = await (await get()).json();
    expect(body.binding.status).toBe("bound");
    expect(body.ready).toBe(true);
    expect(body.steps.map((step: { id: string; status: string }) => [step.id, step.status])).toEqual([
      ["onboard-domain", "manual"],
      ["wrangler-binding", "ok"],
      ["redeploy", "ok"],
    ]);
  });
});

describe("POST probe", () => {
  it("refuses when the binding is missing", async () => {
    const res = await post({});
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ error: expect.stringMatching(/EMAIL send_email binding/i) });
  });

  it("sends a diagnostic message to the signed-in admin", async () => {
    const sent: Array<{ to: string; from: string; subject: string }> = [];
    cloudflare.context = {
      env: {
        EMAIL: {
          send: async (message: { to: string; from: string; subject: string }) => {
            sent.push(message);
            return { messageId: "cf-test-1" };
          },
        },
      },
    };
    const res = await post({});
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, to: "admin@example.com", messageId: "cf-test-1" });
    expect(sent).toEqual([
      expect.objectContaining({
        to: "admin@example.com",
        from: "Debate AI <support@debate-ai.com>",
        subject: "[Debate AI] Cloudflare email binding test",
      }),
    ]);
  });

  it("accepts an explicit to address and reports Email Service failures", async () => {
    cloudflare.context = {
      env: {
        EMAIL: {
          send: async () => {
            throw new Error("sender domain is not verified");
          },
        },
      },
    };
    const res = await post({ to: "ops@example.com" });
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: "sender domain is not verified" });
  });
});

describe("helpers", () => {
  it("treats a binding without send() as missing", () => {
    cloudflare.context = { env: { EMAIL: {} } };
    expect(getCloudflareEmailStatus().binding.status).toBe("missing");
  });

  it("probeCloudflareEmail returns the binding-missing error without calling send", async () => {
    const result = await probeCloudflareEmail("a@x.com");
    expect(result).toEqual({
      ok: false,
      error: "This Worker has no EMAIL send_email binding. Declare it in wrangler.jsonc and redeploy.",
    });
  });
});
