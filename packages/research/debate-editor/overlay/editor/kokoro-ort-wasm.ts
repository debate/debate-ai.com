/**
 * @fileoverview Prefer onnxruntime-web's **embedded** WASM glue for Kokoro.
 *
 * Transformers.js (pulled in by `kokoro-js`) sets `env.wasmPaths` to a
 * jsDelivr CDN URL. That forces onnxruntime-web to `import(cdnUrl +
 * "ort-wasm-….mjs")` at runtime. Vite/Rolldown rewrites that variable
 * `import()` into a stub that throws "Cannot find module as expression is
 * too dynamic", so Transformers reports "no available backend found" and
 * every later attempt dies with "previous call to 'initWasm()' failed".
 *
 * Clearing `wasmPaths` keeps the glue that ships inside
 * `onnxruntime-web`'s default `ort.bundle.min.mjs` (same origin as the
 * worker chunk Vite already emits). The CDN path remains a fallback once
 * the web app's `onnxruntimeKeepDynamicImport` Vite plugin leaves the
 * dynamic import alone.
 *
 * @module editor/kokoro-ort-wasm
 */

/** The slice of `kokoro-js`'s `env` we need — a getter/setter over ORT's wasmPaths. */
export interface KokoroOrtWasmEnv {
  wasmPaths: unknown;
}

/**
 * Drop Transformers.js's CDN `wasmPaths` so onnxruntime-web uses its
 * embedded WASM module factory instead of a runtime `import(url)`.
 * Idempotent; safe when `wasmPaths` is already unset.
 */
export function preferEmbeddedOrtWasm(env: KokoroOrtWasmEnv): void {
  if (env.wasmPaths != null) env.wasmPaths = undefined;
}
