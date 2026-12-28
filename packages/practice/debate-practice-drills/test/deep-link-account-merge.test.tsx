// @vitest-environment jsdom
/**
 * @fileoverview Deep links that wait for the account merge: `?drillSet=`
 * (Practice Drills), `?round=` (Word Count) and `?personaEntry=` (persona
 * library). Each panel's hook runs its own one-time account merge. While that
 * merge is still running, a linked id that isn't here yet reads "Looking for
 * … in your account…", never "isn't on this device". The final note says
 * whether the account was checked (signed in) or couldn't be (signed out or
 * the load failed).
 */
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { DrillSetRecord } from "../src/state/drillSets";
import type { SavedCustomOpponentPersona } from "../src/state/customOpponentPersonaLibrary";
import type { WordCountRoundRecord } from "@debate-ai/round/src/state/wordCountRounds";
import { flush, mount, type Mounted } from "./helpers/mount";
import { installSpeechRecognition } from "./helpers/speech-recognition";

const nav = vi.hoisted(() => ({ params: new URLSearchParams() }));
/** Each account load returns whatever the current test's `hold()` hands out. */
const loads = vi.hoisted(() => ({
  drillSets: (): Promise<unknown> => Promise.resolve(null),
  wordCountRounds: (): Promise<unknown> => Promise.resolve(null),
  personas: (): Promise<unknown> => Promise.resolve(null),
}));

vi.mock("next/navigation", () => ({ useSearchParams: () => nav.params }));
vi.mock("@debate-ai/community", () => ({ recordDebaterActivity: vi.fn() }));
vi.mock("../src/round/drill-script-client", () => ({ requestDrillScript: vi.fn() }));
vi.mock("../src/round/ai-versus-speech-client", () => ({ requestAiVersusSpeech: vi.fn() }));
vi.mock("../src/round/opponent-persona-speech-client", () => ({ requestAiVersusSpeechWithPersona: vi.fn() }));
vi.mock("../src/round/judge-decision-client", () => ({ requestJudgeDecision: vi.fn() }));
vi.mock("../src/round/drill-sets-client", () => ({
  loadSavedDrillSets: () => loads.drillSets(),
  saveDrillSetToAccount: async () => {},
  deleteSavedDrillSetFromAccount: async () => {},
}));
vi.mock("../src/round/word-count-rounds-client", () => ({
  loadSavedWordCountRounds: () => loads.wordCountRounds(),
  saveWordCountRoundToAccount: async () => {},
  deleteSavedWordCountRoundFromAccount: async () => {},
}));
vi.mock("../src/round/custom-opponent-persona-library-client", () => ({
  loadMyCustomOpponentPersonas: () => loads.personas(),
  listSharedCustomOpponentPersonas: async () => null,
  saveCustomOpponentPersonaToAccount: async () => {},
  deleteCustomOpponentPersonaFromAccount: async () => {},
}));

/** Holds one account load open until the test resolves or rejects it. */
function hold(key: keyof typeof loads) {
  let resolve!: (records: unknown) => void;
  let reject!: (error: Error) => void;
  loads[key] = () =>
    new Promise((res, rej) => {
      resolve = res;
      reject = rej;
    });
  return {
    resolve: (records: unknown) => flush(async () => resolve(records && { records, accountId: "alex" })),
    reject: () => flush(async () => reject(new Error("offline"))),
  };
}

const drillSet = (roundId: string): DrillSetRecord => ({
  roundId,
  sideKey: "aff",
  drills: [{ kind: "overview", rowIndex: null, prompt: `Overview for ${roundId}`, difficulty: "easy" }],
  updatedAt: 1,
});

const round = (roundId: string): WordCountRoundRecord => ({
  roundId,
  styleKey: "practicePublicForum",
  submittedSpeeches: [{ name: "AC", speaker: "Sam", text: `Speech for ${roundId}` }],
  createdAt: 1,
  updatedAt: 1,
});

