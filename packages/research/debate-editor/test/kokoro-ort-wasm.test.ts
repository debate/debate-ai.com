import { describe, expect, it } from "vite-plus/test";
import { preferEmbeddedOrtWasm } from "../src/editor/kokoro-ort-wasm";

describe("preferEmbeddedOrtWasm", () => {
  it("clears a CDN wasmPaths so onnxruntime-web can use its embedded glue", () => {
    const env = {
      wasmPaths: "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/",
    };
    preferEmbeddedOrtWasm(env);
    expect(env.wasmPaths).toBeUndefined();
  });

  it("is a no-op when wasmPaths is already unset", () => {
    const env = { wasmPaths: undefined as unknown };
    preferEmbeddedOrtWasm(env);
    expect(env.wasmPaths).toBeUndefined();

    const empty = { wasmPaths: null };
    preferEmbeddedOrtWasm(empty);
    expect(empty.wasmPaths).toBeNull();
  });
});
