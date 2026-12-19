import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  DEFAULT_QWKSEARCH_VOICE_URL,
  fetchModelSpeech,
  readVoiceChoice,
} from "../src/editor/card-tts-client";

const audio = () => new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { "content-type": "audio/wav" } });
const json = (status: number) =>
  new Response(JSON.stringify({ error: "x" }), { status, headers: { "content-type": "application/json" } });

afterEach(() => vi.unstubAllGlobals());

describe("readVoiceChoice", () => {
  it("defaults to Kokoro and keeps known choices", () => {
    expect(readVoiceChoice(null)).toEqual({ provider: "kokoro", voice: "af_heart" });
    expect(readVoiceChoice("nope")).toEqual({ provider: "kokoro", voice: "af_heart" });
    expect(readVoiceChoice("deepgram:aura-orion-en")).toEqual({ provider: "deepgram", voice: "aura-orion-en" });
    expect(readVoiceChoice("browser")).toBe("browser");
  });
});

describe("fetchModelSpeech", () => {
  const voice = { provider: "kokoro" as const, voice: "af_heart" };

  it("returns the site's audio and sends provider and voice", async () => {
    const fetchMock = vi.fn(async () => audio());
    vi.stubGlobal("fetch", fetchMock);
    const blob = (await fetchModelSpeech("Smith 24", voice, { browserKokoro: null })) as Blob | null;
    expect(blob?.size).toBe(3);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/tts");
    expect(JSON.parse(init.body as string)).toEqual({ text: "Smith 24", provider: "kokoro", voice: "af_heart" });
  });

  it("goes to QwkSearch from the browser when the site is rate limited", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(json(429)).mockResolvedValueOnce(audio());
    vi.stubGlobal("fetch", fetchMock);
    expect(await fetchModelSpeech("hi", voice, { browserKokoro: null })).not.toBeNull();
    expect(fetchMock.mock.calls[1]?.[0]).toBe(DEFAULT_QWKSEARCH_VOICE_URL);
  });

  it("asks QwkSearch for Kokoro, never Deepgram, when it goes straight from the browser", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(json(429)).mockResolvedValueOnce(audio());
    vi.stubGlobal("fetch", fetchMock);
    await fetchModelSpeech("hi", { provider: "deepgram", voice: "aura-luna-en" }, { browserKokoro: null });
    const [, site] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const [, direct] = fetchMock.mock.calls[1] as unknown as [string, RequestInit];
    expect(JSON.parse(site.body as string)).toEqual({ text: "hi", provider: "deepgram", voice: "aura-luna-en" });
    expect(JSON.parse(direct.body as string)).toEqual({ text: "hi", provider: "kokoro" });
  });

  it("returns null when every route fails, so the browser voice reads", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(json(429)).mockResolvedValueOnce(json(429)));
    expect(await fetchModelSpeech("hi", voice, { browserKokoro: null })).toBeNull();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(json(503)));
    expect(await fetchModelSpeech("hi", voice, { browserKokoro: null })).toBeNull();
  });
});