const persona = (id: string, name: string, updatedAt = 1): SavedCustomOpponentPersona => ({
  id,
  name,
  notes: `${name} spreads fast.`,
  shared: false,
  createdAt: 1,
  updatedAt,
});

let view: Mounted | null = null;
let uninstall: () => void = () => {};
const scrolled: Element[] = [];

/** The deep-link note (other `role="status"` lines, like the sync notice, are ignored). */
const note = (subject: string) =>
  Array.from(view!.container.querySelectorAll('[role="status"]')).find((el) =>
    el.textContent?.includes(`linked ${subject}`),
  ) ?? null;
const linked = () => view!.container.querySelector('[data-linked="true"]');

async function openDrillSets(search: string, local: DrillSetRecord[]) {
  localStorage.setItem("drillSets", JSON.stringify(local));
  nav.params = new URLSearchParams(search);
  const { DrillSetsPanel } = await import("../src/panels/DrillSetsPanel");
  view = await mount(createElement(DrillSetsPanel));
}

async function openWordCount(search: string, local: WordCountRoundRecord[]) {
  localStorage.setItem("wordCountRounds", JSON.stringify(local));
  nav.params = new URLSearchParams(search);
  const { WordCountRoundsPanel } = await import("../src/panels/WordCountRoundsPanel");
  view = await mount(createElement(WordCountRoundsPanel));
}

async function openPersonas(search: string, local: SavedCustomOpponentPersona[]) {
  const { saveCustomOpponentPersonaLibraryEntry } = await import("../src/state/customOpponentPersonaLibrary");
  for (const entry of local) saveCustomOpponentPersonaLibraryEntry(entry);
  nav.params = new URLSearchParams(search);
  const { PracticeRoundSimulatorPanel } = await import("../src/panels/PracticeRoundSimulatorPanel");
  view = await mount(createElement("details", null, createElement(PracticeRoundSimulatorPanel)));
}

async function remount() {
  await view?.unmount();
  view = null;
  localStorage.clear();
  vi.resetModules();
}

beforeEach(() => {
  localStorage.clear();
  vi.resetModules();
  scrolled.length = 0;
  uninstall = installSpeechRecognition();
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this);
  };
});

afterEach(async () => {
  await view?.unmount();
  view = null;
  uninstall();
  loads.drillSets = () => Promise.resolve(null);
  loads.wordCountRounds = () => Promise.resolve(null);
  loads.personas = () => Promise.resolve(null);
});

describe("DrillSetsPanel ?drillSet= while the account merge runs", () => {
  it("says it is looking, not missing, until the merge brings the drill set in", async () => {
    const account = hold("drillSets");
    await openDrillSets("drillSet=late", [drillSet("a")]);
    expect(note("drill set")?.textContent).toBe("Looking for the linked drill set in your account…");
    expect(view!.container.textContent).not.toContain("isn't on this device");
    await account.resolve([drillSet("late")]);
    expect(linked()?.textContent).toContain("Overview for late");
    expect(scrolled).toEqual([linked()]);
    expect(note("drill set")).toBeNull();
  });

  it("shows no looking note when the linked drill set is already on this device", async () => {
    hold("drillSets");
    await openDrillSets("drillSet=a", [drillSet("a")]);
    expect(linked()?.textContent).toContain("Overview for a");
    expect(note("drill set")).toBeNull();
  });

  it("says it isn't in the account either once a signed-in merge finds nothing", async () => {
    const account = hold("drillSets");
    await openDrillSets("drillSet=gone", [drillSet("a")]);
    await account.resolve([]);
    expect(note("drill set")?.textContent).toBe(
      "The linked drill set isn't on this device or in your account. It may have been cleared.",
    );
    expect(scrolled).toEqual([]);
  });

  it("says the account couldn't be checked when signed out or the load fails", async () => {
    const signedOut = hold("drillSets");
    await openDrillSets("drillSet=gone", [drillSet("a")]);
    await signedOut.resolve(null);
    expect(note("drill set")?.textContent).toContain("your account couldn't be checked");
    await remount();
    const failed = hold("drillSets");
    await openDrillSets("drillSet=gone", [drillSet("a")]);
    await failed.reject();
    expect(note("drill set")?.textContent).toContain("your account couldn't be checked");
  });
});

