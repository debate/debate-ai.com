/**
 * Reconnect policy: backoff grows exponentially up to a ceiling with jitter
 * that never collapses the delay to zero, and the retry loop dials until it
 * gets through, can be stopped mid-wait, and goes quiet after success.
 */

import { describe, expect, it, vi } from "vite-plus/test";
import { BACKOFF_CEILING_MS, backoffMs, retryForever } from "../src/lib/collab/reconnect";

describe("backoffMs", () => {
    it("is half fixed and half jitter, doubling per attempt", () => {
        expect(backoffMs(0, () => 0)).toBe(250);
        expect(backoffMs(0, () => 1)).toBe(500);
        expect(backoffMs(1, () => 0)).toBe(500);
        expect(backoffMs(1, () => 1)).toBe(1000);
        expect(backoffMs(3, () => 0.5)).toBe(3000);
    });

    it("never exceeds the ceiling, however many attempts have failed", () => {
        for (const attempt of [6, 7, 20, 1000]) {
            expect(backoffMs(attempt, () => 1)).toBe(BACKOFF_CEILING_MS);
            expect(backoffMs(attempt, () => 0)).toBe(BACKOFF_CEILING_MS / 2);
        }
    });

    it("never returns a zero delay", () => {
        expect(backoffMs(0, () => 0)).toBeGreaterThan(0);
    });
});

function harness(dial: () => Promise<void>) {
    const timers: { fn: () => void; ms: number; cancelled: boolean }[] = [];
    const schedule = vi.fn((fn: () => void, ms: number) => {
        const timer = { fn, ms, cancelled: false };
        timers.push(timer);
        return () => {
            timer.cancelled = true;
        };
    });
    const dialSpy = vi.fn(dial);
    const stop = retryForever({ dial: dialSpy, schedule, random: () => 0 });
    const fire = async () => {
        const next = timers.find((t) => !t.cancelled && t.fn);
        if (!next) throw new Error("nothing scheduled");
        timers.splice(timers.indexOf(next), 1);
        next.fn();
        await Promise.resolve();
        await Promise.resolve();
    };
    return { timers, schedule, dial: dialSpy, stop, fire };
}

describe("retryForever", () => {
    it("waits before the first dial and backs off after each failure", async () => {
        const h = harness(() => Promise.reject(new Error("down")));
        expect(h.dial).not.toHaveBeenCalled();
        expect(h.schedule.mock.calls.map(([, ms]) => ms)).toEqual([250]);

        await h.fire();
        await h.fire();
        expect(h.dial).toHaveBeenCalledTimes(2);
        expect(h.schedule.mock.calls.map(([, ms]) => ms)).toEqual([250, 500, 1000]);
    });

    it("stops scheduling once a dial succeeds", async () => {
        const h = harness(() => Promise.resolve());
        await h.fire();
        expect(h.dial).toHaveBeenCalledTimes(1);
        expect(h.schedule).toHaveBeenCalledTimes(1);
        expect(h.timers).toHaveLength(0);
    });

    it("cancels the pending delay when stopped", () => {
        const h = harness(() => Promise.resolve());
        h.stop();
        expect(h.timers[0].cancelled).toBe(true);
    });

    it("does not dial or re-arm when stopped while a dial is in flight", async () => {
        let reject!: (error: Error) => void;
        const h = harness(() => new Promise<void>((_, r) => (reject = r)));
        await h.fire();
        h.stop();
        reject(new Error("down"));
        await Promise.resolve();
        await Promise.resolve();
        expect(h.schedule).toHaveBeenCalledTimes(1);
    });

    it("does not dial if the timer fires after stop", () => {
        const h = harness(() => Promise.resolve());
        const pending = h.timers[0];
        h.stop();
        pending.fn();
        expect(h.dial).not.toHaveBeenCalled();
    });
});