describe("fetchModelSpeech with Kokoro in the browser", () => {
  const voice = { provider: "kokoro" as const, voice: "af_heart" };
  const clip = (n: number) => new Blob([new Uint8Array(n)], { type: "audio/wav" });

  async function collect(audio: unknown): Promise<number[]> {
    const sizes: number[] = [];
    for await (const b of audio as AsyncIterable<Blob>) sizes.push(b.size);
    return sizes;
  }

  it("streams the browser model's clips and never calls a server", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const browserKokoro = vi.fn(async function* () {
      yield clip(1);
      yield clip(2);
    });
    const audio = await fetchModelSpeech("Smith 24. Warming.", voice, { browserKokoro });
    expect(browserKokoro).toHaveBeenCalledWith("Smith 24. Warming.", "af_heart", undefined, undefined);
    expect(await collect(audio)).toEqual([1, 2]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("falls back to the site when the browser model fails to load", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetchMock = vi.fn(async () => audio());
    vi.stubGlobal("fetch", fetchMock);
    // eslint-disable-next-line require-yield
    const browserKokoro = async function* (): AsyncGenerator<Blob> {
      throw new Error("download failed");
    };
    const result = await fetchModelSpeech("hi", voice, { browserKokoro });
    expect((result as Blob).size).toBe(3);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("leaves Deepgram voices to the servers", async () => {
    const fetchMock = vi.fn(async () => audio());
    vi.stubGlobal("fetch", fetchMock);
    const browserKokoro = vi.fn();
    await fetchModelSpeech("hi", { provider: "deepgram", voice: "aura-orion-en" }, { browserKokoro });
    expect(browserKokoro).not.toHaveBeenCalled();
  });
});

describe("preloadModelVoice", () => {
  it("skips Deepgram voices and browsers that can't run Kokoro", async () => {
    const { preloadModelVoice } = await import("../src/editor/card-tts-client");
    const supported = vi.fn(() => false);
    preloadModelVoice({ provider: "deepgram", voice: "aura-orion-en" }, supported);
    expect(supported).not.toHaveBeenCalled();
    preloadModelVoice({ provider: "kokoro", voice: "af_heart" }, supported);
    expect(supported).toHaveBeenCalledTimes(1);
  });
});

describe("voice engines", () => {
  it("groups every voice under Kokoro, Cloudflare or the browser, with unique ids", async () => {
    const { READ_VOICE_OPTIONS, READ_VOICE_ENGINES } = await import("../src/editor/card-tts-client");
    const ids = READ_VOICE_OPTIONS.map((o) => o.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(READ_VOICE_ENGINES.map((e) => e.id)).toEqual(["kokoro", "cloudflare", "browser"]);
    for (const engine of ["kokoro", "cloudflare"] as const)
      expect(READ_VOICE_OPTIONS.filter((o) => o.engine === engine).length).toBeGreaterThan(5);
    // Cloudflare voices go to /api/tts as Deepgram Aura voices, under their old saved ids.
    expect(READ_VOICE_OPTIONS.find((o) => o.id === "deepgram:aura-asteria-en")?.engine).toBe("cloudflare");
  });

  it("reads the engine of a voice and the first voice of an engine", async () => {
    const { readVoiceEngine, firstVoiceOf } = await import("../src/editor/card-tts-client");
    expect(readVoiceEngine("deepgram:aura-orion-en")).toBe("cloudflare");
    expect(readVoiceEngine("nope")).toBe("kokoro");
    expect(readVoiceEngine(firstVoiceOf("cloudflare"))).toBe("cloudflare");
    expect(firstVoiceOf("browser")).toBe("browser");
  });

  it("stores a choice and announces it, ignoring unknown ids", async () => {
    const { storeVoiceId, readStoredVoiceId, READ_VOICE_CHANGE_EVENT } = await import("../src/editor/card-tts-client");
    const seen: string[] = [];
    const listener = (e: Event) => seen.push((e as CustomEvent<string>).detail);
    window.addEventListener(READ_VOICE_CHANGE_EVENT, listener);
    storeVoiceId("deepgram:aura-luna-en");
    storeVoiceId("not-a-voice");
    window.removeEventListener(READ_VOICE_CHANGE_EVENT, listener);
    expect(seen).toEqual(["deepgram:aura-luna-en"]);
    expect(readStoredVoiceId()).toBe("deepgram:aura-luna-en");
    localStorage.clear();
  });
});

describe("read speed storage", () => {
  it("defaults to 2x, clamps what it stores and tells listeners", async () => {
    const { readStoredSpeed, storeReadSpeed, READ_SPEED_CHANGE_EVENT } = await import("../src/editor/card-tts-client");
    localStorage.clear();
    expect(readStoredSpeed()).toBe(2);
    const heard: number[] = [];
    const listen = (e: Event) => heard.push((e as CustomEvent<number>).detail);
    window.addEventListener(READ_SPEED_CHANGE_EVENT, listen);
    storeReadSpeed(1.5);
    storeReadSpeed(9);
    window.removeEventListener(READ_SPEED_CHANGE_EVENT, listen);
    expect(heard).toEqual([1.5, 4]);
    expect(readStoredSpeed()).toBe(4);
    localStorage.setItem("pmd-card-actions-read-speed", "nonsense");
    expect(readStoredSpeed()).toBe(2);
    localStorage.clear();
  });
});

describe("per-part voice and speed (tag, author & year, highlighted text)", () => {
  it("keeps the tag voice and speed apart, following the highlighted text's until set", async () => {
    const { readStoredSpeed, readStoredVoiceId, storeReadSpeed, storeVoiceId } = await import("../src/editor/card-tts-client");
    localStorage.clear();
    storeVoiceId("deepgram:aura-luna-en");
    storeReadSpeed(1.5);
    expect(readStoredVoiceId("tag")).toBe("deepgram:aura-luna-en");
    expect(readStoredSpeed("tag")).toBe(1.5);
    storeVoiceId("kokoro:am_puck", "tag");
    storeReadSpeed(3, "tag");
    expect(readStoredVoiceId("tag")).toBe("kokoro:am_puck");
    expect(readStoredSpeed("tag")).toBe(3);
    // The highlighted text keeps its own (and the old single setting's keys).
    expect(readStoredVoiceId()).toBe("deepgram:aura-luna-en");
    expect(readStoredVoiceId("text")).toBe("deepgram:aura-luna-en");
    expect(readStoredSpeed("text")).toBe(1.5);
    localStorage.clear();
  });

  it("has the author & year follow the tag until set", async () => {
    const { readStoredSpeed, readStoredVoiceId, storeReadSpeed, storeVoiceId } = await import("../src/editor/card-tts-client");
    localStorage.clear();
    storeVoiceId("deepgram:aura-luna-en");
    storeVoiceId("kokoro:am_puck", "tag");
    storeReadSpeed(3, "tag");
    expect(readStoredVoiceId("author")).toBe("kokoro:am_puck");
    expect(readStoredSpeed("author")).toBe(3);
    storeVoiceId("deepgram:aura-orion-en", "author");
    storeReadSpeed(1, "author");
    expect(readStoredVoiceId("author")).toBe("deepgram:aura-orion-en");
    expect(readStoredSpeed("author")).toBe(1);
    expect(readStoredVoiceId("tag")).toBe("kokoro:am_puck");
    expect(readStoredSpeed("tag")).toBe(3);
    localStorage.clear();
  });

  it("keeps settings saved for the former combined tag-author-year part (migration)", async () => {
    const { readStoredSpeed, readStoredVoiceId } = await import("../src/editor/card-tts-client");
    localStorage.clear();
    localStorage.setItem("pmd-card-actions-read-voice", "deepgram:aura-luna-en");
    localStorage.setItem("pmd-card-actions-read-voice-cite", "kokoro:am_puck");
    localStorage.setItem("pmd-card-actions-read-speed-cite", "2.5");
    expect(readStoredVoiceId("tag")).toBe("kokoro:am_puck");
    expect(readStoredVoiceId("author")).toBe("kokoro:am_puck");
    expect(readStoredSpeed("tag")).toBe(2.5);
    expect(readStoredSpeed("author")).toBe(2.5);
    expect(readStoredVoiceId("text")).toBe("deepgram:aura-luna-en");
    localStorage.clear();
  });

  it("remembers the keep-reading-next-files toggle, off by default", async () => {
    const { readContinueFiles, storeContinueFiles } = await import("../src/editor/card-tts-client");
    localStorage.clear();
    expect(readContinueFiles()).toBe(false);
    storeContinueFiles(true);
    expect(readContinueFiles()).toBe(true);
    storeContinueFiles(false);
    expect(readContinueFiles()).toBe(false);
    localStorage.clear();
  });
});
