/**
 * Unit tests for editor helpers that Codecov showed as nearly uncovered:
 * autofill ignore stamps, autosave path prefs, host identity, pairing
 * identifiers, inbox sanitizers, round-mode hashing/report, voice cleanup
 * gates, collab role/prefetch helpers, and a few AI prompt formatters.
 */

import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { EditorState, TextSelection } from "prosemirror-state";
import { Fragment, Slice } from "prosemirror-model";
import { schema, newHeadingId } from "../src/schema/index.js";
import { AUTOFILL_IGNORE_ATTRS, suppressAutofill } from "../src/editor/autofill-ignore.js";
import { isAutosaveOnForPath, setAutosaveForPath } from "../src/editor/autosave-prefs-store.js";
import { getElectronHost, getHost, isMacHost, isSameOpenHandle, isWindowsHost } from "../src/editor/host/index.js";
import { BrowserHost } from "../src/editor/host/browser-host.js";
import {
  generateGroupId,
  looksLikePairingCode,
  normalizePairingCode,
} from "../src/editor/pairing/pairing-ids.js";
import { cleanSubject, SUBJECT_MAX_LENGTH } from "../src/editor/pairing/send-subject.js";
import { bundleSendItems } from "../src/editor/pairing/send-bundle.js";
import {
  PAIRING_MIRROR_ERRORS,
  pairingMirrorEndedText,
  pairingMirrorStatusText,
} from "../src/editor/pairing/mirror-text.js";
import {
  cleanInboxNote,
  cleanInboxTag,
  cleanInboxTags,
  INBOX_TAG_MAX_LENGTH,
  type InboxItem,
} from "../src/editor/pairing/inbox-store.js";
import { quickCardFromInboxItem } from "../src/editor/pairing/inbox-to-quick-card.js";
import {
  applyInboxFilter,
  filterCount,
  filterIsActive,
  NO_FILTER,
  searchInbox,
} from "../src/editor/pairing/inbox-search.js";
import { appendReceiveRowContent } from "../src/editor/pairing/receive-row.js";
import {
  buildRoomInviteItem,
  parseRoomInvite,
  roomInviteFloor,
  ROOM_INVITE_ITEM_TYPE,
} from "../src/editor/pairing/room-invite.js";
import { refuseInDownfile } from "../src/editor/downfile/downfile-flag.js";
import { machineIdForCode, sha256Hex } from "../src/editor/round-mode/round-hash.js";
import { formatElapsed, roundExcerpt, splitLog } from "../src/editor/round-mode/round-store.js";
import { formatRoundTime, renderRoundReport } from "../src/editor/round-mode/round-report.js";
import {
  decodeDeclaration,
  describeTransaction,
  encodeDeclaration,
  headingAbove,
} from "../src/editor/round-mode/session-log.js";
import { cleanupEnabled, cleanupTranscript } from "../src/editor/voice/cleanup.js";
import { requestVoiceCalibration, setVoiceCalibrationOpener } from "../src/editor/voice/hooks.js";
import { capitalizeForContext, transformDictation } from "../src/editor/voice/dictation-text.js";
import { learnAliases, matchCommand, matchPhrase, normalizeTranscript, SLEEP_PHRASES } from "../src/editor/voice/vocabulary.js";
import { roleCanEdit } from "../src/editor/collab/session-role.js";
import { roomUnreadable, UnreadableRoomError } from "../src/editor/collab/room-readable.js";
import { countHollowEntries, purgeHollowEntries } from "../src/editor/collab/hollow-entries.js";
import { plannedReorderMoves } from "../src/editor/collab/reorder-moves.js";
import { roomIdFromShareCode } from "../src/editor/collab/collab-prefetch.js";
import {
  buildExplainContext,
  formatExplainFirstTurn,
  formatExplainPrompt,
  hasAiMention,
} from "../src/editor/ai/explain-context.js";
import { cycleActivityText, makeActivityStage } from "../src/editor/ai/activity-cycler.js";
import { settings } from "../src/editor/settings.js";
import { LoroDoc, LoroMap } from "loro-crdt";
import type { QuickCard } from "../src/editor/quick-cards-store.js";

function card(tag: string, body: string) {
  return schema.nodes["card"]!.createChecked(null, [
    schema.nodes["tag"]!.create({ id: newHeadingId() }, schema.text(tag)),
    schema.nodes["card_body"]!.create(null, schema.text(body)),
  ]);
}

