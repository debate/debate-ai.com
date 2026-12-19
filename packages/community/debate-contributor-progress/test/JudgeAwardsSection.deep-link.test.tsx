// @vitest-environment jsdom
/**
 * @fileoverview `?award=` deep links on a debater's page — the link Settings →
 * Saved data → Judge Awards → Manage puts on each award
 * (`buildJudgeAwardOpenHref`). The named award is outlined, marked
 * `aria-current` and scrolled into view once; an award that isn't among this
 * debater's awards on this device shows a note instead.
 */

import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import { createElement } from "react";

import { JudgeAwardsSection } from "../src/panels/JudgeAwardsSection";
import { deleteJudgeAward, giveJudgeAward } from "../src/state/judgeAwards";
import { flush, mount, type Mounted } from "./helpers/mount";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let view: Mounted | null = null;
const scrolled: Element[] = [];

async function open(debaterId: string, linkedAwardId?: string | null) {
  view = await mount(createElement(JudgeAwardsSection, { debaterId, linkedAwardId }));
  return view.container;
}

const current = (root: ParentNode) => Array.from(root.querySelectorAll("[aria-current='true']"));
const note = (root: ParentNode) => root.querySelector("[role='status']");

beforeEach(() => {
  localStorage.clear();
  scrolled.length = 0;
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this);
  };
});

afterEach(async () => {
  await view?.unmount();
  view = null;
  localStorage.clear();
});

describe("JudgeAwardsSection ?award= deep link", () => {
  it("outlines and scrolls to the linked award once", async () => {
    giveJudgeAward({ kind: "best_speaker", debaterId: "alice", judgeName: "Jane Doe", tournament: "Glenbrooks" });
    const linked = giveJudgeAward({ kind: "most_improved", debaterId: "alice", judgeName: "Raj Patel", tournament: "TOC" });

    const root = await open("alice", ` ${linked.id} `);

    const marked = current(root);
    expect(marked).toHaveLength(1);
    expect(marked[0].textContent).toContain("Awarded by Raj Patel");
    expect(marked[0].getAttribute("data-linked")).toBe("true");
    expect(marked[0].className).toContain("ring-2");
    expect(scrolled).toEqual([marked[0]]);
    expect(note(root)).toBeNull();

    // A store change re-renders the list but doesn't scroll again.
    await flush(() => {
      giveJudgeAward({ kind: "best_research", debaterId: "alice", judgeName: "Kim Lee", tournament: "TOC" });
    });
    expect(root.querySelectorAll("li")).toHaveLength(3);
    expect(current(root)).toHaveLength(1);
    expect(scrolled).toHaveLength(1);
  });

  it("notes an award that isn't among this debater's awards on this device", async () => {
    const elsewhere = giveJudgeAward({ kind: "best_speaker", debaterId: "bob", judgeName: "Jane Doe", tournament: "Glenbrooks" });

    const root = await open("alice", elsewhere.id);

    expect(current(root)).toHaveLength(0);
    expect(scrolled).toHaveLength(0);
    expect(note(root)?.textContent).toContain("isn't among alice's judge awards on this device");
    expect(root.textContent).toContain("No judge awards yet.");
  });

  it("shows the note once the linked award is removed", async () => {
    const linked = giveJudgeAward({ kind: "best_speaker", debaterId: "alice", judgeName: "Jane Doe", tournament: "Glenbrooks" });
    const root = await open("alice", linked.id);
    expect(current(root)).toHaveLength(1);

    await flush(() => deleteJudgeAward(linked.id));

    expect(current(root)).toHaveLength(0);
    expect(note(root)).not.toBeNull();
  });

  it("changes nothing without a link", async () => {
    giveJudgeAward({ kind: "best_speaker", debaterId: "alice", judgeName: "Jane Doe", tournament: "Glenbrooks" });

    for (const linkedAwardId of [undefined, null, "   "]) {
      const root = await open("alice", linkedAwardId);
      expect(current(root)).toHaveLength(0);
      expect(note(root)).toBeNull();
      expect(root.querySelectorAll("li")).toHaveLength(1);
      await view?.unmount();
      view = null;
    }
    expect(scrolled).toHaveLength(0);
  });
});
