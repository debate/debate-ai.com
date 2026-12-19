import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const kokoro = vi.hoisted(() => ({
  supported: true,
  load: vi.fn(),
  stream: vi.fn(),
}));

vi.mock("../src/editor/kokoro-browser-tts", () => ({
  kokoroInBrowserSupported: () => kokoro.supported,
  loadKokoro: () => kokoro.load(),
}));
vi.mock("../src/editor/kokoro-paragraph-audio", () => ({
  streamKokoroParagraphs: (...args: unknown[]) => kokoro.stream(...args),
}));

import {
  DEFAULT_READ_SPEED,
  DEFAULT_READ_VOICE_ID,
  fetchModelSpeech,
  firstVoiceOf,
  paragraphKokoro,
  preloadModelVoice,
  readContinueFiles,
  readStoredSpeed,
  readStoredVoiceId,
  readVoiceEngine,
  storeContinueFiles,
  storeReadSpeed,
  storeVoiceId,
  READ_SPEED_STORAGE_KEY,
  READ_TAG_SPEED_STORAGE_KEY,
  READ_VOICE_STORAGE_KEY,
} from "../src/editor/card-tts-client";

const audio = () => new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { "content-type": "audio/wav" } });
const noType = () => new Response(new Uint8Array([1]), { status: 200 });
const kokoroVoice = { provider: "kokoro" as const, voice: "af_heart" };

async function collect(it: AsyncIterable<Blob>): Promise<number[]> {
  const sizes: number[] = [];
  for await (const blob of it) sizes.push(blob.size);
  return sizes;
}

beforeEach(() => {
  localStorage.clear();
  kokoro.supported = true;
  kokoro.load.mockReset();
  kokoro.stream.mockReset();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("stored voices and speeds", () => {
  it("ignores unknown stored voice ids and falls back along the part chain", () => {
    localStorage.setItem(READ_VOICE_STORAGE_KEY, "bogus");
    expect(readStoredVoiceId()).toBe(DEFAULT_READ_VOICE_ID);
    storeVoiceId("browser", "tag");
    storeVoiceId("bogus", "author");
    expect(readStoredVoiceId("author")).toBe("browser");
    expect(readStoredVoiceId("text")).toBe(DEFAULT_READ_VOICE_ID);
  });

  it("clamps speeds, rejects bad ones and follows the part chain", () => {
    localStorage.setItem(READ_SPEED_STORAGE_KEY, "99");
    expect(readStoredSpeed()).toBe(DEFAULT_READ_SPEED);
    localStorage.setItem(READ_SPEED_STORAGE_KEY, "abc");
    expect(readStoredSpeed()).toBe(DEFAULT_READ_SPEED);
    storeReadSpeed(100);
    expect(readStoredSpeed()).toBe(4);
    storeReadSpeed(0.1, "tag");
    expect(localStorage.getItem(READ_TAG_SPEED_STORAGE_KEY)).toBe("0.5");
    expect(readStoredSpeed("author")).toBe(0.5);
    storeReadSpeed(Number.NaN);
    expect(readStoredSpeed()).toBe(4);
  });

  it("keeps working when storage is blocked", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(readStoredSpeed()).toBe(DEFAULT_READ_SPEED);
    expect(readStoredVoiceId()).toBe(DEFAULT_READ_VOICE_ID);
    expect(readContinueFiles()).toBe(false);
    expect(() => storeContinueFiles(true)).not.toThrow();
    expect(() => storeReadSpeed(1)).not.toThrow();
  });

  it("remembers the continue-files toggle", () => {
    expect(readContinueFiles()).toBe(false);
    storeContinueFiles(true);
    expect(readContinueFiles()).toBe(true);
    storeContinueFiles(false);
    expect(readContinueFiles()).toBe(false);
  });

  it("reports engines and each engine's first voice", () => {
    expect(readVoiceEngine("browser")).toBe("browser");
    expect(readVoiceEngine("nope")).toBe("kokoro");
    expect(readVoiceEngine(null)).toBe("kokoro");
    expect(readVoiceEngine("deepgram:aura-orion-en")).toBe("cloudflare");
    expect(firstVoiceOf("kokoro")).toBe(DEFAULT_READ_VOICE_ID);
    expect(firstVoiceOf("cloudflare")).toContain("deepgram:");
    expect(firstVoiceOf("browser")).toBe("browser");
    expect(firstVoiceOf("nothing" as never)).toBe(DEFAULT_READ_VOICE_ID);
  });
});

describe("preloadModelVoice", () => {
  it("loads only Kokoro voices where the browser can run them, and logs a failed load", async () => {
    kokoro.load.mockResolvedValue(undefined);
    preloadModelVoice({ provider: "deepgram", voice: "x" });
    preloadModelVoice(kokoroVoice, () => false);
    expect(kokoro.load).not.toHaveBeenCalled();
    preloadModelVoice(kokoroVoice);
    expect(kokoro.load).toHaveBeenCalledTimes(1);

    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    kokoro.load.mockRejectedValue(new Error("offline"));
    preloadModelVoice(kokoroVoice, () => true);
    await vi.waitFor(() => expect(warn).toHaveBeenCalled());
  });
});

describe("fetchModelSpeech with Kokoro in the browser", () => {
  it("streams the browser clips and forwards the abort signal and progress", async () => {
    kokoro.stream.mockImplementation(async function* () {
      yield new Blob([new Uint8Array(1)]);
      yield new Blob([new Uint8Array(2)]);
    });
    const onProgress = vi.fn();
    const signal = new AbortController().signal;
    const result = await fetchModelSpeech("hello", kokoroVoice, { onProgress, signal });
    expect(await collect(result as AsyncIterable<Blob>)).toEqual([1, 2]);
    expect(kokoro.stream).toHaveBeenCalledWith("hello", "af_heart", { signal, onProgress });
    expect(paragraphKokoro("again", "v")).toBeDefined();
  });

  it("falls back to the site when the browser stream fails, is empty, or is unsupported", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn(async () => audio()));
    kokoro.stream.mockImplementation(async function* () {
      throw new Error("wasm failed");
    });
    expect(await fetchModelSpeech("x", kokoroVoice)).toHaveProperty("size", 3);
    expect(warn).toHaveBeenCalled();

    kokoro.stream.mockImplementation(async function* () {});
    expect(await fetchModelSpeech("x", kokoroVoice)).toHaveProperty("size", 3);

    kokoro.supported = false;
    kokoro.stream.mockClear();
    expect(await fetchModelSpeech("x", kokoroVoice)).toHaveProperty("size", 3);
    expect(kokoro.stream).not.toHaveBeenCalled();
  });

  it("rethrows a failure when the read was aborted before the first clip", async () => {
    const controller = new AbortController();
    kokoro.stream.mockImplementation(async function* () {
      controller.abort();
      throw new Error("aborted");
    });
    await expect(fetchModelSpeech("x", kokoroVoice, { signal: controller.signal })).rejects.toThrow("aborted");
  });

  it("ends the stream quietly when a later clip fails, logging unless aborted", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    kokoro.stream.mockImplementation(async function* () {
      yield new Blob([new Uint8Array(1)]);
      throw new Error("mid-card");
    });
    const result = await fetchModelSpeech("x", kokoroVoice);
    expect(await collect(result as AsyncIterable<Blob>)).toEqual([1]);
    expect(warn).toHaveBeenCalledTimes(1);

    const controller = new AbortController();
    kokoro.stream.mockImplementation(async function* () {
      yield new Blob([new Uint8Array(1)]);
      controller.abort();
      throw new Error("stopped");
    });
    const second = await fetchModelSpeech("x", kokoroVoice, { signal: controller.signal });
    expect(await collect(second as AsyncIterable<Blob>)).toEqual([1]);
    expect(warn).toHaveBeenCalledTimes(1);
  });
});