function inboxItem(partial: Partial<InboxItem> & Pick<InboxItem, "id" | "label">): InboxItem {
  const slice = new Slice(Fragment.from(card(partial.label, "body text")), 0, 0);
  return {
    type: "card",
    sliceJson: slice.toJSON(),
    senderName: "Alex",
    senderCode: "cmk1.AAA",
    receivedAt: Date.now(),
    read: false,
    ...partial,
  };
}

afterEach(() => {
  document.body.innerHTML = "";
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("autofill-ignore", () => {
  it("exports the vendor skip hints as an attribute string", () => {
    expect(AUTOFILL_IGNORE_ATTRS).toContain('autocomplete="off"');
    expect(AUTOFILL_IGNORE_ATTRS).toContain("data-1p-ignore");
    expect(AUTOFILL_IGNORE_ATTRS).toContain('data-lpignore="true"');
    expect(AUTOFILL_IGNORE_ATTRS).toContain("data-bwignore");
    expect(AUTOFILL_IGNORE_ATTRS).toContain('data-form-type="other"');
  });

  it("stamps the same hints onto a created input", () => {
    const input = document.createElement("input");
    suppressAutofill(input);
    expect(input.getAttribute("autocomplete")).toBe("off");
    expect(input.hasAttribute("data-1p-ignore")).toBe(true);
    expect(input.getAttribute("data-lpignore")).toBe("true");
    expect(input.hasAttribute("data-bwignore")).toBe(true);
    expect(input.getAttribute("data-form-type")).toBe("other");
  });
});

describe("autosave-prefs-store", () => {
  it("treats a missing, empty, or non-string path as off", () => {
    expect(isAutosaveOnForPath(undefined)).toBe(false);
    expect(isAutosaveOnForPath("")).toBe(false);
    expect(isAutosaveOnForPath(12)).toBe(false);
    expect(isAutosaveOnForPath("/docs/a.cmir")).toBe(false);
  });

  it("remembers only paths that were turned on", () => {
    setAutosaveForPath("/docs/a.cmir", true);
    setAutosaveForPath("/docs/b.cmir", true);
    expect(isAutosaveOnForPath("/docs/a.cmir")).toBe(true);
    setAutosaveForPath("/docs/a.cmir", false);
    expect(isAutosaveOnForPath("/docs/a.cmir")).toBe(false);
    expect(isAutosaveOnForPath("/docs/b.cmir")).toBe(true);
  });

  it("ignores writes for unsaved or web handles, and survives corrupt storage", () => {
    setAutosaveForPath(null, true);
    setAutosaveForPath("", true);
    expect(localStorage.getItem("pmd-autosave-paths")).toBeNull();
    localStorage.setItem("pmd-autosave-paths", "{not json");
    expect(isAutosaveOnForPath("/docs/a.cmir")).toBe(false);
    localStorage.setItem("pmd-autosave-paths", JSON.stringify({ no: "array" }));
    expect(isAutosaveOnForPath("/docs/a.cmir")).toBe(false);
    localStorage.setItem("pmd-autosave-paths", JSON.stringify(["/docs/a.cmir", 3, null]));
    expect(isAutosaveOnForPath("/docs/a.cmir")).toBe(true);
  });

  it("is a no-op when turning a path on or off that is already in that state", () => {
    setAutosaveForPath("/docs/a.cmir", true);
    const first = localStorage.getItem("pmd-autosave-paths");
    setAutosaveForPath("/docs/a.cmir", true);
    expect(localStorage.getItem("pmd-autosave-paths")).toBe(first);
    setAutosaveForPath("/docs/missing.cmir", false);
    expect(isAutosaveOnForPath("/docs/a.cmir")).toBe(true);
  });
});

describe("host identity", () => {
  it("always resolves the browser host in this web build", () => {
    expect(getHost()).toBeInstanceOf(BrowserHost);
    expect(getHost().kind).toBe("browser");
    expect(getElectronHost()).toBeNull();
    expect(isWindowsHost()).toBe(false);
    expect(isMacHost()).toBe(false);
  });

  it("compares open handles by identity, path, or isSameEntry", async () => {
    expect(await isSameOpenHandle(null, "a")).toBe(false);
    expect(await isSameOpenHandle("a", "a")).toBe(true);
    expect(await isSameOpenHandle("a", "b")).toBe(false);
    const handle = { isSameEntry: async (other: unknown) => other === handle };
    expect(await isSameOpenHandle(handle, handle)).toBe(true);
    const other = {
      isSameEntry: async () => {
        throw new Error("gone");
      },
    };
    expect(await isSameOpenHandle(other, handle)).toBe(false);
    expect(await isSameOpenHandle({ nope: true }, { nope: true })).toBe(false);
  });
});

describe("BrowserHost", () => {
  it("reports browser capabilities and stats a file handle", async () => {
    const host = new BrowserHost();
    expect(host.kind).toBe("browser");
    expect(host.isAppQuitting()).toBe(true);
    expect(await host.arrangeWindows()).toBeNull();
    expect(await host.isFirstWindow()).toBe(true);
    expect(await host.statFile(null)).toBeNull();
    expect(await host.statFile({})).toBeNull();
    const file = new File(["hello"], "card.docx", { lastModified: 42 });
    expect(await host.statFile({ getFile: async () => file })).toEqual({ mtimeMs: 42, size: 5 });
    expect(
      await host.statFile({
        getFile: async () => {
          throw new Error("missing");
        },
      }),
    ).toBeNull();
  });

  it("asks for write permission only when the handle can write", async () => {
    const host = new BrowserHost();
    expect(await host.ensureWritable(null)).toBe(false);
    expect(await host.ensureWritable({ createWritable: async () => ({ write: async () => {}, close: async () => {} }) })).toBe(
      true,
    );
    const granted = {
      createWritable: async () => ({ write: async () => {}, close: async () => {} }),
      queryPermission: async () => "granted" as PermissionState,
      requestPermission: async () => "granted" as PermissionState,
    };
    expect(await host.ensureWritable(granted)).toBe(true);
    const denied = {
      createWritable: async () => ({ write: async () => {}, close: async () => {} }),
      queryPermission: async () => "prompt" as PermissionState,
      requestPermission: async () => "denied" as PermissionState,
    };
    expect(await host.ensureWritable(denied)).toBe(false);
    const throws = {
      createWritable: async () => ({ write: async () => {}, close: async () => {} }),
      queryPermission: async () => "prompt" as PermissionState,
      requestPermission: async () => {
        throw new Error("no gesture");
      },
    };
    expect(await host.ensureWritable(throws)).toBe(false);
  });

  it("round-trips a crash-recovery journal through IndexedDB", async () => {
    const host = new BrowserHost();
    if (!host.journalsSupported) return;
    const entry = {
      uid: "doc-1",
      filename: "round.cmir",
      handle: null,
      format: "cmir" as const,
      bytes: new Uint8Array([1, 2, 3]),
      savedAt: new Date().toISOString(),
    };
    await host.writeJournal(entry);
    const all = await host.readJournals();
    expect(all.some((j) => j.uid === "doc-1")).toBe(true);
    await host.deleteJournal("doc-1");
    expect((await host.readJournals()).some((j) => j.uid === "doc-1")).toBe(false);
  });

  it("saves through a download link when the File System Access picker is absent", async () => {
    const host = new BrowserHost();
    const create = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:test");
    const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const click = vi.fn();
    const orig = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
      const el = orig(tag);
      if (tag === "a") el.click = click;
      return el;
    });
    const result = await host.saveAs("speech.docx", new Uint8Array([9, 9]));
    expect(result).toEqual({ name: "speech.docx" });
    expect(click).toHaveBeenCalled();
    expect(create).toHaveBeenCalled();
    expect(revoke).toHaveBeenCalledWith("blob:test");
  });

  it("starts, logs, and ends a web Round Mode ledger", async () => {
    const host = new BrowserHost();
    const started = JSON.parse(
      await host.applyRoundOp({ op: "start", at: 1_700_000_000_000, id: "r1", info: { version: "t", edition: "web", platform: "test" } }),
    ) as { active: { id: string } | null };
    expect(started.active?.id).toBe("r1");
    await host.applyRoundOp({ op: "append", at: 1_700_000_000_100, entry: { k: "note", text: "hello" } });
    const log = await host.readRoundLog();
    expect(log).toContain("hello");
    const ended = JSON.parse(await host.applyRoundOp({ op: "stop", at: 1_700_000_000_200 })) as { active: unknown };
    expect(ended.active).toBeNull();
    expect(await host.readRoundLog()).toBe("");
  });
});

