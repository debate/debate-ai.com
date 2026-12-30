import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { buildReviewLogSection, openReviewLogHistory } from "../src/editor/learn-review-log-ui";
import { LearnStore } from "../src/editor/learn-store";
import type { LearnReviewLogSync } from "../src/editor/learn-review-log-sync";
import { popOverlay, pushOverlay } from "../src/editor/overlay-stack";

const TODAY = "2026-03-14";

describe("review log section extras", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("truncates a long card front and labels an entry whose card was deleted", () => {
    const store = new LearnStore();
    store.upsertCard({ id: "c1", type: "qa", front: "y".repeat(100), back: "b" }, TODAY);
    store.grade("c1", "forgot", TODAY, `${TODAY}T12:00:00.000Z`);
    store.adoptLogEntries([{ cardId: "gone", at: `${TODAY}T13:00:00.000Z`, grade: "remembered", intervalBefore: 1, intervalAfter: 2 }]);
    let initDone: () => void = () => {};
    const sync = {
      isSynced: () => true,
      init: () => new Promise<void>((r) => (initDone = r)),
    } as unknown as LearnReviewLogSync;
    const { element, destroy } = buildReviewLogSection({ store, sync });
    const labels = [...element.querySelectorAll(".pmd-review-log-card")].map((n) => n.textContent);
    expect(labels).toEqual(["(deleted card)", `${"y".repeat(80)}…`]);
    expect(element.querySelector(".pmd-review-log-sync-status")!.textContent).toBe("Synced to your account");
    expect(element.querySelector(".pmd-review-log-grade--forgot")!.textContent).toBe("Forgot");
    destroy();
    initDone();
  });
});

describe("openReviewLogHistory", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 401 })) as unknown as typeof fetch);
  });
  afterEach(() => {
    document.body.innerHTML = "";
    vi.unstubAllGlobals();
  });

  it("opens once and closes with the button, a backdrop click and Escape", () => {
    openReviewLogHistory();
    openReviewLogHistory();
    expect(document.querySelectorAll(".pmd-review-log-overlay")).toHaveLength(1);

    document.querySelector<HTMLButtonElement>(".pmd-review-log-close")!.click();
    expect(document.querySelector(".pmd-review-log-overlay")).toBeNull();

    openReviewLogHistory();
    document.querySelector(".pmd-review-log-dialog")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(document.querySelector(".pmd-review-log-overlay")).not.toBeNull();
    document.querySelector(".pmd-review-log-overlay")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(document.querySelector(".pmd-review-log-overlay")).toBeNull();

    openReviewLogHistory();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "x", bubbles: true }));
    expect(document.querySelector(".pmd-review-log-overlay")).not.toBeNull();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(document.querySelector(".pmd-review-log-overlay")).toBeNull();
  });

  it("ignores Escape while another overlay is on top", () => {
    openReviewLogHistory();
    const token = pushOverlay();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(document.querySelector(".pmd-review-log-overlay")).not.toBeNull();
    popOverlay(token);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(document.querySelector(".pmd-review-log-overlay")).toBeNull();
  });
});
