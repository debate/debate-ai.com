// @vitest-environment jsdom
/**
 * @fileoverview The parts of useSpeechRecorder that need more than a bare
 * MediaRecorder: webcam clips, live transcription with timings, and the
 * decode / merge / persist pipeline that appends a new take to a speech's
 * earlier recording. Browser audio APIs are replaced with small fakes.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const grabMock = vi.hoisted(() => vi.fn());
vi.mock("grab-url", () => ({ default: grabMock }));

import { RECORDING_STOPPED_EVENT, useSpeechRecorder } from "../src/hooks/useSpeechRecorder";
import { RECORD_VIDEO_KEY, listClips } from "../src/recorder/media-store";
import { loadSpokenTranscript } from "../src/recorder/spoken-words-store";
import type { SpeechTimerState } from "../src/types";
import { flush, mount } from "./helpers/mount";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const RUNNING: SpeechTimerState["state"] = { name: "running", startTime: 0 };
const PAUSED: SpeechTimerState["state"] = { name: "paused" };

type Options = Parameters<typeof useSpeechRecorder>[0];
type Api = ReturnType<typeof useSpeechRecorder>;

function Probe({ options, onApi }: { options: Options; onApi: (api: Api) => void }) {
  onApi(useSpeechRecorder(options));
  return null;
}

async function renderHook(options: Options) {
  let api!: Api;
  const view = await mount(<Probe options={options} onApi={(next) => (api = next)} />);
  return {
    get current() {
      return api;
    },
    rerender: (next: Options) => view.rerender(<Probe options={next} onApi={(v) => (api = v)} />),
    unmount: view.unmount,
  };
}

/** Mounts paused so the saved "Record webcam video" setting is read, then starts the speech. */
async function startSpeech(overrides: Partial<Options> = {}) {
  const hook = await renderHook(options({ timerState: PAUSED, ...overrides }));
  await hook.rerender(options(overrides));
  return hook;
}

const options = (overrides: Partial<Options> = {}): Options => ({
  timerState: RUNNING,
  currentSpeechName: "1AC",
  recordingEnabled: true,
  ...overrides,
});

class FakeMediaRecorder {
  static instances: FakeMediaRecorder[] = [];
  state = "inactive";
  mimeType = "";
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  start = vi.fn(() => {
    this.state = "recording";
  });
  constructor(
    public stream: unknown,
    public init?: { videoBitsPerSecond?: number },
  ) {
    FakeMediaRecorder.instances.push(this);
  }
  stop() {
    this.state = "inactive";
    this.ondataavailable?.({ data: new Blob(["chunk"]) });
    this.ondataavailable?.({ data: new Blob([]) });
    this.onstop?.();
  }
}

class FakeRecognition {
  static instances: FakeRecognition[] = [];
  static startError: Error | null = null;
  continuous = false;
  interimResults = true;
  lang = "";
  onresult: ((e: unknown) => void) | null = null;
  onerror: ((e: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  start = vi.fn(() => {
    if (FakeRecognition.startError) throw FakeRecognition.startError;
  });
  stop = vi.fn();
  constructor() {
    FakeRecognition.instances.push(this);
  }
}

const makeStream = (opts: { video?: boolean } = {}) => {
  const audioTrack = { stop: vi.fn(), kind: "audio" };
  const videoTrack = { stop: vi.fn(), kind: "video" };
  const stream = {
    getTracks: () => (opts.video ? [audioTrack, videoTrack] : [audioTrack]),
    getAudioTracks: () => [audioTrack],
    getVideoTracks: () => (opts.video ? [videoTrack] : []),
  };
  return { stream: stream as unknown as MediaStream, audioTrack, videoTrack };
};

const settled = () => new Promise((resolve) => setTimeout(resolve, 30));
const result = (transcript: string, isFinal: boolean) => Object.assign([{ transcript }], { isFinal });

let getUserMedia: ReturnType<typeof vi.fn>;

beforeEach(() => {
  FakeMediaRecorder.instances = [];
  FakeRecognition.instances = [];
  FakeRecognition.startError = null;
  localStorage.clear();
  grabMock.mockReset();
  getUserMedia = vi.fn().mockResolvedValue(makeStream().stream);
  vi.stubGlobal("MediaRecorder", FakeMediaRecorder);
  vi.stubGlobal("MediaStream", class { constructor(public tracks: unknown[]) {} });
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia } });
});

