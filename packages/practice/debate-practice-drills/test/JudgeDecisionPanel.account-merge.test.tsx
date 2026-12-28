// @vitest-environment jsdom
/**
 * @fileoverview `?decision=` deep links while `useJudgeDecisions`' one-time
 * account merge is still running. An id that isn't on this device yet says it
 * is being looked for in the account — never "isn't here" — and is outlined
 * once the merge adopts it. After the merge the note says whether the account
 * was checked.
 */
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { JudgeDecisionRecord } from "../src/state/judgeDecisions";
import type { Mounted } from "./helpers/mount";

const nav = vi.hoisted(() => ({ params: new URLSearchParams() }));
const account = vi.hoisted(() => ({
  resolve: null as null | ((records: JudgeDecisionRecord[] | null) => void),
  reject: null as null | ((error: Error) => void),
}));
vi.mock("next/navigation", () => ({ useSearchParams: () => nav.params }));
vi.mock("../src/round/judge-decision-client", () => ({ requestJudgeDecision: vi.fn() }));
vi.mock("../src/round/judge-decisions-client", () => ({
  loadSavedJudgeDecisions: () =>
    new Promise<{ decisions: JudgeDecisionRecord[]; accountId: string } | null>((resolve, reject) => {
      account.resolve = (records) => resolve(records && { decisions: records, accountId: "alex" });
      account.reject = reject;
    }),
  saveJudgeDecisionToAccount: async () => ({ trimmedIds: [] }),
  deleteSavedJudgeDecisionFromAccount: async () => {},
}));

const record = (id: string): JudgeDecisionRecord => ({
  id,
  roundId: "round-1",
  paradigmName: "Tabula Rasa",
  sideNames: { primary: "Aff", secondary: "Neg" },
  result: { winner: "primary", keyVotingIssues: [`Issue ${id}`], rationale: `Rationale ${id}` },
  generatedAt: Number(id.replace(/\D/g, "")) || 1,
});

type Helpers = typeof import("./helpers/mount");
let helpers: Helpers;
let view: Mounted | null = null;
const scrolled: Element[] = [];

async function open(search: string, local: JudgeDecisionRecord[]) {
  localStorage.setItem("judgeDecisions", JSON.stringify(local));
  nav.params = new URLSearchParams(search);
  // The merge promise is module-level: a fresh module per test starts a fresh merge.
  const { JudgeDecisionPanel } = await import("../src/panels/JudgeDecisionPanel");
  view = await helpers.mount(createElement(JudgeDecisionPanel));
  return view.container;
}

const status = (container: HTMLElement) => container.querySelector('[role="status"]')?.textContent ?? "";

async function settle(records: JudgeDecisionRecord[] | null | Error) {
  await helpers.flush(async () => {
    if (records instanceof Error) account.reject?.(records);
    else account.resolve?.(records);
  });
}

beforeEach(async () => {
  localStorage.clear();
  account.resolve = null;
  account.reject = null;
  scrolled.length = 0;
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this);
  };
  vi.resetModules();
  helpers = await import("./helpers/mount");
});

afterEach(async () => {
  await view?.unmount();
  view = null;
});

describe("JudgeDecisionPanel ?decision= while the account merge runs", () => {
  it("says it is looking in the account, then outlines the decision the merge brings in", async () => {
    const container = await open("decision=d2", [record("d1")]);
    expect(status(container)).toContain("Looking for the linked judge decision in your account");
    expect(container.textContent).not.toContain("isn't on this device");
    expect(container.querySelector('[data-linked="true"]')).toBeNull();

    await settle([record("d1"), record("d2")]);
    const linked = container.querySelector('[data-linked="true"]');
    expect(linked?.textContent).toContain("Rationale d2");
    expect(scrolled).toEqual([linked]);
    expect(container.querySelector('[role="status"]')).toBeNull();
  });

  it("says the decision isn't on this device or in the account once the account was read", async () => {
    const container = await open("decision=gone", [record("d1")]);
    expect(status(container)).toContain("Looking for");

    await settle([record("d1")]);
    expect(status(container)).toContain("isn't on this device or in your account");
    expect(status(container)).not.toContain("Looking for");
    expect(scrolled).toEqual([]);
  });

  it("says the account couldn't be checked when signed out", async () => {
    const container = await open("decision=gone", [record("d1")]);
    await settle(null);
    expect(status(container)).toContain("your account couldn't be checked");
  });

  it("says the account couldn't be checked when the merge fails", async () => {
    const container = await open("decision=gone", [record("d1")]);
    await settle(new Error("offline"));
    expect(status(container)).toContain("your account couldn't be checked");
  });

  it("outlines a decision already on this device without waiting for the merge", async () => {
    const container = await open("decision=d1", [record("d1")]);
    const linked = container.querySelector('[data-linked="true"]');
    expect(linked?.textContent).toContain("Rationale d1");
    expect(scrolled).toEqual([linked]);
    expect(container.querySelector('[role="status"]')).toBeNull();
  });

  it("shows no note without the param, merge or not", async () => {
    const container = await open("", [record("d1")]);
    expect(container.querySelector('[role="status"]')).toBeNull();
    await settle(null);
    expect(container.querySelector('[role="status"]')).toBeNull();
  });
});
