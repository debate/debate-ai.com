import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const kokoro = vi.hoisted(() => ({
  fromPretrained: vi.fn(),
  generate: vi.fn(),
  env: {
    wasmPaths: "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/" as unknown,
  },
}));

vi.mock("kokoro-js", () => ({
  KokoroTTS: { from_pretrained: kokoro.fromPretrained },
  env: kokoro.env,
}));

type Handler = (event: { data: unknown }) => void;

describe("kokoro worker", () => {
  const posted: unknown[] = [];
  let original: typeof window.postMessage;

  beforeEach(() => {
    vi.resetModules();
    posted.length = 0;
    kokoro.fromPretrained.mockReset();
    kokoro.generate.mockReset();
    kokoro.env.wasmPaths = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/";
    original = window.postMessage;
    (window as unknown as { postMessage: (m: unknown) => void }).postMessage = (m) => posted.push(m);
  });

  afterEach(() => {
    window.postMessage = original;
    (window as unknown as { onmessage: unknown }).onmessage = null;
  });

  async function start() {
    await import("../src/editor/kokoro-worker");
    const handler = (window as unknown as { onmessage: Handler }).onmessage;
    const send = async (data: unknown) => {
      const before = posted.length;
      handler({ data });
      await vi.waitFor(() => expect(posted.length).toBeGreaterThan(before));
    };
    return send;
  }

  it("loads the model once and answers load and generate requests in order", async () => {
    kokoro.fromPretrained.mockImplementation(async (_id: string, opts: { progress_callback: (e: unknown) => void }) => {
      opts.progress_callback({ status: "initiate" });
      opts.progress_callback({ status: "progress", file: "a.onnx", loaded: 10, total: 40 });
      opts.progress_callback({ status: "progress", file: "b.onnx", total: 60 });
      opts.progress_callback({ status: "progress", file: "a.onnx", loaded: 40, total: 40 });
      opts.progress_callback({ status: "progress", file: "b.onnx", loaded: 90, total: 60 });
      opts.progress_callback({ status: "progress", file: "", loaded: 1, total: 1 });
      return { generate: kokoro.generate };
    });
    kokoro.generate.mockImplementation(async (text: string) => ({ toBlob: () => new Blob([text]) }));
    const send = await start();

    await send({ id: 1, type: "load" });
    expect(kokoro.fromPretrained).toHaveBeenCalledTimes(1);
    // CDN wasmPaths cleared before from_pretrained so ORT uses its embedded glue.
    expect(kokoro.env.wasmPaths).toBeUndefined();
    expect(posted.filter((m) => "progress" in (m as object)).map((m) => (m as { progress: number }).progress)).toEqual([0.25, 0.1, 0.4, 1]);
    expect(posted.at(-1)).toEqual({ id: 1, ok: true });

    await send({ id: 2, type: "generate", text: "hello", voice: "af_heart" });
    expect(kokoro.generate).toHaveBeenLastCalledWith("hello", { voice: "af_heart" });
    const reply = posted.at(-1) as { id: number; ok: boolean; audio: Blob };
    expect(reply.id).toBe(2);
    expect(reply.audio).toBeInstanceOf(Blob);

    await send({ id: 3, type: "generate", text: "again" });
    expect(kokoro.generate).toHaveBeenLastCalledWith("again", {});
    expect(kokoro.fromPretrained).toHaveBeenCalledTimes(1);
  });

  it("reports an error message, retries the load after a failure and stringifies non-errors", async () => {
    kokoro.fromPretrained.mockRejectedValueOnce(new Error("download failed"));
    const send = await start();
    await send({ id: 1, type: "load" });
    expect(posted.at(-1)).toEqual({ id: 1, ok: false, error: "download failed" });

    kokoro.fromPretrained.mockResolvedValueOnce({ generate: kokoro.generate });
    kokoro.generate.mockRejectedValueOnce("plain failure");
    await send({ id: 2, type: "generate", text: "x" });
    expect(posted.at(-1)).toEqual({ id: 2, ok: false, error: "plain failure" });
    expect(kokoro.fromPretrained).toHaveBeenCalledTimes(2);
  });
});
