// @vitest-environment jsdom
/**
 * @fileoverview The rest of the Rebuttal Redos panel: loading and failure
 * states, the debater's card in every status (recording + upload, resubmits,
 * errors), the judge's draft cards (edit, assign, skip, assign all), manual
 * and automatic drafting, and reading rounds out of local storage.
 */

import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { loadLocalRounds, RebuttalRedosPanel, type RebuttalRedosPanelProps } from "../../src/rebuttal-redos/ui/RebuttalRedosPanel";
import { fiatSummary } from "../../src/rebuttal-redos/rules";
import type { RebuttalRedo, RedoBoardResponse } from "../../src/rebuttal-redos/types";
import { button } from "../helpers/dom";
import { FakeMediaRecorder, installMicrophone, type MicrophoneFake } from "../helpers/media-recorder";
import { click, flush, mount, type, type Mounted } from "../helpers/mount";

const storage = vi.hoisted(() => ({
  items: {} as Record<string, string | null>,
  hydrate: undefined as undefined | (() => Promise<void>),
}));

const community = vi.hoisted(() => ({ recordDebaterActivity: vi.fn(async () => {}) }));
vi.mock("@debate-ai/community", () => community);
vi.mock("@debate-ai/research-evidence/src/account-sync/bulk-storage", () => ({
  hydrateBulkStorage: async () => {
    await storage.hydrate?.();
  },
  getBulkItem: (key: string) => storage.items[key] ?? null,
}));

const viewer = { id: "judge", name: "Jamie", email: "jamie@example.com" };

function redo(extra: Partial<RebuttalRedo> = {}): RebuttalRedo {
  return {
    id: "r1",
    roundKey: "judge:7",
    roundTitle: "Glenbrooks — Octos",
    format: "policy",
    judge: { id: "judge", name: "Jamie" },
    student: { email: "nia@example.com", id: "nia", name: "Nia" },
    side: "neg",
    speech: "2NR",
    aiInstructions: "1. Answer the perm.",
    judgeInstructions: "",
    timeLimitSeconds: 300,
    dueAt: null,
    status: "assigned",
    submissionText: "",
    hasAudio: false,
    submittedAt: null,
    feedback: "",
    rating: null,
    reviewedAt: null,
    fiatPoints: 0,
    createdAt: 1,
    updatedAt: 1,
    viewerRole: "student",
    ...extra,
  };
}

const board = (extra: Partial<RedoBoardResponse> = {}): RedoBoardResponse => ({
  viewer,
  assignments: [],
  judging: [],
  fiat: fiatSummary([]),
  ...extra,
});

const noRounds = async () => ({ rounds: [], flows: [] });
const judged = (extra: Record<string, unknown> = {}) => ({
  id: 9,
  title: "TOC — Finals",
  timestamp: Date.now(),
  debaters: { aff: ["a@x.com", ""], neg: ["n@x.com", ""] },
  judges: ["JAMIE@example.com"],
  flowIds: [],
  ...extra,
});

let mounted: Mounted | null = null;
let mic: MicrophoneFake | null = null;

async function open(props: RebuttalRedosPanelProps) {
  mounted = await mount(createElement(RebuttalRedosPanel, { loadRounds: noRounds, ...props }));
  await flush(async () => {});
  return mounted;
}
const text = () => mounted?.container.textContent ?? "";
const alerts = () => Array.from(mounted?.container.querySelectorAll('[role="alert"]') ?? []).map((el) => el.textContent);

beforeEach(() => {
  sessionStorage.clear();
  storage.items = {};
  storage.hydrate = undefined;
  URL.createObjectURL = () => "blob:preview";
  URL.revokeObjectURL = () => {};
});

afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
  mic?.restore();
  mic = null;
  vi.restoreAllMocks();
});