describe("pairing identifiers and send helpers", () => {
  it("normalizes pairing codes and mints local group ids", () => {
    expect(normalizePairingCode("  cmk1.abc  def ")).toBe("cmk1.abcdef");
    expect(looksLikePairingCode("cmk1.x")).toBe(true);
    expect(looksLikePairingCode("cmk1.")).toBe(false);
    expect(looksLikePairingCode("nope")).toBe(false);
    expect(generateGroupId()).toMatch(/^grp-[23456789abcdefghjklmnpqrstuvwxyz]{8}$/);
  });

  it("cleans a send subject to one trimmed line", () => {
    expect(cleanSubject(12)).toBe("");
    expect(cleanSubject("  hello\nworld  ")).toBe("hello world");
    expect(cleanSubject("x".repeat(SUBJECT_MAX_LENGTH + 10)).length).toBe(SUBJECT_MAX_LENGTH);
  });

  it("bundles closed slices into one wire item and leaves open slices alone", () => {
    const a = new Slice(Fragment.from(card("One", "aaa")), 0, 0);
    const b = new Slice(Fragment.from(card("Two", "bbb")), 0, 0);
    const bundled = bundleSendItems([
      { slice: a, type: "card", label: "One" },
      { slice: b, type: "card", label: "Two" },
    ]);
    expect(bundled).toHaveLength(1);
    expect(bundled[0]!.label).toBe("One + 1 more");
    const open = new Slice(Fragment.from(schema.text("hi")), 1, 1);
    const split = bundleSendItems([
      { slice: open, type: "text", label: "hi" },
      { slice: open, type: "text", label: "hi" },
    ]);
    expect(split).toHaveLength(2);
    expect(bundleSendItems([{ slice: a, type: "card", label: "One" }])).toHaveLength(1);
  });

  it("describes inbox mirroring states and failures", () => {
    expect(pairingMirrorStatusText({ state: "none", partnerCode: "", partnerLabel: "", paused: false })).toBe("Not mirrored");
    expect(pairingMirrorStatusText({ state: "pending", partnerCode: "x", partnerLabel: "", paused: false })).toMatch(/Waiting/);
    expect(pairingMirrorStatusText({ state: "active", partnerCode: "x", partnerLabel: "Pat", paused: false })).toBe(
      "Mirroring with Pat",
    );
    expect(pairingMirrorStatusText({ state: "active", partnerCode: "x", partnerLabel: "", paused: true })).toMatch(/paused/);
    expect(PAIRING_MIRROR_ERRORS.badCode).toMatch(/pairing code/);
    expect(pairingMirrorEndedText("partner")).toMatch(/other machine/);
    expect(pairingMirrorEndedText("expired")).toMatch(/didn/);
    expect(pairingMirrorEndedText("unknown")).toMatch(/off/);
  });
});

