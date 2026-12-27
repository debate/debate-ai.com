/**
 * @fileoverview Reading `/api/stripe/subscription`: one retry of a busy
 * answer, after its `Retry-After`, and `null` (never a free plan) on failure.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { loadSubscriptionInfo } from "../../../src/lib/stripe/subscription-info";

const fetchMock = vi.fn();
const busy = (retryAfter?: string) =>
  new Response(JSON.stringify({ busy: true }), { status: 503, headers: retryAfter ? { "Retry-After": retryAfter } : {} });
const ok = () => new Response(JSON.stringify({ subscription: null, plans: [], tier: "pro-vip" }));

beforeEach(() => {
  vi.useFakeTimers();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("loadSubscriptionInfo", () => {
  it("asks a busy server once more after its Retry-After", async () => {
    fetchMock.mockResolvedValueOnce(busy("2")).mockResolvedValueOnce(ok());
    const result = loadSubscriptionInfo();
    await vi.advanceTimersByTimeAsync(1_999);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(await result).toMatchObject({ tier: "pro-vip" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each([["600"], ["Wed, 21 Oct 2026 07:28:00 GMT"], [undefined]])(
    "never waits more than five seconds (Retry-After: %s)",
    async (retryAfter) => {
      fetchMock.mockResolvedValueOnce(busy(retryAfter)).mockResolvedValueOnce(ok());
      const result = loadSubscriptionInfo();
      await vi.advanceTimersByTimeAsync(5_000);
      expect(await result).toMatchObject({ tier: "pro-vip" });
    },
  );

  it("gives up after a second busy answer", async () => {
    fetchMock.mockImplementation(async () => busy("1"));
    const result = loadSubscriptionInfo();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(await result).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not retry other errors, and survives a body that isn't JSON", async () => {
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 500 }));
    expect(await loadSubscriptionInfo()).toBeNull();
    fetchMock.mockResolvedValueOnce(new Response("<html>"));
    expect(await loadSubscriptionInfo()).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
