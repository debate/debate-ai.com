import { describe, expect, it, vi } from "vite-plus/test";
import { openSubscriptionDialog, subscribeToSubscriptionDialog } from "../../../src/lib/stripe/subscription-dialog";

describe("subscription dialog bus", () => {
  it("notifies every subscriber when the dialog is opened", () => {
    const a = vi.fn();
    const b = vi.fn();
    const stopA = subscribeToSubscriptionDialog(a);
    const stopB = subscribeToSubscriptionDialog(b);
    openSubscriptionDialog();
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
    stopA();
    stopB();
  });

  it("stops notifying a subscriber after it unsubscribes", () => {
    const kept = vi.fn();
    const dropped = vi.fn();
    const stopKept = subscribeToSubscriptionDialog(kept);
    subscribeToSubscriptionDialog(dropped)();
    openSubscriptionDialog();
    expect(dropped).not.toHaveBeenCalled();
    expect(kept).toHaveBeenCalledTimes(1);
    stopKept();
  });

  it("does nothing with no subscribers", () => {
    expect(() => openSubscriptionDialog()).not.toThrow();
  });
});
