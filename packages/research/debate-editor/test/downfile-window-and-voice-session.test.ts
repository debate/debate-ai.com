// @vitest-environment jsdom
/**
 * Desktop-gated Downfile and voice surfaces, exercised on the web host
 * and with a stubbed Electron/voice API: the open dialog, the comparison
 * window, the voice controller session, and calibration.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { EditorState } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import type { Node as PMNode } from "prosemirror-model";
import { schema, newHeadingId } from "../src/schema/index.js";
import { serializeNative } from "../src/native/index.js";
import * as hostIndex from "../src/editor/host/index.js";
import * as toast from "../src/editor/toast.js";
import { openDownfileDialog } from "../src/editor/downfile/downfile-open.js";
import { startDownfileWindow } from "../src/editor/downfile/downfile-window.js";
import { setActiveDownfile } from "../src/editor/downfile/downfile-plugin.js";
import {
  VoiceController,
  profileForDevice,
  voiceHost,
} from "../src/editor/voice/controller.js";
import { openVoiceCalibration } from "../src/editor/voice/calibrate.js";
import { VOICE_COMMANDS } from "../src/editor/voice/vocabulary.js";
import { settings } from "../src/editor/settings.js";
import type { RibbonContext } from "../src/editor/ribbon-commands.js";

vi.mock("../src/editor/voice/capture.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/editor/voice/capture.js")>();
  return {
    ...actual,
    MicCapture: class {
      running = false;
      async start(): Promise<void> {
        this.running = true;
      }
      stop(): void {
        this.running = false;
      }
    },
  };
});

const n = schema.nodes;
const card = (tag: string, body: string, id: string): PMNode =>
  n["card"]!.createChecked(null, [
    n["tag"]!.create({ id }, schema.text(tag)),
    n["cite_paragraph"]!.create(null, schema.text("Cite 24")),
    n["card_body"]!.create(null, schema.text(body)),
  ]);
const docOf = (...nodes: PMNode[]): PMNode => n["doc"]!.createChecked(null, nodes);

beforeEach(() => {
  Element.prototype.scrollIntoView = () => undefined;
  class FakeAudioContext {
    currentTime = 0;
    destination = {};
    createOscillator() {
      return {
        type: "sine",
        frequency: { value: 0 },
        connect() {
          return this;
        },
        start: () => undefined,
        stop: () => undefined,
      };
    }
    createGain() {
      return {
        gain: { setValueAtTime: () => undefined, exponentialRampToValueAtTime: () => undefined },
        connect() {
          return this;
        },
      };
    }
  }
  vi.stubGlobal("AudioContext", FakeAudioContext);
});

afterEach(() => {
  setActiveDownfile(null);
  document.body.replaceChildren();
  document.documentElement.classList.remove("pmd-downfile");
  document.body.classList.remove("pmd-voice-listening");
  delete (window as unknown as { electronAPI?: unknown }).electronAPI;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Downfile open dialog", () => {
  it("refuses to start on the web host", async () => {
    const shown = vi.spyOn(toast, "showToast").mockImplementation(() => undefined as never);
    await openDownfileDialog(() => []);
    expect(shown).toHaveBeenCalledWith("Downfile is only available in the desktop app.");
    expect(document.querySelector(".pmd-df-open")).toBeNull();
  });

  it("picks two files, rejects the same path, and cancels", async () => {
    vi.spyOn(hostIndex, "getElectronHost").mockReturnValue({
      openPathCheck: async () => ({ takenByOther: false }),
    } as never);
    const bytes = serializeNative(docOf(card("One", "body", newHeadingId())));
    const openFile = vi
      .fn()
      .mockResolvedValueOnce({ name: "canon.cmir", handle: "/tmp/canon.cmir", bytes })
      .mockResolvedValueOnce({ name: "canon.cmir", handle: "/tmp/canon.cmir", bytes })
      .mockResolvedValueOnce({ name: "mine.docx", handle: "/tmp/mine.docx", bytes });
    vi.spyOn(hostIndex, "getHost").mockReturnValue({ openFile } as never);

    await openDownfileDialog(() => []);
    const dialog = document.querySelector(".pmd-df-open") as HTMLElement;
    expect(dialog).toBeTruthy();
    const picks = [...dialog.querySelectorAll(".pmd-df-open-pick")] as HTMLButtonElement[];
    picks[0]!.click();
    await vi.waitFor(() => expect(dialog.textContent).toContain("/tmp/canon.cmir"));
    picks[1]!.click();
    await vi.waitFor(() => expect(dialog.textContent).toContain("Choose two different files."));
    picks[1]!.click();
    await vi.waitFor(() => expect(dialog.textContent).toContain("/tmp/mine.docx"));
    const go = [...dialog.querySelectorAll("button")].find((b) => b.textContent === "Open Downfile window")!;
    expect(go.disabled).toBe(false);
    [...dialog.querySelectorAll("button")].find((b) => b.textContent === "Cancel")!.click();
    expect(document.querySelector(".pmd-df-open")).toBeNull();
  });
});

describe("Downfile window", () => {
  it("reports a missing canon file when the desktop host is absent", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const view = new EditorView(host, {
      state: EditorState.create({ doc: docOf(card("Mine", "copy", newHeadingId())) }),
    });
    const started = startDownfileWindow(
      { fromPath: "/missing.cmir", fromName: "canon.cmir" },
      { getView: () => view, toName: () => "mine.cmir" },
    );
    await vi.waitFor(() => expect(document.body.textContent).toContain("could not be read"));
    const ok = [...document.querySelectorAll("button")].find((b) => /ok|close|dismiss/i.test(b.textContent ?? ""));
    ok?.click();
    await started;
    expect(document.documentElement.classList.contains("pmd-downfile")).toBe(false);
    view.destroy();
  });

  it("opens the comparison bar against a serialized canon", async () => {
    const canon = docOf(card("Canon", "from the file", "c1"));
    const mine = docOf(card("Mine", "my copy", "m1"));
    vi.spyOn(hostIndex, "getElectronHost").mockReturnValue({
      readFileAtPath: async () => ({ name: "canon.cmir", bytes: serializeNative(canon) }),
    } as never);
    const host = document.createElement("div");
    document.body.appendChild(host);
    const view = new EditorView(host, { state: EditorState.create({ doc: mine }) });
    await startDownfileWindow(
      { fromPath: "/canon.cmir", fromName: "canon.cmir" },
      { getView: () => view, toName: () => "mine.cmir" },
    );
    expect(document.documentElement.classList.contains("pmd-downfile")).toBe(true);
    expect(document.querySelector(".pmd-df-toolbar")?.textContent).toContain("Downfile from: canon.cmir");
    expect(document.querySelector(".pmd-df-toolbar")?.textContent).toContain("Downfile to: mine.cmir");
    const legendBtn = document.querySelector(".pmd-df-legend-btn") as HTMLButtonElement;
    legendBtn.click();
    expect((document.querySelector(".pmd-df-legend") as HTMLElement).hidden).toBe(false);
    const next = [...document.querySelectorAll(".pmd-df-tool")].find((b) => b.textContent === "Next ▶") as HTMLButtonElement;
    next.click();
    const format = document.querySelector(".pmd-df-check input") as HTMLInputElement;
    format.checked = true;
    format.dispatchEvent(new Event("change"));
    view.destroy();
  });
});

describe("voice host, controller, and calibration", () => {
  it("has no voice host on the web and reads a stored microphone profile", () => {
    expect(voiceHost()).toBeNull();
    settings.set("voiceProfiles", { "": { aliases: { line: ["lyne"] }, updatedAt: 1 } });
    expect(profileForDevice("mic-1")).toEqual({ aliases: { line: ["lyne"] } });
  });

  it("refuses to start voice control without a desktop host", async () => {
    const shown = vi.spyOn(toast, "showToast").mockImplementation(() => undefined as never);
    const controller = new VoiceController({
      getView: () => null,
      ribbonCtx: {} as RibbonContext,
    });
    expect(await controller.ensureActive()).toBe(false);
    expect(shown).toHaveBeenCalledWith("Voice control needs the desktop app", { durationMs: 1600 });
  });

  it("starts, dictates, and stops against a stubbed voice host", async () => {
    const hostEl = document.createElement("div");
    document.body.appendChild(hostEl);
    const view = new EditorView(hostEl, {
      state: EditorState.create({ doc: docOf(card("Voice", "body", newHeadingId())) }),
    });
    const api = {
      voiceStart: vi.fn(async () => ({ ok: true })),
      voiceStop: vi.fn(async () => undefined),
      voicePushAudio: vi.fn(),
      voiceDictation: vi.fn(async () => undefined),
      voiceSetProfile: vi.fn(async () => undefined),
      voiceClipboard: vi.fn(async () => undefined),
      onVoiceEvent: vi.fn(() => () => undefined),
      onVoiceLevel: vi.fn(() => () => undefined),
    };
    (window as unknown as { electronAPI: typeof api }).electronAPI = api;
    const controller = new VoiceController({
      getView: () => view,
      ribbonCtx: {} as RibbonContext,
    });
    expect(await controller.ensureActive()).toBe(true);
    expect(controller.isActive).toBe(true);
    expect(api.voiceStart).toHaveBeenCalled();
    controller.beginDictation();
    expect(controller.isDictating()).toBe(true);
    controller.endDictation();
    expect(controller.isDictating()).toBe(false);
    controller.reloadProfile();
    expect(api.voiceSetProfile).toHaveBeenCalled();
    controller.stop();
    expect(controller.isActive).toBe(false);
    expect(api.voiceStop).toHaveBeenCalled();
    view.destroy();
  });

  it("opens calibration, skips every word, and saves an empty profile", async () => {
    const listeners = new Set<(raw: string, verb: string | null) => void>();
    const controller = {
      ensureActive: async () => true,
      setCalibrating: vi.fn(),
      onTranscript: (fn: (raw: string, verb: string | null) => void) => {
        listeners.add(fn);
        return () => listeners.delete(fn);
      },
      reloadProfile: vi.fn(),
    };
    const opened = openVoiceCalibration(controller as never);
    await vi.waitFor(() => expect(document.querySelector(".pmd-voice-calibrate")).toBeTruthy());
    (document.querySelector(".pmd-voice-calibrate button") as HTMLButtonElement).click();
    const skip = [...document.querySelectorAll(".pmd-voice-calibrate button")].find(
      (b) => b.textContent === "Skip word",
    ) as HTMLButtonElement;
    for (let i = 0; i < VOICE_COMMANDS.length; i++) skip.click();
    await vi.waitFor(() => expect(document.querySelector(".pmd-voice-calibrate")?.textContent).toContain("Done"));
    expect(controller.reloadProfile).toHaveBeenCalled();
    ([...document.querySelectorAll(".pmd-voice-calibrate button")].find(
      (b) => b.textContent === "Close",
    ) as HTMLButtonElement).click();
    await opened;
    expect(document.querySelector(".pmd-voice-calibrate")).toBeNull();
  });
});