describe("loading states", () => {
  it("shows a spinner message while the board loads", async () => {
    mounted = await mount(createElement(RebuttalRedosPanel, { loadBoard: () => new Promise<never>(() => {}), loadRounds: noRounds }));
    expect(text()).toContain("Loading your redos…");
    expect(mounted.container.querySelector('[data-testid="fiat-summary"]')).toBeNull();
  });

  it("reports a board that failed to load", async () => {
    await open({
      loadBoard: async () => {
        throw new Error("down");
      },
    });
    expect(alerts()).toEqual(["Could not load your rebuttal redos."]);
    expect(text()).not.toContain("Loading your redos…");
  });

  it("lists every fiat badge, with progress on the ones not yet earned", async () => {
    await open({ loadBoard: async () => board({ fiat: fiatSummary([{ status: "submitted", submittedAt: 1, dueAt: null, rating: null }]) }) });
    const badges = Array.from(mounted!.container.querySelectorAll('[aria-label="Fiat badges"] li'));
    expect(badges).toHaveLength(6);
    expect(badges[0]?.getAttribute("data-earned")).toBe("true");
    expect(badges[0]?.textContent).not.toMatch(/\d\/\d/);
    expect(badges[2]?.getAttribute("data-earned")).toBe("false");
    expect(badges[2]?.textContent).toContain("0/5");
    expect(badges[2]?.getAttribute("title")).toContain("Had 5 redos reviewed");
    expect(text()).toContain("1 turned in · 0 reviewed");
  });
});

