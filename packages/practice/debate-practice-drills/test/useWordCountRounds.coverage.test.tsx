// @vitest-environment jsdom
/**
 * @fileoverview `useWordCountRounds` lifecycle edge cases: unrelated storage
 * events, and the account merge or a delete settling after the host component
 * has unmounted.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { WordCountRoundRecord } from "@debate-ai/round/src/state/wordCountRounds";
import { flush } from "./helpers/mount";
import { renderHook, type RenderedHook } from "./helpers/render-hook";

const client = vi.hoisted(() => ({
  listSavedWordCountRounds: vi.fn<() => Promise<WordCountRoundRecord[] | null>>(),
  saveWordCountRoundToAccount: vi.fn<(record: WordCountRoundRecord) => Promise<void>>(),
  deleteSavedWordCountRoundFromAccount: vi.fn<(roundId: string) => Promise<void>>(),
}));
vi.mock("../src/round/word-count-rounds-client", () => ({
  ...client,
  loadSavedWordCountRounds: async () => {
    const records = await client.listSavedWordCountRounds();
    return records && { records, accountId: "alex" };
  },
}));

const round = (roundId: string, updatedAt = 1): WordCountRoundRecord => ({
  roundId,
  styleKey: "practicePublicForum",
  submittedSpeeches: [{ name: "AC", speaker: "A1", text: "Contention one." }],
  createdAt: 1,
  updatedAt,
});

type Hook = typeof import("../src/hooks/useWordCountRounds");
type State = typeof import("@debate-ai/round/src/state/wordCountRounds");
let hookModule: Hook;
let state: State;
let rendered: RenderedHook<ReturnType<Hook["useWordCountRounds"]>> | null = null;

beforeEach(async () => {
  localStorage.clear();
  vi.clearAllMocks();
  client.saveWordCountRoundToAccount.mockResolvedValue(undefined);
  client.deleteSavedWordCountRoundFromAccount.mockResolvedValue(undefined);
  vi.resetModules();
  hookModule = await import("../src/hooks/useWordCountRounds");
  state = await import("@debate-ai/round/src/state/wordCountRounds");
});

afterEach(async () => {
  await rendered?.unmount();
  rendered = null;
});

describe("useWordCountRounds lifecycle", () => {
  it("ignores storage events for unrelated keys but refreshes for its own", async () => {
    client.listSavedWordCountRounds.mockResolvedValue(null);
    rendered = await renderHook(() => hookModule.useWordCountRounds());
    await flush(async () => {});
    const { result } = rendered;
    expect(result.current.rounds).toEqual([]);

    state.adoptWordCountRound(round("late"));
    await flush(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: "unrelated" }));
    });
    expect(result.current.rounds).toEqual([]);
    await flush(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: "wordCountRounds" }));
    });
    expect(result.current.rounds?.map((r) => r.roundId)).toEqual(["late"]);
  });

  it("still merges the account into local storage when the host unmounts before the merge lands", async () => {
    let resolveList!: (rounds: WordCountRoundRecord[] | null) => void;
    client.listSavedWordCountRounds.mockReturnValue(new Promise((resolve) => (resolveList = resolve)));
    rendered = await renderHook(() => hookModule.useWordCountRounds());
    const { result } = rendered;
    expect(result.current.synced).toBe(false);

    await rendered.unmount();
    rendered = null;
    await flush(async () => resolveList([round("remote")]));

    expect(state.getWordCountRound("remote")?.roundId).toBe("remote");
    expect(result.current.synced).toBe(false);
    expect(result.current.syncNotice).toBe("");
  });

  it("does not report a failed account delete into an unmounted host", async () => {
    client.listSavedWordCountRounds.mockResolvedValue([]);
    let rejectDelete!: (error: Error) => void;
    client.deleteSavedWordCountRoundFromAccount.mockReturnValue(new Promise((_, reject) => (rejectDelete = reject)));
    rendered = await renderHook(() => hookModule.useWordCountRounds());
    await flush(async () => {});
    const { result } = rendered;
    await flush(() => result.current.saveRound(round("gone")));
    await flush(() => result.current.deleteRound("gone"));
    expect(client.deleteSavedWordCountRoundFromAccount).toHaveBeenCalledWith("gone");

    await rendered.unmount();
    rendered = null;
    await flush(async () => rejectDelete(new Error("offline")));

    expect(result.current.accountDeleteError).toBe("");
    expect(state.getWordCountRound("gone")).toBeUndefined();
  });
});