describe("inbox sanitizers, search, and quick cards", () => {
  it("cleans tags and notes", () => {
    expect(cleanInboxTag(1)).toBe("");
    expect(cleanInboxTag("  Aff   Case  ")).toBe("Aff Case");
    expect(cleanInboxTag("x".repeat(INBOX_TAG_MAX_LENGTH + 5)).length).toBe(INBOX_TAG_MAX_LENGTH);
    expect(cleanInboxTags("nope")).toEqual([]);
    expect(cleanInboxTags(["Aff", "aff", "", "Neg"])).toEqual(["Aff", "Neg"]);
    expect(cleanInboxNote("  keep me  \n")).toBe("  keep me");
    expect(cleanInboxNote(null)).toBe("");
  });

  it("searches and filters inbox items by subject, sender, and recency", () => {
    const now = Date.now();
    const items = [
      inboxItem({ id: "1", label: "Warming", subject: "Ocean heat", receivedAt: now, tags: ["aff"] }),
      inboxItem({ id: "2", label: "Old card", senderName: "Blair", senderCode: "cmk1.BBB", receivedAt: now - 40 * 86400000 }),
    ];
    const hits = searchInbox(items, "ocean", (item) => item.senderName);
    expect(hits[0]?.item.id).toBe("1");
    expect(hits[0]?.rank).toBe("subject");
    expect(searchInbox(items, "   ", (item) => item.senderName)).toEqual([]);
    expect(filterIsActive(NO_FILTER)).toBe(false);
    expect(filterCount({ senders: ["cmk1.AAA"], recency: "week", tags: ["aff"] })).toBe(3);
    expect(applyInboxFilter(items, { senders: ["cmk1.AAA"], recency: "any", tags: [] }, now).map((i) => i.id)).toEqual(["1"]);
    expect(applyInboxFilter(items, { senders: [], recency: "month", tags: [] }, now).map((i) => i.id)).toEqual(["1"]);
    expect(applyInboxFilter(items, { senders: [], recency: "any", tags: ["AFF"] }, now).map((i) => i.id)).toEqual(["1"]);
  });

  it("builds a quick card from a received item and reuses an identical one", () => {
    const item = inboxItem({ id: "q1", label: "Fallback", subject: "Named card", tags: ["k"], note: "keep" });
    const first = quickCardFromInboxItem(item, []);
    expect(first.kind).toBe("new");
    if (first.kind !== "new") throw new Error("expected new");
    expect(first.card.name).toBe("Named card");
    const again = quickCardFromInboxItem(item, [first.card]);
    expect(again.kind).toBe("existing");
    const clash: QuickCard = { ...first.card, id: "other", contentJson: { different: true } };
    const renamed = quickCardFromInboxItem(item, [clash]);
    expect(renamed.kind).toBe("new");
    if (renamed.kind !== "new") throw new Error("expected new");
    expect(renamed.card.name).toBe("Named card (2)");
    expect(quickCardFromInboxItem({ ...item, sliceJson: { content: [{ type: "nope" }] } }, []).kind).toBe("unreadable");
  });

  it("draws a receive row and recognizes a room invite", () => {
    const row = document.createElement("div");
    appendReceiveRowContent(row, { type: "card", label: "Tag", sliceJson: {} }, "Alex · now");
    expect(row.textContent).toContain("Tag");
    const invite = buildRoomInviteItem({ shareCode: "cmshare1.room.key", title: "Round" });
    expect(invite.type).toBe(ROOM_INVITE_ITEM_TYPE);
    expect(parseRoomInvite(invite)?.title).toBe("Round");
    expect(parseRoomInvite({ type: "card", sliceJson: invite.sliceJson })).toBeNull();
    expect(parseRoomInvite({ type: ROOM_INVITE_ITEM_TYPE, sliceJson: { shareCode: "nope" } })).toBeNull();
    expect(roomInviteFloor("list")).toBeTruthy();
    expect(roomInviteFloor("movable")).toBeTruthy();
    expect(roomInviteFloor("list", "view")).toBeTruthy();
  });
});

