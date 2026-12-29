// @vitest-environment jsdom
/**
 * @fileoverview Speech recordings kept per round: a speech recorded in a new
 * round moves the earlier round's audio and transcript to IndexedDB instead
 * of being added to it, that round gets them back when it records or views
 * the speech again, joins find both, and old rounds past the cap are dropped.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createFakeIndexedDb, type FakeIndexedDb } from "./helpers/fake-indexeddb";

type Store = typeof import("../src/recorder/speech-recording-store");
type Spoken = typeof import("../src/recorder/spoken-words-store");

let fake: FakeIndexedDb;
let store: Store;
let spoken: Spoken;

async function load(indexedDb: "fake" | "none" = "fake") {
  vi.resetModules();
  fake = createFakeIndexedDb();
  vi.stubGlobal("indexedDB", indexedDb === "fake" ? fake.factory : undefined);
  store = await import("../src/recorder/speech-recording-store");
  spoken = await import("../src/recorder/spoken-words-store");
}

function save(speech: string, audio: string, roundId?: string | null) {
  localStorage.setItem(
    `debate-recording-${speech}`,
    JSON.stringify({
      speechName: speech,
      speechLabel: speech,
      recordedAt: "2026-12-29T00:00:00.000Z",
      audio,
      durationSeconds: 60,
      ...(roundId !== undefined ? { roundId } : {}),
    }),
  );
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("belongsToRound", () => {
  it("matches the round, treats the practice id as no round, and lets untagged recordings match any round", async () => {
    await load();
    expect(store.belongsToRound({ roundId: "5" }, "5")).toBe(true);
    expect(store.belongsToRound({ roundId: "5" }, "6")).toBe(false);
    expect(store.belongsToRound({ roundId: "5" }, undefined)).toBe(false);
    expect(store.belongsToRound({ roundId: null }, undefined)).toBe(true);
    expect(store.belongsToRound({ roundId: null }, store.UNATTACHED_ROUND_ID)).toBe(true);
    expect(store.belongsToRound({ roundId: null }, "5")).toBe(false);
    expect(store.belongsToRound({}, "5")).toBe(true);
  });
});

describe("claimSpeechSlot", () => {
  it("moves another round's recording and transcript aside, and brings them back for that round", async () => {
    await load();
    save("1AC", "data:round-5", "5");
    spoken.appendSpokenSegment("1AC", "round five words", { start: 0, end: 1 }, { roundId: "5" });
    const saved = vi.fn();
    window.addEventListener(store.RECORDING_SAVED_EVENT, saved);

    expect(await store.claimSpeechSlot("1AC", "6")).toBe(true);
    expect(localStorage.getItem("debate-recording-1AC")).toBeNull();
    expect(spoken.loadSpokenTranscript("1AC")).toBeNull();
    expect(saved).toHaveBeenCalled();
    expect(store.hasRoundSpeechRecording("1AC", "5")).toBe(true);
    expect(store.hasRoundSpeechRecording("1AC", "6")).toBe(false);
    expect((await store.loadRoundSpeechRecordingAsync("1AC", "5"))?.audio).toBe("data:round-5");
    expect((await spoken.loadRoundSpokenTranscript("1AC", "5"))?.text).toBe("round five words");

    // Round 6 records its own 1AC; going back to round 5 swaps them.
    save("1AC", "data:round-6", "6");
    expect(await store.restoreRoundSpeech("1AC", "5")).toBe(true);
    expect(store.readSpeechRecording("1AC")?.audio).toBe("data:round-5");
    expect(spoken.loadSpokenTranscript("1AC", { roundId: "5" })?.text).toBe("round five words");
    expect(store.hasArchivedSpeech("1AC", "5")).toBe(false);
    expect((await store.loadRoundSpeechRecordingAsync("1AC", "6"))?.audio).toBe("data:round-6");
    window.removeEventListener(store.RECORDING_SAVED_EVENT, saved);
  });

  it("leaves the round's own recording, and one saved before rounds were kept, in place", async () => {
    await load();
    save("1AC", "data:mine", "5");
    expect(await store.claimSpeechSlot("1AC", "5")).toBe(true);
    expect(store.readSpeechRecording("1AC")?.audio).toBe("data:mine");

    save("1NC", "data:old");
    expect(await store.claimSpeechSlot("1NC", "5")).toBe(true);
    expect(store.readSpeechRecording("1NC")?.audio).toBe("data:old");
    expect(localStorage.getItem(store.ARCHIVE_INDEX_KEY)).toBeNull();
  });

  it("keeps the slot as it is when IndexedDB is missing", async () => {
    await load("none");
    save("1AC", "data:round-5", "5");
    expect(await store.claimSpeechSlot("1AC", "6")).toBe(false);
    expect(store.readSpeechRecording("1AC")?.audio).toBe("data:round-5");
  });

  it("does nothing on view when the round has no recording set aside", async () => {
    await load();
    save("1AC", "data:round-5", "5");
    expect(await store.restoreRoundSpeech("1AC", "6")).toBe(true);
    expect(store.readSpeechRecording("1AC")?.audio).toBe("data:round-5");
  });

  it("drops the oldest rounds past the cap", async () => {
    await load();
    vi.useFakeTimers({ toFake: ["Date"] });
    for (let round = 1; round <= store.MAX_ARCHIVED_ROUNDS + 2; round++) {
      vi.setSystemTime(Date.UTC(2026, 11, 1, 0, round));
      save("1AC", `data:${round}`, String(round));
      await store.claimSpeechSlot("1AC", String(round + 1));
    }
    expect(store.hasArchivedSpeech("1AC", "1")).toBe(false);
    expect(store.hasArchivedSpeech("1AC", "2")).toBe(false);
    expect(store.hasArchivedSpeech("1AC", "3")).toBe(true);
    expect(store.hasArchivedSpeech("1AC", String(store.MAX_ARCHIVED_ROUNDS + 2))).toBe(true);
    vi.useRealTimers();
    expect([...(fake.stores.values().next().value?.keys() ?? [])].some((k) => k.endsWith(":1:1AC"))).toBe(false);
  });
});

describe("spoken transcripts per round", () => {
  it("starts a new transcript instead of adding to another round's", async () => {
    await load();
    spoken.appendSpokenSegment("1AC", "first round", undefined, { roundId: "5" });
    const next = spoken.appendSpokenSegment("1AC", "second round", undefined, { roundId: "6" });
    expect(next?.text).toBe("second round");
    expect(next?.roundId).toBe("6");
    expect(spoken.loadSpokenWordCount("1AC", { roundId: "5" })).toBe(0);
    expect(spoken.loadSpokenWordCount("1AC", { roundId: "6" })).toBe(2);
    expect(spoken.loadSpokenWordCount("1AC")).toBe(2);
  });
});
