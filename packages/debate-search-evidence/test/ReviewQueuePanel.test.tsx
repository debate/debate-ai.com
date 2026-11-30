// @vitest-environment jsdom
/**
 * @fileoverview `ReviewQueuePanel`: starting a review, the draft -> in_review
 * -> approved -> published lifecycle, reviewer-permission gating (tier and
 * self-review), comment threads with blocking comments, the aging badge,
 * workload table, signed-in prefills and cross-tab storage refresh. Runs
 * against the real localStorage-backed `state/peerReviews`.
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createElement } from "react";

import { ReviewQueuePanel } from "../src/panels/ReviewQueuePanel";
import type { AttributedContribution } from "../src/lib/contribution-leaderboard";
import type { CardReview } from "../src/lib/peer-review";
import { saveContribution } from "../src/state/contributions";
import { getPeerReview, listPeerReviews, savePeerReview } from "../src/state/peerReviews";
import { buttonByText, click, flush, mount, type } from "./helpers/mount";
import type { Mounted } from "./helpers/mount";

let view: Mounted;
const $ = (id: string) => view.container.querySelector<HTMLInputElement | HTMLTextAreaElement>(`#${id}`)!;
const text = () => view.container.textContent ?? "";
const btn = (label: string, scope: ParentNode = view.container) => buttonByText(label, scope)!;
const DAY = 24 * 60 * 60 * 1000;

function makeVeteran(id: string) {
  for (let i = 0; i < 15; i++) {
    const c: AttributedContribution = {
      id: `${id}-${i}`,
      contributorId: id,
      kind: "summary",
      likes: 2,
      saves: 1,
      qualitySignals: [0.9, 0.95],
      reviewerEndorsements: [{ reviewerWeight: 1 }, { reviewerWeight: 0.9 }],
    };
    saveContribution(c);
  }
}

function seed(review: Partial<CardReview> & { cardId: string }) {
  savePeerReview({ status: "draft", comments: [], statusChangedAt: Date.now(), ...review });
}

beforeEach(() => localStorage.clear());
afterEach(async () => {
  await view?.unmount();
  localStorage.clear();
});

describe("ReviewQueuePanel", () => {
  it("shows an empty state and requires a card id to start a review", async () => {
    view = await mount(createElement(ReviewQueuePanel));
    expect(text()).toContain("No cards in review yet.");
    expect(text()).not.toContain("Reviewer workload");
    await click(btn("Start review"));
    expect(text()).toContain("Card ID is required.");
    expect(listPeerReviews()).toEqual([]);
  });

  it("starts a review with a trimmed author and clears the form", async () => {
    view = await mount(createElement(ReviewQueuePanel));
    await type($("review-new-card-id"), "  card-9 ");
    await type($("review-new-author-id"), " alice ");
    await click(btn("Start review"));
    expect(getPeerReview("card-9")).toMatchObject({ status: "draft", authorId: "alice" });
    expect(text()).toContain("card-9");
    expect(text()).toContain("by alice");
    expect(text()).toContain("Draft");
    expect($("review-new-card-id").value).toBe("");
    expect(text()).not.toContain("Card ID is required.");
  });

  it("submits a draft for review and shows the pending-today badge", async () => {
    seed({ cardId: "c1" });
    view = await mount(createElement(ReviewQueuePanel));
    await click(btn("Submit for review"));
    expect(getPeerReview("c1")!.status).toBe("in_review");
    expect(text()).toContain("In review");
    expect(text()).toContain("pending today");
  });

  it("labels aging reviews as 1 day or stale", async () => {
    seed({ cardId: "a", status: "in_review", statusChangedAt: Date.now() - DAY - 1000 });
    seed({ cardId: "b", status: "in_review", statusChangedAt: Date.now() - 5 * DAY });
    view = await mount(createElement(ReviewQueuePanel));
    expect(text()).toContain("pending 1 day");
    expect(text()).toContain("pending 5 days");
    const stale = view.container.querySelector('[title*="staleness threshold"]');
    expect(stale?.textContent).toBe("pending 5 days");
  });

  it("requests changes, then resubmits", async () => {
    seed({ cardId: "c1", status: "in_review" });
    view = await mount(createElement(ReviewQueuePanel));
    await click(btn("Request changes"));
    expect(getPeerReview("c1")!.status).toBe("changes_requested");
    await click(btn("Resubmit"));
    expect(getPeerReview("c1")!.status).toBe("in_review");
  });

  it("asks for a reviewer id before any gated action", async () => {
    seed({ cardId: "c1", status: "in_review" });
    view = await mount(createElement(ReviewQueuePanel));
    await click(btn("Approve"));
    expect(text()).toContain("Enter your reviewer ID above");
    expect(getPeerReview("c1")!.status).toBe("in_review");
  });

  it("blocks a reviewer below the required tier", async () => {
    seed({ cardId: "c1", status: "in_review" });
    view = await mount(createElement(ReviewQueuePanel));
    await type($("review-acting-reviewer-id"), "newbie");
    await click(btn("Approve"));
    expect(getPeerReview("c1")!.status).toBe("in_review");
    expect(view.container.querySelector("p.text-xs.text-destructive")?.textContent).toMatch(/veteran|permission|tier/i);
  });

  it("blocks self-review even for a veteran", async () => {
    makeVeteran("vet");
    seed({ cardId: "c1", status: "in_review", authorId: "vet" });
    view = await mount(createElement(ReviewQueuePanel));
    await type($("review-acting-reviewer-id"), "vet");
    await click(btn("Approve"));
    expect(getPeerReview("c1")!.status).toBe("in_review");
    expect(view.container.querySelector("p.text-xs.text-destructive")).not.toBeNull();
  });

  it("lets a veteran approve then publish", async () => {
    makeVeteran("vet");
    seed({ cardId: "c1", status: "in_review", authorId: "alice" });
    view = await mount(createElement(ReviewQueuePanel));
    await type($("review-acting-reviewer-id"), " vet ");
    await click(btn("Approve"));
    expect(getPeerReview("c1")!.status).toBe("approved");
    await click(btn("Publish"));
    expect(getPeerReview("c1")!.status).toBe("published");
    expect(text()).toContain("Published");
    expect(buttonByText("Publish", view.container)).toBeUndefined();
  });

  it("lets a veteran reject, then the author revises", async () => {
    makeVeteran("vet");
    seed({ cardId: "c1", status: "in_review" });
    view = await mount(createElement(ReviewQueuePanel));
    await type($("review-acting-reviewer-id"), "vet");
    await click(btn("Reject"));
    expect(getPeerReview("c1")!.status).toBe("rejected");
    await click(btn("Revise"));
    expect(getPeerReview("c1")!.status).not.toBe("rejected");
  });

  it("adds comments, validates them, and resolves a blocking one", async () => {
    seed({ cardId: "c1", status: "in_review" });
    view = await mount(createElement(ReviewQueuePanel));
    await click(btn("Add comment"));
    expect(text()).toContain("Reviewer ID and comment text are required.");

    await type($("review-comment-reviewer-c1"), "bob");
    await type($("review-comment-body-c1"), "Cite this claim.");
    await click(view.container.querySelector<HTMLElement>("#review-comment-blocking-c1")!);
    await click(btn("Add comment"));
    const stored = getPeerReview("c1")!.comments;
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ reviewerId: "bob", body: "Cite this claim.", severity: "blocking", resolved: false });
    expect(text()).toContain("1 unresolved blocking comment(s)");
    expect(text()).toContain("Reviewer workload");
    expect($("review-comment-body-c1").value).toBe("");

    expect(getPeerReview("c1")!.status).toBe("changes_requested");
    expect(text()).toContain("Changes requested");

    makeVeteran("vet");
    await type($("review-acting-reviewer-id"), "vet");
    await click(btn("Resubmit"));
    await click(btn("Approve"));
    expect(getPeerReview("c1")!.status).toBe("in_review");
    expect(text()).toContain("Cannot approve a review with 1 unresolved blocking comment(s)");

    await click(btn("Resolve"));
    expect(getPeerReview("c1")!.comments[0].resolved).toBe(true);
    await click(btn("Approve"));
    expect(getPeerReview("c1")!.status).toBe("approved");
    expect(text()).not.toContain("Cannot approve a review");
  });

  it("defaults to a suggestion-severity comment", async () => {
    seed({ cardId: "c1", status: "in_review" });
    view = await mount(createElement(ReviewQueuePanel));
    await type($("review-comment-reviewer-c1"), "bob");
    await type($("review-comment-body-c1"), "Nice.");
    await click(btn("Add comment"));
    expect(getPeerReview("c1")!.comments[0].severity).toBe("suggestion");
  });

  it("removes a review", async () => {
    seed({ cardId: "c1" });
    view = await mount(createElement(ReviewQueuePanel));
    await click(btn("Remove"));
    expect(listPeerReviews()).toEqual([]);
    expect(text()).toContain("No cards in review yet.");
  });

  it("prefills reviewer ids from the signed-in contributor but respects edits", async () => {
    seed({ cardId: "c1", status: "in_review" });
    view = await mount(createElement(ReviewQueuePanel, { signedInContributorId: "acct-1" }));
    expect($("review-acting-reviewer-id").value).toBe("acct-1");
    expect($("review-comment-reviewer-c1").value).toBe("acct-1");
    await type($("review-acting-reviewer-id"), "other");
    await view.rerender(createElement(ReviewQueuePanel, { signedInContributorId: "acct-2" }));
    expect($("review-acting-reviewer-id").value).toBe("other");
    await type($("review-comment-body-c1"), "hi");
    await click(btn("Add comment"));
    expect($("review-comment-reviewer-c1").value).toBe("acct-2");
  });

  it("refreshes when another tab writes reviews", async () => {
    view = await mount(createElement(ReviewQueuePanel));
    seed({ cardId: "remote-card" });
    await flush(() => window.dispatchEvent(new StorageEvent("storage", { key: "unrelated" })));
    expect(text()).not.toContain("remote-card");
    await flush(() => window.dispatchEvent(new StorageEvent("storage", { key: null })));
    expect(text()).toContain("remote-card");
  });

  it("lists a heavy reviewer in the workload table", async () => {
    const comment = (n: number) => ({ id: `k${n}`, reviewerId: "busy", body: "x", severity: "suggestion" as const, resolved: false });
    seed({ cardId: "c1", status: "in_review", comments: [comment(1)] });
    seed({ cardId: "c2", status: "in_review", comments: [comment(2)] });
    seed({ cardId: "c3", status: "in_review", comments: [comment(3)] });
    view = await mount(createElement(ReviewQueuePanel));
    const row = Array.from(view.container.querySelectorAll("tbody tr")).find((r) => r.textContent?.includes("busy"))!;
    expect(row).toBeTruthy();
    expect(row.textContent).toContain("3");
  });
});