describe("WordCountRoundsPanel ?round= while the account merge runs", () => {
  it("says it is looking, not missing, until the merge brings the round in", async () => {
    const account = hold("wordCountRounds");
    await openWordCount("round=late", [round("a")]);
    expect(note("word-count round")?.textContent).toBe("Looking for the linked word-count round in your account…");
    expect(view!.container.textContent).not.toContain("isn't on this device");
    await account.resolve([round("late")]);
    expect(linked()?.textContent).toContain("Round late");
    expect(scrolled).toEqual([linked()]);
    expect(note("word-count round")).toBeNull();
  });

  it("shows no looking note when the linked round is already on this device", async () => {
    hold("wordCountRounds");
    await openWordCount("round=a", [round("a")]);
    expect(linked()?.textContent).toContain("Round a");
    expect(note("word-count round")).toBeNull();
  });

  it("says it isn't in the account either once a signed-in merge finds nothing", async () => {
    const account = hold("wordCountRounds");
    await openWordCount("round=gone", [round("a")]);
    await account.resolve([]);
    expect(note("word-count round")?.textContent).toBe(
      "The linked word-count round isn't on this device or in your account. It may have been cleared.",
    );
    expect(scrolled).toEqual([]);
  });

  it("says the account couldn't be checked when signed out or the load fails", async () => {
    const signedOut = hold("wordCountRounds");
    await openWordCount("round=gone", [round("a")]);
    await signedOut.resolve(null);
    expect(note("word-count round")?.textContent).toContain("your account couldn't be checked");
    await remount();
    const failed = hold("wordCountRounds");
    await openWordCount("round=gone", [round("a")]);
    await failed.reject();
    expect(note("word-count round")?.textContent).toContain("your account couldn't be checked");
  });
});

describe("PracticeRoundSimulatorPanel ?personaEntry= while the account merge runs", () => {
  it("says it is looking, not missing, until the merge brings the persona in", async () => {
    const account = hold("personas");
    await openPersonas("personaEntry=late", [persona("p-1", "Alpha")]);
    expect(note("persona")?.textContent).toBe("Looking for the linked persona in your account…");
    expect(view!.container.textContent).not.toContain("isn't in your persona library");
    await account.resolve([persona("late", "From another device", 5)]);
    expect(linked()?.textContent).toContain("From another device");
    expect(scrolled).toEqual([linked()]);
    expect(note("persona")).toBeNull();
  });

  it("shows no looking note when the linked persona is already on this device", async () => {
    hold("personas");
    await openPersonas("personaEntry=p-1", [persona("p-1", "Alpha")]);
    expect(linked()?.textContent).toContain("Alpha");
    expect(note("persona")).toBeNull();
  });

  it("says it isn't in the account either once a signed-in merge finds nothing", async () => {
    const account = hold("personas");
    await openPersonas("personaEntry=gone", [persona("p-1", "Alpha")]);
    await account.resolve([]);
    expect(note("persona")?.textContent).toContain(
      "isn't in your persona library on this device or in your account",
    );
    expect(scrolled).toEqual([]);
  });

  it("says the account couldn't be checked when signed out or the load fails", async () => {
    const signedOut = hold("personas");
    await openPersonas("personaEntry=gone", [persona("p-1", "Alpha")]);
    await signedOut.resolve(null);
    expect(note("persona")?.textContent).toContain("your account couldn't be checked");
    await remount();
    const failed = hold("personas");
    await openPersonas("personaEntry=gone", [persona("p-1", "Alpha")]);
    await failed.reject();
    expect(note("persona")?.textContent).toContain("your account couldn't be checked");
  });
});
