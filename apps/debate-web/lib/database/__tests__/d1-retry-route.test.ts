/**
 * @fileoverview Route integration for D1 timeouts after the pure retry helpers
 * moved into `@debate-ai/webview`.
 */
import { describe, expect, it, vi } from "vite-plus/test";
import { D1TimeoutError, isRetryableD1Error } from "@/lib/database/d1-retry";
import { isTransientRouteError, withRouteErrors } from "@/lib/api/route-errors";

describe("D1 timeouts in routes", () => {
  it("are retryable neither here nor as overload, but answer 503 busy", async () => {
    const timeout = new D1TimeoutError("my files index", 5000);
    expect(isRetryableD1Error(timeout)).toBe(false);
    expect(isTransientRouteError(timeout)).toBe(true);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const res = await withRouteErrors("GET /x", async () => {
      throw timeout;
    })();
    warn.mockRestore();
    expect(res.status).toBe(503);
    expect(res.headers.get("Retry-After")).toBe("5");
    expect(await res.json()).toMatchObject({ busy: true });
  });
});