describe("a debater's assignments", () => {
  it("shows a due date, the time limit, and an existing recording of a waiting redo", async () => {
    const dueAt = Math.floor(Date.now() / 1000) + 3 * 86400;
    await open({
      loadBoard: async () => board({ assignments: [redo({ status: "submitted", hasAudio: true, dueAt, submissionText: "Earlier outline", timeLimitSeconds: 125 })] }),
    });
    expect(text()).toContain("Waiting for review");
    expect(text()).toContain("Neg 2NR · 2:05 · Due ");
    expect(text()).not.toContain("No due date");
    expect(mounted!.container.querySelector('audio[aria-label="Your turned-in recording"]')?.getAttribute("src")).toBe("/api/rebuttal-redos/r1/audio");
    expect(button(mounted!.container, "Turn in again")).toBeTruthy();
    expect((mounted!.container.querySelector("textarea") as HTMLTextAreaElement).value).toBe("Earlier outline");
  });

  it("keeps Turn in disabled until there is an outline or a recording", async () => {
    await open({ loadBoard: async () => board({ assignments: [redo()] }) });
    expect(text()).toContain("No due date");
    expect(text()).toContain("To do");
    expect(button(mounted!.container, "Turn in redo").disabled).toBe(true);
    await type(mounted!.container.querySelector("textarea") as HTMLTextAreaElement, "   ");
    expect(button(mounted!.container, "Turn in redo").disabled).toBe(true);
    await type(mounted!.container.querySelector("textarea") as HTMLTextAreaElement, "Collapse to the DA");
    expect(button(mounted!.container, "Turn in redo").disabled).toBe(false);
  });

  it("shows the judge's feedback and rating on a reviewed redo, with no way to turn it in again", async () => {
    await open({
      loadBoard: async () =>
        board({
          assignments: [redo({ status: "reviewed", rating: 4, feedback: "Great weighing.", fiatPoints: 35, judgeInstructions: "Go for the DA." })],
        }),
    });
    expect(text()).toContain("Reviewed · +35 fiat");
    expect(text()).toContain("Feedback from Jamie");
    expect(text()).toContain("Great weighing.");
    expect(text()).toContain("From Jamie");
    expect(mounted!.container.querySelector('[aria-label="Rated 4 of 5"]')).toBeTruthy();
    expect(mounted!.container.querySelector("textarea")).toBeNull();
    expect(mounted!.container.querySelector('[data-testid="rebuttal-redo-assignment"] [role="radiogroup"]')).toBeNull();
  });

  it("shows an unrated reviewed redo as zero stars", async () => {
    await open({ loadBoard: async () => board({ assignments: [redo({ status: "reviewed", rating: null, feedback: "ok" })] }) });
    expect(mounted!.container.querySelector('[aria-label="Rated 0 of 5"]')).toBeTruthy();
  });

  it("uploads the recording before turning the redo in, and awards XP only the first time", async () => {
    mic = installMicrophone(vi);
    const order: string[] = [];
    const upload = vi.fn(async () => void order.push("upload"));
    const update = vi.fn(async () => {
      order.push("update");
      return redo({ status: "submitted", hasAudio: true });
    });
    const recordActivity = vi.fn();
    await open({ loadBoard: async () => board({ assignments: [redo()] }), update, upload, recordActivity });

    await click(button(mounted!.container, "Record redo"));
    await click(button(mounted!.container, "Stop"));
    expect(button(mounted!.container, "Turn in redo").disabled).toBe(false);
    await click(button(mounted!.container, "Turn in redo"));
    await flush(async () => {});

    expect(order).toEqual(["upload", "update"]);
    expect(upload).toHaveBeenCalledWith("r1", expect.any(Blob));
    expect(update).toHaveBeenCalledWith("r1", { action: "submit", submissionText: "" });
    expect(recordActivity).toHaveBeenCalledTimes(1);
    expect(recordActivity).toHaveBeenCalledWith("rebuttal_redo");
    expect(FakeMediaRecorder.instances).toHaveLength(1);
  });

  it("does not award XP again when a waiting redo is turned in a second time", async () => {
    const update = vi.fn(async () => redo({ status: "submitted", submissionText: "v2" }));
    const upload = vi.fn(async () => {});
    const recordActivity = vi.fn();
    await open({
      loadBoard: async () => board({ assignments: [redo({ status: "submitted", submissionText: "v1" })] }),
      update,
      upload,
      recordActivity,
    });
    await type(mounted!.container.querySelector("textarea") as HTMLTextAreaElement, "v2");
    await click(button(mounted!.container, "Turn in again"));
    await flush(async () => {});
    expect(update).toHaveBeenCalledWith("r1", { action: "submit", submissionText: "v2" });
    expect(upload).not.toHaveBeenCalled();
    expect(recordActivity).not.toHaveBeenCalled();
  });

  it("shows the server's message when turning in fails, and awards nothing", async () => {
    const update = vi.fn(async () => {
      throw new Error("That redo is closed.");
    });
    const recordActivity = vi.fn();
    await open({ loadBoard: async () => board({ assignments: [redo()] }), update, recordActivity });
    await type(mounted!.container.querySelector("textarea") as HTMLTextAreaElement, "Outline");
    await click(button(mounted!.container, "Turn in redo"));
    await flush(async () => {});
    expect(alerts()).toEqual(["That redo is closed."]);
    expect(recordActivity).not.toHaveBeenCalled();
    expect(button(mounted!.container, "Turn in redo").disabled).toBe(false);
  });

  it("falls back to a generic message for a non-Error failure, and a failed upload skips the submit", async () => {
    const update = vi.fn();
    const upload = vi.fn(async () => {
      throw "boom";
    });
    mic = installMicrophone(vi);
    await open({ loadBoard: async () => board({ assignments: [redo()] }), update, upload });
    await click(button(mounted!.container, "Record redo"));
    await click(button(mounted!.container, "Stop"));
    await click(button(mounted!.container, "Turn in redo"));
    await flush(async () => {});
    expect(alerts()).toEqual(["Something went wrong."]);
    expect(update).not.toHaveBeenCalled();
  });

  it("refreshes the board after a debater's update so fiat points catch up", async () => {
    const loadBoard = vi.fn(async () => board({ assignments: [redo()] }));
    const update = vi.fn(async () => redo({ status: "submitted", submissionText: "x" }));
    await open({ loadBoard, update, recordActivity: vi.fn() });
    expect(loadBoard).toHaveBeenCalledTimes(1);
    await type(mounted!.container.querySelector("textarea") as HTMLTextAreaElement, "x");
    await click(button(mounted!.container, "Turn in redo"));
    await flush(async () => {});
    expect(loadBoard).toHaveBeenCalledTimes(2);
  });
});