describe("downfile flag, round hash, and round report", () => {
  it("does not refuse commands outside a Downfile window", () => {
    expect(refuseInDownfile("Send")).toBe(false);
  });

  it("hashes text and derives a machine id from a pairing code", async () => {
    expect(await sha256Hex("abc")).toHaveLength(64);
    expect(await machineIdForCode("not-a-code")).toBe("");
    const raw = btoa("public-key-bytes").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    const id = await machineIdForCode(`cmk1.${raw}`);
    expect(id.length).toBeGreaterThan(8);
    expect(await machineIdForCode(`cmk1.${raw}`)).toBe(id);
    expect(await machineIdForCode("cmk1.!!!")).toBe("");
  });

  it("formats elapsed time, excerpts, and a round report", () => {
    expect(splitLog("a\n\nb\n")).toEqual(["a", "b"]);
    expect(roundExcerpt("  hello   world  ")).toBe("hello world");
    expect(roundExcerpt("x".repeat(250)).endsWith("…")).toBe(true);
    expect(formatElapsed(0)).toBe("less than a minute");
    expect(formatElapsed(5 * 60000)).toBe("5 min");
    expect(formatElapsed(2 * 3600000 + 3 * 60000)).toBe("2 h 3 min");
    expect(formatElapsed(26 * 3600000)).toMatch(/1 d/);
    expect(formatRoundTime(Date.UTC(2026, 0, 2, 3, 4, 5))).toMatch(/UTC/);
    const report = renderRoundReport({
      active: { id: "r1", startedAt: 1_700_000_000_000, count: 1, head: "abc" },
      lines: [JSON.stringify({ n: 1, t: 1_700_000_000_100, k: "note", text: "hi" })],
      verdict: { ok: true },
      past: [],
      now: 1_700_000_100_000,
      app: { version: "t", edition: "web", platform: "test" },
      contactForRid: () => null,
      contactForCode: () => null,
    });
    expect(report.length).toBeGreaterThan(20);
  });
});

