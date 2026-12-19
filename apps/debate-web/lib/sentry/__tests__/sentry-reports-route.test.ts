/**
 * @fileoverview Admin GET /api/admin/sentry-reports — serves Markdown from R2.
 */

import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const getAdminAccess = vi.fn();
const getSentryReportBucket = vi.fn();

vi.mock("@/lib/auth/admin", () => ({
  getAdminAccess: () => getAdminAccess(),
}));
vi.mock("@/lib/sentry/daily-report", async () => {
  const actual = await vi.importActual<typeof import("../daily-report")>("../daily-report");
  return {
    ...actual,
    getSentryReportBucket: () => getSentryReportBucket(),
  };
});

const { GET } = await import("@/app/api/admin/sentry-reports/route");

beforeEach(() => {
  getAdminAccess.mockReset();
  getSentryReportBucket.mockReset();
  getAdminAccess.mockResolvedValue({ isAdmin: true });
});

describe("GET /api/admin/sentry-reports", () => {
  it("forbids non-admins", async () => {
    getAdminAccess.mockResolvedValue({ isAdmin: false });
    const res = await GET(new Request("https://debate-ai.com/api/admin/sentry-reports"));
    expect(res.status).toBe(403);
  });

  it("returns the latest Markdown report", async () => {
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode("# Sentry daily report\n"));
        controller.close();
      },
    });
    getSentryReportBucket.mockReturnValue({
      put: vi.fn(),
      get: vi.fn(async () => ({
        body,
        size: 22,
        httpMetadata: { contentType: "text/markdown; charset=utf-8" },
      })),
    });
    const res = await GET(new Request("https://debate-ai.com/api/admin/sentry-reports"));
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain("text/markdown");
    expect(await res.text()).toContain("Sentry daily report");
  });

  it("rejects keys outside sentry-reports/", async () => {
    getSentryReportBucket.mockReturnValue({ put: vi.fn(), get: vi.fn() });
    const res = await GET(
      new Request("https://debate-ai.com/api/admin/sentry-reports?key=db-backups/x.sql.gz"),
    );
    expect(res.status).toBe(400);
  });
});