describe("a judge's drafts", () => {
  const draft = (extra: Partial<RebuttalRedo> = {}) => redo({ status: "draft", viewerRole: "judge", ...extra });

  it("shows each draft with its status, and flags a debater with no account", async () => {
    await open({
      loadBoard: async () =>
        board({
          judging: [
            draft({ id: "d1" }),
            draft({ id: "d2", student: { email: "lee@x.com", id: null, name: "Lee" }, status: "assigned" }),
            draft({ id: "d3", student: { email: "kay@x.com", id: "kay", name: "Kay" }, status: "skipped" }),
          ],
        }),
    });
    const cards = Array.from(mounted!.container.querySelectorAll('[data-testid="rebuttal-redo-draft"]'));
    expect(cards).toHaveLength(3);
    expect(cards[0]?.textContent).toContain("Draft");
    expect(cards[1]?.textContent).toContain("Assigned · no account yet");
    expect(cards[2]?.textContent).toContain("Skipped");
    expect(cards[2]?.className).toContain("opacity-60");
    expect(cards[0]?.querySelector("details")?.open).toBe(true);
    expect(cards[1]?.querySelector("details")?.open).toBe(false);
    expect(text()).toContain("Glenbrooks — Octos");
    expect(button(cards[0] as HTMLElement, "Assign")).toBeTruthy();
    expect(button(cards[0] as HTMLElement, "Skip this debater")).toBeTruthy();
    expect(button(cards[1] as HTMLElement, "Save changes")).toBeTruthy();
    expect(button(cards[2] as HTMLElement, "Assign")).toBeTruthy();
    expect(Array.from(cards[2]!.querySelectorAll("button")).some((b) => b.textContent === "Skip this debater")).toBe(false);
  });

  it("saves the judge's edits and then assigns, in that order", async () => {
    const calls: unknown[] = [];
    const update = vi.fn(async (_id: string, body: unknown) => {
      calls.push(body);
      return draft({ status: "assigned" });
    });
    await open({ loadBoard: async () => board({ judging: [draft()] }), update });
    const card = mounted!.container.querySelector('[data-testid="rebuttal-redo-draft"]') as HTMLElement;
    await type(card.querySelector("textarea") as HTMLTextAreaElement, "Go for the DA only.");
    const [minutes, due] = Array.from(card.querySelectorAll("select")) as HTMLSelectElement[];
    expect(minutes?.value).toBe("5");
    expect(due?.value).toBe("0");
    await flushSelect(minutes!, "3");
    await flushSelect(due!, "14");
    await click(button(card, "Assign"));
    await flush(async () => {});
    expect(calls).toEqual([
      { action: "edit", judgeInstructions: "Go for the DA only.", timeLimitSeconds: 180, dueInDays: 14 },
      { action: "assign" },
    ]);
  });

  it("saves changes to an assigned redo, clearing the due date when asked", async () => {
    const update = vi.fn(async () => draft({ status: "assigned" }));
    const dueAt = Math.floor(Date.now() / 1000) + 5 * 86400;
    await open({ loadBoard: async () => board({ judging: [draft({ status: "assigned", dueAt, judgeInstructions: "Prior", timeLimitSeconds: 240 })] }), update });
    const card = mounted!.container.querySelector('[data-testid="rebuttal-redo-draft"]') as HTMLElement;
    const [minutes, due] = Array.from(card.querySelectorAll("select")) as HTMLSelectElement[];
    expect(minutes?.value).toBe("4");
    expect(due?.value).toBe("5");
    expect((card.querySelector("textarea") as HTMLTextAreaElement).value).toBe("Prior");
    await flushSelect(due!, "0");
    await click(button(card, "Save changes"));
    await flush(async () => {});
    expect(update).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledWith("r1", { action: "edit", judgeInstructions: "Prior", timeLimitSeconds: 240, dueInDays: null });
  });

  it("never shows a due date shorter than one day", async () => {
    await open({ loadBoard: async () => board({ judging: [draft({ status: "assigned", dueAt: Math.floor(Date.now() / 1000) - 3600 })] }) });
    const selects = Array.from(mounted!.container.querySelectorAll("select")) as HTMLSelectElement[];
    expect(selects[1]?.value).toBe("1");
  });

  it("skips a debater", async () => {
    const update = vi.fn(async () => draft({ status: "skipped" }));
    await open({ loadBoard: async () => board({ judging: [draft()] }), update });
    await click(button(mounted!.container, "Skip this debater"));
    await flush(async () => {});
    expect(update).toHaveBeenCalledWith("r1", { action: "skip" });
    expect(text()).toContain("Skipped");
    expect(Array.from(mounted!.container.querySelectorAll("button")).some((b) => b.textContent === "Skip this debater")).toBe(false);
  });

  it("shows an update failure on the card", async () => {
    const update = vi.fn(async () => {
      throw new Error("Not allowed.");
    });
    await open({ loadBoard: async () => board({ judging: [draft()] }), update });
    await click(button(mounted!.container, "Skip this debater"));
    await flush(async () => {});
    expect(alerts()).toEqual(["Not allowed."]);
    expect(text()).toContain("Draft");
  });

  it("assigns every draft on a round at once, leaving assigned and skipped redos alone", async () => {
    const update = vi.fn(async (id: string) => draft({ id, status: "assigned" }));
    await open({
      loadBoard: async () => board({ judging: [draft({ id: "a" }), draft({ id: "b" }), draft({ id: "c", status: "assigned" }), draft({ id: "d", status: "skipped" })] }),
      update,
    });
    await click(button(mounted!.container, "Assign all drafts"));
    await flush(async () => {});
    expect(update.mock.calls).toEqual([
      ["a", { action: "assign" }],
      ["b", { action: "assign" }],
    ]);
    expect(text()).not.toContain("Assign all drafts");
  });

  it("stops assigning at the first failure and says so", async () => {
    const update = vi.fn(async (id: string) => {
      if (id === "b") throw new Error("Can't assign b.");
      return draft({ id, status: "assigned" });
    });
    await open({ loadBoard: async () => board({ judging: [draft({ id: "a" }), draft({ id: "b" }), draft({ id: "c" })] }), update });
    await click(button(mounted!.container, "Assign all drafts"));
    await flush(async () => {});
    expect(update.mock.calls.map(([id]) => id)).toEqual(["a", "b"]);
    expect(alerts()).toEqual(["Can't assign b."]);
  });

  it("uses a generic message when assigning fails without one", async () => {
    const update = vi.fn(async () => {
      throw 42;
    });
    await open({ loadBoard: async () => board({ judging: [draft()] }), update });
    await click(button(mounted!.container, "Assign all drafts"));
    await flush(async () => {});
    expect(alerts()).toEqual(["Could not assign every redo."]);
  });

  it("hides Assign all drafts when no redo on the round is still a draft", async () => {
    await open({ loadBoard: async () => board({ judging: [draft({ status: "assigned" })] }) });
    expect(text()).not.toContain("Assign all drafts");
  });

  it("groups drafts by round", async () => {
    await open({
      loadBoard: async () =>
        board({
          judging: [draft({ id: "a" }), draft({ id: "b", roundKey: "judge:8", roundTitle: "TOC — Finals" }), draft({ id: "c" })],
        }),
    });
    const headings = Array.from(mounted!.container.querySelectorAll("h3")).map((el) => el.textContent);
    expect(headings).toEqual(["Glenbrooks — Octos", "TOC — Finals"]);
  });
});

