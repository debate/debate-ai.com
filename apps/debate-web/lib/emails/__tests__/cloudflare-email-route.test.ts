/**
 * @fileoverview `/api/admin/emails/cloudflare`: admin-only debug of the
 * Worker's EMAIL send_email binding and a one-off diagnostic send.
 */

import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { NextRequest } from "next/server";

let isAdmin = true;
const cloudflare = vi.hoisted(() => ({
  context: undefined as undefined | { env: Record<string, unknown> },
}));

vi.mock("@/lib/database/context", () => ({
  getDBFromContext: async () => ({}),
  getCorpusDBFromContext: async () => ({}),
  getCloudflareContext: () => cloudflare.context,
}));
vi.mock("@/lib/auth/admin", () => ({
  getAdminAccess: async () => ({ isAdmin, email: isAdmin ? "admin@example.com" : null }),
}));
vi.mock("@/lib/env", () => ({ getEnv: () => undefined }));

const route = await import("@/app/api/admin/emails/cloudflare/route");
const {
  CLOUDFLARE_EMAIL_BINDING,
  CLOUDFLARE_EMAIL_BINDING_MISSING,
  CLOUDFLARE_EMAIL_DASHBOARD,
  CLOUDFLARE_EMAIL_WORKER_HINT,
  classifyCloudflareEmailError,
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
  it("reports a missing binding and walks each setup step", async () => {
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    const body = await res.json();
    expect(body).toMatchObject({
      binding: {
        name: CLOUDFLARE_EMAIL_BINDING,
        status: "missing",
        hasSend: false,
        contextPresent: false,
      },
      from: {
        address: "support@debate-ai.com",
        display: "Debate AI <support@debate-ai.com>",
        domain: "debate-ai.com",
      },
      ready: false,
      workerHint: CLOUDFLARE_EMAIL_WORKER_HINT,
      dashboard: CLOUDFLARE_EMAIL_DASHBOARD,
    });
    expect(body.steps.map((step: { id: string; status: string }) => [step.id, step.status])).toEqual([
      ["worker-context", "missing"],
      ["binding-present", "missing"],
      ["binding-send", "missing"],
      ["from-address", "ok"],
      ["onboard-domain", "manual"],
      ["test-send", "missing"],
    ]);
    expect(body.steps.find((step: { id: string }) => step.id === "binding-present").detail).toContain(
      "EMAIL send_email binding",
    );
  });

  it("marks binding steps done when EMAIL.send is bound", async () => {
    cloudflare.context = { env: { EMAIL: { send: async () => ({ messageId: "x" }) } } };
    const body = await (await get()).json();
    expect(body.binding).toMatchObject({ status: "bound", hasSend: true, contextPresent: true });
    expect(body.ready).toBe(true);
    expect(body.steps.map((step: { id: string; status: string }) => [step.id, step.status])).toEqual([
      ["worker-context", "ok"],
      ["binding-present", "ok"],
      ["binding-send", "ok"],
      ["from-address", "ok"],
      ["onboard-domain", "manual"],
      ["test-send", "unknown"],
    ]);
  });

  it("flags an EMAIL value without send() as invalid", async () => {
    cloudflare.context = { env: { EMAIL: {} } };
    const body = await (await get()).json();
    expect(body.binding.status).toBe("invalid");
    expect(body.ready).toBe(false);
    expect(body.steps.find((step: { id: string }) => step.id === "binding-send").status).toBe("failed");
  });
});

describe("POST probe", () => {
  it("refuses when the binding is missing and returns a fix + steps", async () => {
    const res = await post({});
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({
      error: CLOUDFLARE_EMAIL_BINDING_MISSING,
      kind: "binding-missing",
      fix: expect.stringMatching(/wrangler\.jsonc/i),
      steps: expect.any(Array),
    });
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
    const body = await res.json();
    expect(body).toMatchObject({ ok: true, to: "admin@example.com", messageId: "cf-test-1" });
    expect(body.steps.map((step: { id: string; status: string }) => [step.id, step.status])).toEqual([
      ["worker-context", "ok"],
      ["binding-present", "ok"],
      ["binding-send", "ok"],
      ["from-address", "ok"],
      ["onboard-domain", "ok"],
      ["test-send", "ok"],
    ]);
    expect(sent).toEqual([
      expect.objectContaining({
        to: "admin@example.com",
        from: "Debate AI <support@debate-ai.com>",
        subject: "[Debate AI] Cloudflare email binding test",
      }),
    ]);
  });

  it("accepts an explicit to address and classifies Email Service failures", async () => {
    cloudflare.context = {
      env: {
        EMAIL: {
          send: async () => {
            const err = new Error("sender domain is not verified") as Error & { code?: string };
            err.code = "E_SENDER_DOMAIN_NOT_AVAILABLE";
            throw err;
          },
        },
      },
    };
    const res = await post({ to: "ops@example.com" });
    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({
      error: "sender domain is not verified",
      kind: "domain-not-onboarded",
      code: "E_SENDER_DOMAIN_NOT_AVAILABLE",
      fix: expect.stringMatching(/Onboard domain/i),
      docsUrl: CLOUDFLARE_EMAIL_DASHBOARD.emailSending,
    });
  });
});

describe("helpers", () => {
  it("treats a binding without send() as missing for getCloudflareEmailBinding", () => {
    cloudflare.context = { env: { EMAIL: {} } };
    expect(getCloudflareEmailStatus().binding.status).toBe("invalid");
  });

  it("probeCloudflareEmail returns the binding-missing error without calling send", async () => {
    const result = await probeCloudflareEmail("a@x.com");
    expect(result).toMatchObject({
      ok: false,
      error: CLOUDFLARE_EMAIL_BINDING_MISSING,
      kind: "binding-missing",
    });
  });

  it("classifyCloudflareEmailError maps recipient plan restrictions", () => {
    const err = new Error("plan") as Error & { code?: string };
    err.code = "E_RECIPIENT_PLAN_RESTRICTED";
    expect(classifyCloudflareEmailError(err)).toMatchObject({
      kind: "plan-restricted",
      docsUrl: CLOUDFLARE_EMAIL_DASHBOARD.destinationAddresses,
    });
  });
});