describe("round session log helpers", () => {
  it("encodes and decodes a participant declaration", () => {
    expect(decodeDeclaration(encodeDeclaration("rid1", "  Pat   Lee  "))).toEqual({ rid: "rid1", name: "Pat Lee" });
    expect(decodeDeclaration("no-newline")).toEqual({ rid: "", name: "no-newline" });
    expect(decodeDeclaration(3)).toBeNull();
  });

  it("finds the heading above a position and describes an insert", () => {
    const doc = schema.nodes["doc"]!.createChecked(null, [
      schema.nodes["block"]!.create({ id: newHeadingId() }, schema.text("Economy")),
      schema.nodes["paragraph"]!.create(null, schema.text("hello")),
    ]);
    expect(headingAbove(doc, 3)).toBe("Economy");
    const state = EditorState.create({ doc });
    const tr = state.tr.insertText("!", 8);
    const change = describeTransaction(tr);
    expect(change.ins).toBeGreaterThan(0);
    expect(change.insText).toContain("!");
  });
});

describe("voice helpers", () => {
  beforeEach(() => {
    settings.set("voiceCleanupEnabled", false);
    settings.set("aiFeaturesEnabled", false);
    settings.set("anthropicApiKey", "");
  });

  it("leaves cleanup off without a key, and returns the raw transcript", async () => {
    expect(cleanupEnabled()).toBe(false);
    expect(await cleanupTranscript("  um hello  ", { before: "", names: [] })).toBe("um hello");
    expect(await cleanupTranscript("   ", { before: "", names: [] })).toBe("");
  });

  it("opens calibration only after an editor registers a handler", () => {
    setVoiceCalibrationOpener(null);
    expect(requestVoiceCalibration()).toBe(false);
    let opened = false;
    setVoiceCalibrationOpener(() => {
      opened = true;
    });
    expect(requestVoiceCalibration()).toBe(true);
    expect(opened).toBe(true);
    setVoiceCalibrationOpener(null);
  });

  it("transforms spoken punctuation and capitalizes from context", () => {
    expect(transformDictation("hello comma world period", "em")).toBe("hello, world.");
    expect(transformDictation("deterrence dash fails", "em")).toContain("—");
    expect(capitalizeForContext("hello", "")).toBe("Hello");
    expect(capitalizeForContext("hello", "end.")).toBe("Hello");
    expect(capitalizeForContext("hello", "middle")).toBe("hello");
    expect(capitalizeForContext("", "")).toBe("");
  });

  it("matches whole-utterance commands, sleep phrases, and learned aliases", () => {
    expect(normalizeTranscript(" Um, LINE! ")).toBe("line");
    expect(matchCommand("lion")).toBe("line");
    expect(matchCommand("the line of argument")).toBeNull();
    expect(matchPhrase("please wake up", ["wake up"])).toBe("wake up");
    expect(matchPhrase("please wake up", ["wake", "wake up"])).toBe("wake");
    expect(matchPhrase("sleep", SLEEP_PHRASES)).toBe("sleep");
    const learned = learnAliases("line", ["lyyne", "box", "line"]);
    expect(learned.aliases).toContain("lyyne");
    expect(learned.collisions.some((c) => c.with === "box")).toBe(true);
  });
});