describe("fetchModelSpeech server routes", () => {
  it("sends no voice when the model has none and rejects a non-audio 200", async () => {
    const fetchMock = vi.fn(async () => noType());
    vi.stubGlobal("fetch", fetchMock);
    const result = await fetchModelSpeech("hi", { provider: "deepgram", voice: "" }, { browserKokoro: null });
    expect(result).toBeNull();
    const body = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body).toEqual({ text: "hi", provider: "deepgram" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("tries QwkSearch when the site route is missing or throws, and gives up when that throws", async () => {
    const missing = vi.fn().mockResolvedValueOnce(new Response("", { status: 404 })).mockResolvedValueOnce(audio());
    vi.stubGlobal("fetch", missing);
    expect(await fetchModelSpeech("hi", kokoroVoice, { browserKokoro: null, siteEndpoint: "/site", qwksearchEndpoint: "/qwk" })).toHaveProperty("size", 3);
    expect(missing.mock.calls[1]![0]).toBe("/qwk");

    const throwing = vi.fn().mockRejectedValueOnce(new Error("offline")).mockRejectedValueOnce(new Error("also offline"));
    vi.stubGlobal("fetch", throwing);
    expect(await fetchModelSpeech("hi", kokoroVoice, { browserKokoro: null })).toBeNull();

    const notAudio = vi.fn().mockResolvedValueOnce(new Response("", { status: 405 })).mockResolvedValueOnce(new Response("nope", { status: 500 }));
    vi.stubGlobal("fetch", notAudio);
    expect(await fetchModelSpeech("hi", kokoroVoice, { browserKokoro: null })).toBeNull();
  });

  it("rethrows aborted requests", async () => {
    const controller = new AbortController();
    vi.stubGlobal("fetch", vi.fn(async () => {
      controller.abort();
      throw new Error("aborted site");
    }));
    await expect(fetchModelSpeech("hi", kokoroVoice, { browserKokoro: null, signal: controller.signal })).rejects.toThrow("aborted site");

    const second = new AbortController();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response("", { status: 429 })).mockImplementationOnce(async () => {
      second.abort();
      throw new Error("aborted direct");
    }));
    await expect(fetchModelSpeech("hi", kokoroVoice, { browserKokoro: null, signal: second.signal })).rejects.toThrow("aborted direct");
  });
});