describe("a judge's review queue", () => {
  const submitted = (extra: Partial<RebuttalRedo> = {}) =>
    redo({ status: "submitted", viewerRole: "judge", submittedAt: 1_700_000_000, submissionText: "My outline", ...extra });

  it("shows the recording, the outline and what was assigned, and keeps Send disabled until rated with feedback", async () => {
    await open({ loadBoard: async () => board({ judging: [submitted({ hasAudio: true, judgeInstructions: "Go for the DA" })] }) });
    expect(text()).toContain("To review (1)");
    expect(text()).toContain(`turned in ${new Date(1_700_000_000_000).toLocaleDateString()}`);
    expect(mounted!.container.querySelector('audio[aria-label="Nia\'s redo"]')).toBeTruthy();
    const outline = Array.from(mounted!.container.querySelectorAll("details")).find((d) => d.textContent?.includes("My outline"));
    expect(outline?.open).toBe(false);
    expect(text()).toContain("What you assigned");
    expect(text()).toContain("Go for the DA");

    const send = () => button(mounted!.container, "Send feedback");
    expect(send().disabled).toBe(true);
    await type(mounted!.container.querySelector('[aria-label="Feedback for Nia"]') as HTMLTextAreaElement, "Nice");
    expect(send().disabled).toBe(true);
    await click(mounted!.container.querySelector('[aria-label="1 star"]')!);
    expect(send().disabled).toBe(false);
    expect(mounted!.container.querySelector('[aria-label="1 star"]')?.getAttribute("aria-checked")).toBe("true");
    await type(mounted!.container.querySelector('[aria-label="Feedback for Nia"]') as HTMLTextAreaElement, "   ");
    expect(send().disabled).toBe(true);
  });

  it("opens the outline when there is no recording, and omits what isn't there", async () => {
    await open({ loadBoard: async () => board({ judging: [submitted({ submittedAt: null })] }) });
    expect(mounted!.container.querySelector("audio")).toBeNull();
    const outline = Array.from(mounted!.container.querySelectorAll("details")).find((d) => d.textContent?.includes("My outline"));
    expect(outline?.open).toBe(true);
    expect(text()).toContain("turned in ");
    expect(text()).not.toContain("Invalid Date");
  });

  it("hides the outline section when the debater wrote none", async () => {
    await open({ loadBoard: async () => board({ judging: [submitted({ submissionText: "", hasAudio: true })] }) });
    expect(text()).not.toContain("Outline");
  });

  it("lists reviewed redos under a collapsed section with Update feedback", async () => {
    const update = vi.fn(async () => redo({ status: "reviewed", viewerRole: "judge", feedback: "Better", rating: 5 }));
    await open({
      loadBoard: async () => board({ judging: [submitted({ id: "x", status: "reviewed", feedback: "Good", rating: 3, submittedAt: 5 })] }),
      update,
    });
    expect(text()).not.toContain("To review");
    expect(text()).toContain("Reviewed (1)");
    const summary = mounted!.container.querySelector("details > summary") as HTMLElement;
    expect(summary.textContent).toBe("Reviewed (1)");
    expect(text()).toContain("Reviewed");
    expect((mounted!.container.querySelector('[aria-label="Feedback for Nia"]') as HTMLTextAreaElement).value).toBe("Good");
    expect(mounted!.container.querySelector('[aria-label="3 stars"]')?.getAttribute("aria-checked")).toBe("true");
    await click(mounted!.container.querySelector('[aria-label="5 stars"]')!);
    await click(button(mounted!.container, "Update feedback"));
    await flush(async () => {});
    expect(update).toHaveBeenCalledWith("x", { action: "review", feedback: "Good", rating: 5 });
  });

  it("shows a failed review and keeps the card", async () => {
    const update = vi.fn(async () => {
      throw new Error("Already closed.");
    });
    await open({ loadBoard: async () => board({ judging: [submitted()] }), update });
    await type(mounted!.container.querySelector('[aria-label="Feedback for Nia"]') as HTMLTextAreaElement, "Good work");
    await click(mounted!.container.querySelector('[aria-label="3 stars"]')!);
    await click(button(mounted!.container, "Send feedback"));
    await flush(async () => {});
    expect(alerts()).toEqual(["Already closed."]);
    expect(text()).toContain("To review (1)");
  });
});

