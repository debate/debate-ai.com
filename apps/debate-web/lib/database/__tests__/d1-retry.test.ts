import { afterEach, describe, expect, it, vi } from "vitest";
import { backoffDelayMs, D1TimeoutError, isRetryableD1Error, withD1Retry, withD1Timeout } from "../d1-retry";
import { isTransientRouteError, withRouteErrors } from "@/lib/api/route-errors";

const overloaded = () => new Error("D1_ERROR: D1 DB is overloaded. Too many resources consumed within a 10 second window.");

afterEach(() => {
  vi.useRealTimers();
});

describe("withD1Retry", () => {
  it("retries an overloaded D1 and returns the later answer", async () => {
    const op = vi.fn().mockRejectedValueOnce(overloaded()).mockResolvedValueOnce("rows");
    await expect(withD1Retry(op, { random: () => 0 })).resolves.toBe("rows");
    expect(op).toHaveBeenCalledTimes(2);
  });

  it("finds the overload in a Drizzle-style cause chain", async () => {
    const wrapped = new Error('Failed query: select "id" from "documents"', { cause: overloaded() });
    const op = vi.fn().mockRejectedValueOnce(wrapped).mockResolvedValueOnce(1);
    await expect(withD1Retry(op, { random: () => 0 })).resolves.toBe(1);
  });

  it("gives up after `attempts` and throws the last error", async () => {
    const op = vi.fn().mockRejectedValue(overloaded());
    await expect(withD1Retry(op, { attempts: 3, random: () => 0 })).rejects.toThrow(/overloaded/);
    expect(op).toHaveBeenCalledTimes(3);
  });

  it("throws any other error at once", async () => {
    const op = vi.fn().mockRejectedValue(new Error("no such table: documents"));
    await expect(withD1Retry(op)).rejects.toThrow("no such table");
    expect(op).toHaveBeenCalledTimes(1);
  });

  it("turns a stuck statement into a D1TimeoutError and does not resend it", async () => {
    vi.useFakeTimers();
    const op = vi.fn(() => new Promise<never>(() => {}));
    const result = withD1Retry(op, { timeoutMs: 1000, deadlineMs: 5000 });
    const assertion = expect(result).rejects.toBeInstanceOf(D1TimeoutError);
    await vi.advanceTimersByTimeAsync(1000);
    await assertion;
    expect(op).toHaveBeenCalledTimes(1);
  });

  it("starts no retry that would end past the deadline", async () => {
    const op = vi.fn().mockRejectedValue(overloaded());
    // The jittered pause (≈ the cap) would overrun a 50 ms deadline.
    await expect(withD1Retry(op, { attempts: 5, baseDelayMs: 1000, deadlineMs: 50, random: () => 0.99 })).rejects.toThrow(
      /overloaded/,
    );
    expect(op).toHaveBeenCalledTimes(1);
  });
});

describe("backoffDelayMs", () => {
  it("is a full-jitter pause under a doubling, capped ceiling", () => {
    expect(backoffDelayMs(1, 200, 1500, () => 0)).toBe(0);
    expect(backoffDelayMs(1, 200, 1500, () => 0.5)).toBe(100);
    expect(backoffDelayMs(3, 200, 1500, () => 0.999)).toBe(799);
    expect(backoffDelayMs(10, 200, 1500, () => 0.999)).toBeLessThan(1500);
  });
});

describe("withD1Timeout", () => {
  it("passes a prompt answer through", async () => {
    await expect(withD1Timeout(Promise.resolve(3), 1000)).resolves.toBe(3);
  });
});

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