afterEach(async () => {
  // Let a finished recording's FileReader write land before the next test clears storage.
  await settled();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("useSpeechRecorder webcam video", () => {
  it("records a separate video clip when Record webcam video is on, and saves it under the speech", async () => {
    localStorage.setItem(RECORD_VIDEO_KEY, "1");
    const { stream, audioTrack, videoTrack } = makeStream({ video: true });
    getUserMedia.mockResolvedValue(stream);
    const started = vi.fn();
    window.addEventListener("debate-recording-started", started);

    const hook = await startSpeech({ transcribe: false });
    expect(hook.current.recordVideo).toBe(true);
    expect(getUserMedia).toHaveBeenCalledWith({ audio: true, video: { width: 640, height: 360 } });
    expect(FakeMediaRecorder.instances).toHaveLength(2);
    const [audio, video] = FakeMediaRecorder.instances;
    expect((audio.stream as { tracks: unknown[] }).tracks).toEqual([audioTrack]);
    expect(video.init).toEqual({ videoBitsPerSecond: 500_000 });
    expect(video.start).toHaveBeenCalledWith(1000);
    expect((started.mock.calls[0][0] as CustomEvent).detail).toEqual({ speechName: "1AC", video: true });

    await hook.rerender(options({ timerState: PAUSED, transcribe: false }));
    await settled();
    expect(video.state).toBe("inactive");
    expect(audioTrack.stop).toHaveBeenCalled();
    expect(videoTrack.stop).toHaveBeenCalled();
    expect(listClips()).toEqual([expect.objectContaining({ speechKey: "1AC", participant: "You" })]);
    window.removeEventListener("debate-recording-started", started);
    await hook.unmount();
  });

  it("saves the clip under the round it started in, and tells the other recorders", async () => {
    localStorage.setItem(RECORD_VIDEO_KEY, "1");
    getUserMedia.mockResolvedValue(makeStream({ video: true }).stream);
    const started = vi.fn();
    window.addEventListener("debate-recording-started", started);
    const hook = await startSpeech({ transcribe: false, roundId: "7" });
    expect((started.mock.calls[0][0] as CustomEvent).detail).toEqual({ speechName: "1AC", video: true, roundId: "7" });
    await hook.rerender(options({ timerState: PAUSED, transcribe: false, roundId: "8" }));
    await settled();
    expect(started).toHaveBeenCalledTimes(1);
    expect(listClips()).toEqual([expect.objectContaining({ speechKey: "1AC", participant: "You", roundId: "7" })]);
    window.removeEventListener("debate-recording-started", started);
    await hook.unmount();
  });

  it("falls back to audio only when the camera can't be opened", async () => {
    localStorage.setItem(RECORD_VIDEO_KEY, "1");
    getUserMedia.mockRejectedValueOnce(new Error("no camera")).mockResolvedValueOnce(makeStream().stream);
    const hook = await startSpeech({ micDeviceId: "mic-3", transcribe: false });
    expect(getUserMedia).toHaveBeenNthCalledWith(1, {
      audio: { deviceId: { exact: "mic-3" } },
      video: { width: 640, height: 360 },
    });
    expect(getUserMedia).toHaveBeenNthCalledWith(2, { audio: { deviceId: { exact: "mic-3" } } });
    expect(FakeMediaRecorder.instances).toHaveLength(1);
    await hook.unmount();
  });

  it("stays audio only when the stream carries no video track", async () => {
    localStorage.setItem(RECORD_VIDEO_KEY, "1");
    const hook = await startSpeech({ transcribe: false });
    expect(FakeMediaRecorder.instances).toHaveLength(1);
    await hook.unmount();
  });

  it("saves no clip when the video recorder captured nothing", async () => {
    localStorage.setItem(RECORD_VIDEO_KEY, "1");
    getUserMedia.mockResolvedValue(makeStream({ video: true }).stream);
    const hook = await startSpeech({ transcribe: false });
    const video = FakeMediaRecorder.instances[1];
    video.stop = function (this: FakeMediaRecorder) {
      this.state = "inactive";
      this.onstop?.();
    };
    await hook.rerender(options({ timerState: PAUSED, transcribe: false }));
    await settled();
    expect(listClips()).toEqual([]);
    await hook.unmount();
  });

  it("turns webcam recording on and off through setRecordVideo", async () => {
    const hook = await renderHook(options({ timerState: PAUSED }));
    expect(hook.current.recordVideo).toBe(false);
    await flush(() => hook.current.setRecordVideo(true));
    expect(localStorage.getItem(RECORD_VIDEO_KEY)).toBe("1");
    expect(hook.current.recordVideo).toBe(true);
    await flush(() => hook.current.setRecordVideo(false));
    expect(hook.current.recordVideo).toBe(false);
    await hook.unmount();
  });
});

describe("useSpeechRecorder live transcription", () => {
  beforeEach(() => {
    vi.stubGlobal("SpeechRecognition", FakeRecognition);
  });

  it("starts recognition with the speech and saves each final result with its time", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(1_000_000);
    const hook = await renderHook(options());
    const recognition = FakeRecognition.instances[0];
    expect(recognition).toMatchObject({ continuous: true, interimResults: false, lang: "en-US" });
    expect(recognition.start).toHaveBeenCalledTimes(1);

    vi.setSystemTime(1_002_000);
    recognition.onresult?.({ resultIndex: 0, results: [result("we agree", true), result("partial", false)] });
    vi.setSystemTime(1_005_000);
    recognition.onresult?.({ resultIndex: 0, results: [result("on the plan", true)] });
    vi.useRealTimers();

    const transcript = loadSpokenTranscript("1AC");
    expect(transcript?.text).toBe("we agree on the plan");
    expect(transcript?.segments).toEqual([
      { text: "we agree", start: 0, end: 2 },
      { text: "on the plan", start: 2, end: 5 },
    ]);
    await hook.unmount();
  });

  it("offsets segment times by the speech's earlier recording", async () => {
    localStorage.setItem("debate-recording-1AC", JSON.stringify({ durationSeconds: 30 }));
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(2_000_000);
    const hook = await renderHook(options());
    vi.setSystemTime(2_004_000);
    FakeRecognition.instances[0].onresult?.({ resultIndex: 0, results: [result("again", true)] });
    vi.useRealTimers();
    expect(loadSpokenTranscript("1AC")?.segments).toEqual([{ text: "again", start: 30, end: 34 }]);
    await hook.unmount();
  });

  it("ignores a saved length that isn't a number, or a corrupt record", async () => {
    localStorage.setItem("debate-recording-1AC", "{corrupt");
    const hook = await renderHook(options());
    FakeRecognition.instances[0].onresult?.({ resultIndex: 0, results: [result("hi", true)] });
    expect(loadSpokenTranscript("1AC")?.segments?.[0].start).toBe(0);
    await hook.unmount();

    localStorage.clear();
    localStorage.setItem("debate-recording-2AC", JSON.stringify({ durationSeconds: "long" }));
    const other = await renderHook(options({ currentSpeechName: "2AC" }));
    FakeRecognition.instances.at(-1)!.onresult?.({ resultIndex: 0, results: [result("hi", true)] });
    expect(loadSpokenTranscript("2AC")?.segments?.[0].start).toBe(0);
    await other.unmount();
  });

  it("restarts recognition when the browser ends it mid-speech", async () => {
    const hook = await renderHook(options());
    const recognition = FakeRecognition.instances[0];
    recognition.onend?.();
    expect(recognition.start).toHaveBeenCalledTimes(2);

    recognition.start.mockImplementationOnce(() => {
      throw new Error("already started");
    });
    recognition.onend?.();
    // The failed restart gave up, so a later end does nothing.
    recognition.onend?.();
    expect(recognition.start).toHaveBeenCalledTimes(3);
    await hook.unmount();
  });

  it("keeps listening through routine errors but gives up on a permission error", async () => {
    const hook = await renderHook(options());
    const recognition = FakeRecognition.instances[0];
    recognition.onerror?.({ error: "no-speech" });
    recognition.onerror?.({ error: "aborted" });
    recognition.onend?.();
    expect(recognition.start).toHaveBeenCalledTimes(2);

    recognition.onerror?.({ error: "not-allowed" });
    recognition.onend?.();
    expect(recognition.start).toHaveBeenCalledTimes(2);
    await hook.unmount();
    expect(recognition.stop).not.toHaveBeenCalled();
  });

  it("stops recognition when the speech stops and when the hook unmounts", async () => {
    const hook = await renderHook(options());
    const recognition = FakeRecognition.instances[0];
    await hook.rerender(options({ timerState: PAUSED }));
    expect(recognition.stop).toHaveBeenCalledTimes(1);

    await hook.rerender(options());
    const second = FakeRecognition.instances[1];
    await hook.unmount();
    expect(second.stop).toHaveBeenCalled();
  });

  it("tolerates recognition that refuses to start", async () => {
    FakeRecognition.startError = new Error("busy");
    const hook = await renderHook(options());
    expect(FakeRecognition.instances).toHaveLength(1);
    await hook.rerender(options({ timerState: PAUSED }));
    expect(FakeRecognition.instances[0].stop).not.toHaveBeenCalled();
    await hook.unmount();
  });

  it("does not transcribe when turned off, or when the browser has no recognition", async () => {
    const off = await renderHook(options({ transcribe: false }));
    expect(FakeRecognition.instances).toHaveLength(0);
    await off.unmount();

    FakeMediaRecorder.instances = [];
    vi.stubGlobal("SpeechRecognition", undefined);
    vi.stubGlobal("webkitSpeechRecognition", undefined);
    const none = await renderHook(options());
    expect(FakeRecognition.instances).toHaveLength(0);
    expect(FakeMediaRecorder.instances).toHaveLength(1);
    await none.unmount();
  });

  it("announces which speech stopped recording", async () => {
    const stopped = vi.fn();
    window.addEventListener(RECORDING_STOPPED_EVENT, stopped);
    const hook = await renderHook(options({ transcribe: false }));
    await hook.rerender(options({ timerState: PAUSED, transcribe: false }));
    expect((stopped.mock.calls[0][0] as CustomEvent).detail).toEqual({ speechName: "1AC" });
    window.removeEventListener(RECORDING_STOPPED_EVENT, stopped);
    await hook.unmount();
  });
});

describe("useSpeechRecorder saving pipeline", () => {
  const DURATIONS = new Map<string, number>();
  let decodeFails = false;
  let closes = 0;

  class FakeAudioContext {
    constructor(public init?: { sampleRate: number }) {}
    async decodeAudioData(data: ArrayBuffer) {
      if (decodeFails) throw new Error("undecodable");
      const duration = DURATIONS.get(new TextDecoder().decode(data)) ?? 2;
      return { duration, length: duration * 100, sampleRate: 100, numberOfChannels: 1 };
    }
    createBufferSource() {
      const node: Record<string, unknown> = {
        buffer: null,
        connect: vi.fn(),
        onended: null,
      };
      node.start = vi.fn(() => {
        setTimeout(() => (node.onended as (() => void) | null)?.(), 0);
      });
      return node;
    }
    createMediaStreamDestination() {
      return { stream: {} };
    }
    async close() {
      closes += 1;
    }
  }
  class FakeOfflineAudioContext {
    destination = {};
    constructor(
      public channels: number,
      public length: number,
      public sampleRate: number,
    ) {
      offlineArgs.push([channels, length, sampleRate]);
    }
    createBufferSource() {
      return { buffer: null, connect: vi.fn(), start: vi.fn() };
    }
    async startRendering() {
      return { rendered: true };
    }
  }
  const offlineArgs: number[][] = [];

  beforeEach(() => {
    DURATIONS.clear();
    decodeFails = false;
    closes = 0;
    offlineArgs.length = 0;
    vi.stubGlobal("AudioContext", FakeAudioContext);
    vi.stubGlobal("OfflineAudioContext", FakeOfflineAudioContext);
    if (!Blob.prototype.arrayBuffer) {
      Blob.prototype.arrayBuffer = function (this: Blob) {
        return new Promise((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as ArrayBuffer);
          reader.readAsArrayBuffer(this);
        });
      };
    }
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  const record = async (overrides: Partial<Options> = {}) => {
    const hook = await renderHook(options({ transcribe: false, ...overrides }));
    await hook.rerender(options({ timerState: PAUSED, transcribe: false, ...overrides }));
    await settled();
    await hook.unmount();
  };
  const stored = () => JSON.parse(localStorage.getItem("debate-recording-1AC") as string);

  it("saves a first take with its decoded length and releases the decoder", async () => {
    DURATIONS.set("chunk", 7.5);
    await record();
    expect(stored().durationSeconds).toBe(7.5);
    expect(stored().audio).toMatch(/^data:/);
    expect(closes).toBeGreaterThan(0);
  });

  it("still saves a take that can't be decoded, without a length", async () => {
    decodeFails = true;
    await record();
    expect(stored().audio).toMatch(/^data:/);
    expect(stored().durationSeconds).toBeUndefined();
  });

  it("saves nothing when the recorder captured no audio", async () => {
    vi.stubGlobal(
      "MediaRecorder",
      class extends FakeMediaRecorder {
        stop() {
          this.state = "inactive";
          this.onstop?.();
        }
      },
    );
    await record();
    expect(localStorage.getItem("debate-recording-1AC")).toBeNull();
  });

  it("appends a new take to the speech's earlier recording and stores the combined length", async () => {
    localStorage.setItem("debate-recording-1AC", JSON.stringify({ audio: "data:audio/webm;base64,AAAA", durationSeconds: 4 }));
    grabMock.mockResolvedValue({ data: new Blob(["earlier"]) });
    DURATIONS.set("earlier", 4);
    DURATIONS.set("chunk", 3);
    const saved = vi.fn();
    window.addEventListener("debate-recording-saved", saved);

    await record({ speechLabel: "1AC — Riley" });

    expect(grabMock).toHaveBeenCalledWith("data:audio/webm;base64,AAAA");
    expect(offlineArgs).toEqual([[1, 700, 100]]);
    expect(stored()).toMatchObject({ speechLabel: "1AC — Riley", durationSeconds: 7 });
    expect(saved).toHaveBeenCalled();
    window.removeEventListener("debate-recording-saved", saved);
  });

  it("saves the take for its round and never adds it to another round's recording", async () => {
    localStorage.setItem(
      "debate-recording-1AC",
      JSON.stringify({ audio: "data:audio/webm;base64,AAAA", durationSeconds: 4, roundId: "7" }),
    );
    DURATIONS.set("chunk", 3);
    await record({ roundId: "8" });
    expect(grabMock).not.toHaveBeenCalled();
    expect(stored()).toMatchObject({ roundId: "8", durationSeconds: 3 });
  });

  it("adds to the round's own earlier recording", async () => {
    localStorage.setItem(
      "debate-recording-1AC",
      JSON.stringify({ audio: "data:audio/webm;base64,AAAA", durationSeconds: 4, roundId: "8" }),
    );
    grabMock.mockResolvedValue({ data: new Blob(["earlier"]) });
    DURATIONS.set("earlier", 4);
    DURATIONS.set("chunk", 3);
    await record({ roundId: "8" });
    expect(stored()).toMatchObject({ roundId: "8", durationSeconds: 7 });
  });

  it("keeps just the new take, with its length, when merging fails", async () => {
    localStorage.setItem("debate-recording-1AC", JSON.stringify({ audio: "data:audio/webm;base64,AAAA" }));
    grabMock.mockRejectedValue(new Error("fetch failed"));
    DURATIONS.set("chunk", 5);
    await record();
    expect(console.warn).toHaveBeenCalledWith("Merge failed, saving segment only:", expect.any(Error));
    expect(stored().durationSeconds).toBe(5);
  });

  it("keeps the new take without a length when merging and decoding both fail", async () => {
    localStorage.setItem("debate-recording-1AC", JSON.stringify({ audio: "data:audio/webm;base64,AAAA" }));
    grabMock.mockRejectedValue(new Error("fetch failed"));
    decodeFails = true;
    await record();
    expect(stored().durationSeconds).toBeUndefined();
  });

  it("replaces an unreadable earlier recording with the new take", async () => {
    localStorage.setItem("debate-recording-1AC", "{corrupt");
    DURATIONS.set("chunk", 6);
    await record();
    expect(grabMock).not.toHaveBeenCalled();
    expect(stored()).toMatchObject({ speechName: "1AC", audio: expect.stringMatching(/^data:/) });
    // Saved like a first take, so its length is known.
    expect(stored().durationSeconds).toBe(6);
  });

  it("warns instead of throwing when the recording doesn't fit in localStorage", async () => {
    const realSetItem = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key: string, value: string) {
      if (key.startsWith("debate-recording-")) throw new Error("quota");
      return realSetItem.call(this, key, value);
    });
    await record();
    expect(console.warn).toHaveBeenCalledWith("Could not save recording to localStorage:", expect.any(Error));
  });
});