describe("collab helpers", () => {
  it("lets hosts and participants edit, and keeps spectators read-only", () => {
    expect(roleCanEdit("host")).toBe(true);
    expect(roleCanEdit("participant")).toBe(true);
    expect(roleCanEdit("spectator")).toBe(false);
  });

  it("reads the unreadable-room mark and names the error", () => {
    const doc = new LoroDoc();
    expect(roomUnreadable(doc)).toBe(false);
    globalThis.__CM_UNREADABLE_ROOMS__ = new WeakSet([doc]);
    expect(roomUnreadable(doc)).toBe(true);
    expect(new UnreadableRoomError().name).toBe("UnreadableRoomError");
    globalThis.__CM_UNREADABLE_ROOMS__ = undefined;
  });

  it("counts and purges hollow Loro slots", () => {
    const doc = new LoroDoc();
    const root = doc.getMap("doc");
    const kids = root.setContainer("children", doc.getList("children"));
    const named = kids.insertContainer(0, new LoroMap());
    named.set("nodeName", "paragraph");
    kids.insertContainer(1, new LoroMap());
    doc.commit();
    expect(countHollowEntries(doc)).toBe(1);
    expect(purgeHollowEntries(doc, "hollow-cleanup")).toBe(1);
    expect(countHollowEntries(doc)).toBe(0);
    expect(purgeHollowEntries(doc, "hollow-cleanup")).toBe(0);
  });

  it("counts planned moves for a pure top-level reorder", () => {
    const a = schema.nodes["block"]!.create({ id: "a" }, schema.text("A"));
    const b = schema.nodes["block"]!.create({ id: "b" }, schema.text("B"));
    const c = schema.nodes["block"]!.create({ id: "c" }, schema.text("C"));
    const before = schema.nodes["doc"]!.createChecked(null, [a, b, c]);
    const after = schema.nodes["doc"]!.createChecked(null, [c, a, b]);
    expect(plannedReorderMoves(before, before)).toBe(0);
    expect(plannedReorderMoves(before, after)).toBeGreaterThan(0);
    const grown = schema.nodes["doc"]!.createChecked(null, [a, b, c, schema.nodes["paragraph"]!.create()]);
    expect(plannedReorderMoves(before, grown)).toBe(0);
  });

  it("reads a room id off share and view codes", () => {
    expect(roomIdFromShareCode("cmshare1.roomABC.key")).toBe("roomABC");
    expect(roomIdFromShareCode("cmview1.roomABC.key")).toBe("roomABC");
    expect(roomIdFromShareCode("cmshare2.roomABC.key.1.0.0")).toBe("roomABC");
    expect(roomIdFromShareCode("nope")).toBeNull();
  });
});

describe("AI explain context and activity stage", () => {
  it("builds explainer context from a card selection", () => {
    const body = schema.nodes["card_body"]!.create(null, schema.text("evidence text here"));
    const doc = schema.nodes["doc"]!.createChecked(null, [
      schema.nodes["card"]!.createChecked(null, [
        schema.nodes["tag"]!.create({ id: newHeadingId() }, schema.text("Warming")),
        schema.nodes["cite_paragraph"]!.create(null, schema.text("Smith 24")),
        body,
      ]),
    ]);
    let from = 0;
    doc.descendants((node, pos) => {
      if (node.isText && node.text === "evidence text here") from = pos;
      return true;
    });
    const state = EditorState.create({
      doc,
      selection: TextSelection.create(doc, from, from + "evidence".length),
    });
    const ctx = buildExplainContext(state);
    expect(ctx?.tag).toBe("Warming");
    expect(ctx?.cites).toEqual(["Smith 24"]);
    expect(ctx?.selection).toBe("evidence");
    const prompt = formatExplainPrompt("What is this?", ctx!);
    expect(prompt).toContain("Question: What is this?");
    expect(prompt).toContain("Tag: Warming");
    expect(formatExplainFirstTurn("What is this?", ctx!)).toBe(prompt);
    expect(hasAiMention("please @AI explain")).toBe(true);
    expect(hasAiMention("email@AIx")).toBe(false);
    const collapsed = EditorState.create({ doc });
    expect(buildExplainContext(collapsed)).toBeNull();
  });

  it("cycles activity text and ignores a no-op rewrite", () => {
    vi.useFakeTimers();
    const stage = makeActivityStage("Thinking");
    document.body.appendChild(stage);
    cycleActivityText(stage, "Thinking");
    expect(stage.textContent).toBe("Thinking");
    cycleActivityText(stage, "Repairing");
    expect(stage.querySelector(".pmd-activity-rest")?.textContent).toBe("Repairing");
    vi.advanceTimersByTime(600);
    expect(stage.querySelector(".pmd-activity-out")).toBeNull();
    vi.useRealTimers();
  });
});