describe("drafting rounds", () => {
  it("lists other rounds the judge sat on and drafts one on demand, then reloads", async () => {
    const generate = vi.fn(async (_round: unknown) => ({ redos: [], created: true }));
    const loadBoard = vi.fn(async () => board({ judging: [redo({ status: "draft", viewerRole: "judge", roundKey: "judge:1" })] }));
    const old = judged({ id: 5, title: "Old round", timestamp: 1 });
    await open({ loadBoard, generate, loadRounds: async () => ({ rounds: [old], flows: [] }) });
    expect(text()).toContain("Other rounds you judged");
    expect(generate).not.toHaveBeenCalled();
    await click(button(mounted!.container, "Draft redos"));
    await flush(async () => {});
    expect(generate).toHaveBeenCalledTimes(1);
    expect(generate.mock.calls[0]?.[0]).toMatchObject({ roundId: "5", roundTitle: "Old round" });
    expect(loadBoard).toHaveBeenCalledTimes(2);
  });

  it("shows progress while drafting and disables the other draft buttons", async () => {
    let finish: (value: { redos: never[]; created: boolean }) => void = () => {};
    const generate = vi.fn(() => new Promise<{ redos: never[]; created: boolean }>((resolve) => (finish = resolve)));
    const rounds = [judged({ id: 5, title: "One", timestamp: 1 }), judged({ id: 6, title: "Two", timestamp: 2 })];
    await open({ loadBoard: async () => board(), generate: generate as never, loadRounds: async () => ({ rounds, flows: [] }) });
    const [first, second] = Array.from(mounted!.container.querySelectorAll("button")).filter((b) => b.textContent === "Draft redos");
    await click(second!);
    expect(text()).toContain("Drafting rebuttal redos from your flow…");
    expect(first?.disabled).toBe(true);
    expect(second?.disabled).toBe(true);
    await flush(async () => finish({ redos: [], created: true }));
    expect(text()).not.toContain("Drafting rebuttal redos");
    expect(Array.from(mounted!.container.querySelectorAll("li span.truncate")).map((el) => el.textContent)).toEqual(["Two", "One"]);
  });

  it("reports a draft failure from the server, or a generic one", async () => {
    const generate = vi
      .fn()
      .mockRejectedValueOnce(new Error("The model is busy."))
      .mockRejectedValueOnce("nope");
    await open({ loadBoard: async () => board(), generate, loadRounds: async () => ({ rounds: [judged({ timestamp: 1 })], flows: [] }) });
    await click(button(mounted!.container, "Draft redos"));
    await flush(async () => {});
    expect(alerts()).toEqual(["The model is busy."]);
    await click(button(mounted!.container, "Draft redos"));
    await flush(async () => {});
    expect(alerts()).toEqual(["Could not draft redos for this round."]);
  });

  it("limits the list of other rounds to ten", async () => {
    const rounds = Array.from({ length: 12 }, (_, i) => judged({ id: 100 + i, title: `Round ${i}`, timestamp: i + 1 }));
    await open({ loadBoard: async () => board(), loadRounds: async () => ({ rounds, flows: [] }), generate: vi.fn() });
    expect(Array.from(mounted!.container.querySelectorAll("button")).filter((b) => b.textContent === "Draft redos")).toHaveLength(10);
  });

  it("ignores rounds the viewer didn't judge or that have no debater emails", async () => {
    const rounds = [
      judged({ id: 1, judges: ["someone@else.com"] }),
      judged({ id: 2, debaters: { aff: ["", " "], neg: [] } }),
      judged({ id: 3, debaters: undefined }),
      judged({ id: 4, judges: undefined }),
    ];
    const generate = vi.fn();
    await open({ loadBoard: async () => board(), loadRounds: async () => ({ rounds, flows: [] }), generate });
    expect(generate).not.toHaveBeenCalled();
    expect(text()).not.toContain("Redos you assign");
  });

  it("sorts rounds with no timestamp last", async () => {
    const rounds = [judged({ id: 1, title: "Undated", timestamp: undefined }), judged({ id: 2, title: "Dated", timestamp: 5 }), judged({ id: 3, title: "Newer", timestamp: 9 })];
    await open({ loadBoard: async () => board(), generate: vi.fn(), loadRounds: async () => ({ rounds, flows: [] }) });
    expect(Array.from(mounted!.container.querySelectorAll("li span.truncate")).map((el) => el.textContent)).toEqual(["Newer", "Dated", "Undated"]);
  });

  it("auto-drafts the newest recent round once, remembering it for the session", async () => {
    const generate = vi.fn(async () => ({ redos: [], created: true }));
    const rounds = [judged({ id: 1, title: "Older", timestamp: Date.now() - 3600_000 }), judged({ id: 2, title: "Newest", timestamp: Date.now() })];
    await open({ loadBoard: async () => board(), generate, loadRounds: async () => ({ rounds, flows: [] }) });
    expect(generate).toHaveBeenCalledTimes(1);
    expect((generate.mock.calls[0] as unknown[])[0]).toMatchObject({ roundId: "2" });
    expect(JSON.parse(sessionStorage.getItem("rebuttalRedosAutoDrafted") ?? "[]")).toEqual(["2"]);
  });

  it("skips auto-drafting for rounds that are old, already drafted, or already tried this session", async () => {
    sessionStorage.setItem("rebuttalRedosAutoDrafted", JSON.stringify(["3", 7]));
    const generate = vi.fn(async () => ({ redos: [], created: true }));
    const rounds = [
      judged({ id: 1, timestamp: Date.now() - 15 * 86400_000 }),
      judged({ id: 2 }),
      judged({ id: 3 }),
      judged({ id: 4, timestamp: undefined }),
    ];
    await open({
      loadBoard: async () => board({ judging: [redo({ status: "draft", viewerRole: "judge", roundKey: "judge:2" })] }),
      generate,
      loadRounds: async () => ({ rounds, flows: [] }),
    });
    expect(generate).not.toHaveBeenCalled();
    expect(sessionStorage.getItem("rebuttalRedosAutoDrafted")).toBe(JSON.stringify(["3", 7]));
  });

  it("starts fresh when the remembered list is unreadable or not a list", async () => {
    for (const stored of ["{not json", JSON.stringify({ a: 1 })]) {
      sessionStorage.setItem("rebuttalRedosAutoDrafted", stored);
      const generate = vi.fn(async () => ({ redos: [], created: true }));
      await open({ loadBoard: async () => board(), generate, loadRounds: async () => ({ rounds: [judged({ id: 11 })], flows: [] }) });
      expect(generate).toHaveBeenCalledTimes(1);
      await mounted?.unmount();
      mounted = null;
    }
  });

  it("still drafts when session storage is blocked", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const generate = vi.fn(async () => ({ redos: [], created: true }));
    await open({ loadBoard: async () => board(), generate, loadRounds: async () => ({ rounds: [judged()], flows: [] }) });
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it("builds the draft from the round's flow, its debaters and what the 1AR said", async () => {
    const generate = vi.fn(async (_round: unknown) => ({ redos: [], created: true }));
    const flow = { id: 3, roundId: 9, columns: ["1AR", "2NR"], children: [{ content: "Extend the link turn", children: [] }] };
    await open({ loadBoard: async () => board(), generate, loadRounds: async () => ({ rounds: [judged()], flows: [flow] }) });
    const body = generate.mock.calls[0]?.[0] as { speeches: Record<string, string>; debaters: unknown[]; format: string };
    expect(body.format).toBe("policy");
    expect(body.debaters).toEqual([
      { email: "a@x.com", side: "aff", position: 0 },
      { email: "n@x.com", side: "neg", position: 0 },
    ]);
    expect(body.speeches).toEqual({ "Aff 1AR": "- Extend the link turn" });
  });
});

describe("loadLocalRounds", () => {
  it("reads the rounds and flows stored in the browser", async () => {
    storage.items = { rounds: JSON.stringify([{ id: 1 }]), flows: JSON.stringify([{ id: 2 }]) };
    expect(await loadLocalRounds()).toEqual({ rounds: [{ id: 1 }], flows: [{ id: 2 }] });
  });

  it("treats missing or non-list data as empty", async () => {
    expect(await loadLocalRounds()).toEqual({ rounds: [], flows: [] });
    storage.items = { rounds: JSON.stringify({ id: 1 }), flows: JSON.stringify("x") };
    expect(await loadLocalRounds()).toEqual({ rounds: [], flows: [] });
  });

  it("returns nothing when storage is corrupt or can't hydrate", async () => {
    storage.items = { rounds: "{oops", flows: "[]" };
    expect(await loadLocalRounds()).toEqual({ rounds: [], flows: [] });
    storage.items = {};
    storage.hydrate = async () => {
      throw new Error("offline");
    };
    expect(await loadLocalRounds()).toEqual({ rounds: [], flows: [] });
  });
});

describe("default dependencies", () => {
  it("records Debater Level XP through the community package when none is injected", async () => {
    const update = vi.fn(async () => redo({ status: "submitted", submissionText: "x" }));
    await open({ loadBoard: async () => board({ assignments: [redo()] }), update });
    await type(mounted!.container.querySelector("textarea") as HTMLTextAreaElement, "x");
    await click(button(mounted!.container, "Turn in redo"));
    await flush(async () => {});
    expect(community.recordDebaterActivity).toHaveBeenCalledWith("rebuttal_redo");
  });

  it("fetches the board and rounds itself when nothing is injected", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(board()), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    try {
      mounted = await mount(createElement(RebuttalRedosPanel, { className: "extra" }));
      await flush(async () => {});
      expect(fetchMock).toHaveBeenCalledWith("/api/rebuttal-redos", { cache: "no-store" });
      expect(text()).toContain("0 fiat points");
      expect(mounted.container.firstElementChild?.className).toContain("extra");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("shows the sign-in message when the default board call is rejected with 401", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 401 })));
    try {
      mounted = await mount(createElement(RebuttalRedosPanel));
      await flush(async () => {});
      expect(text()).toContain("Sign in to get rebuttal redos");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

async function flushSelect(select: HTMLSelectElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!;
  await flush(() => {
    setter.call(select, value);
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
}
