/**
 * onnxruntime-web's published ESM loads its WASM glue with a
 * webpackIgnore-tagged dynamic `import(url)`. Rolldown does not honor
 * `webpackIgnore` and rewrites that call to throw
 * "Cannot find module as expression is too dynamic", which surfaces from
 * Transformers.js / Kokoro as "no available backend found" / initWasm
 * failed. Rewrite those imports so Vite leaves them as real runtime
 * dynamic imports (`@vite-ignore`).
 */

/**
 * Match ORT's minified and source forms of the WASM-module dynamic import,
 * but skip ones that already carry Vite's ignore hint (idempotent rewrites).
 */
export const ONNXRUNTIME_DYNAMIC_IMPORT =
  /import\(\s*(?!\/\*\s*@vite-ignore)\/\*\s*webpackIgnore:\s*true\s*\*\/\s*([^)]+?)\)/g;

/** Insert Vite's ignore hint ahead of webpackIgnore; leave already-hinted imports alone. */
export function keepOnnxruntimeDynamicImport(code: string): string {
  return code.replace(
    ONNXRUNTIME_DYNAMIC_IMPORT,
    (_match, specifier: string) =>
      `import(/* @vite-ignore */ /* webpackIgnore: true */ ${specifier.trim()})`,
  );
}
