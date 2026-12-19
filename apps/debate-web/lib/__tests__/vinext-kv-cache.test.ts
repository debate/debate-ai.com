/**
 * vinext deploy fails closed when the app uses ISR/caching and `vinext()` has
 * no persistent cache adapter. These checks pin the KV data-cache wiring so a
 * later config edit cannot drop the adapter or the VINEXT_KV_CACHE binding.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const viteConfig = readFileSync(fileURLToPath(new URL("../../vite.config.ts", import.meta.url)), "utf8");
const cloudflareConfig = readFileSync(
  fileURLToPath(new URL("../../cloudflare.config.ts", import.meta.url)),
  "utf8",
);
const wrangler = readFileSync(fileURLToPath(new URL("../../wrangler.jsonc", import.meta.url)), "utf8");

describe("vinext KV data cache", () => {
  it("declares kvDataAdapter on the vinext() plugin", () => {
    expect(viteConfig).toContain('from "@vinext/cloudflare/cache/kv-data-adapter"');
    expect(viteConfig).toMatch(/vinext\(\{\s*cache:\s*\{\s*data:\s*kvDataAdapter\(\)/);
  });

  it("binds VINEXT_KV_CACHE in both cloudflare.config.ts Worker modes", () => {
    const matches = cloudflareConfig.match(/VINEXT_KV_CACHE:\s*bindings\.kv\(\{\}\)/g) ?? [];
    expect(matches).toHaveLength(2);
  });

  it("binds VINEXT_KV_CACHE in wrangler.jsonc default and production env", () => {
    const matches = wrangler.match(/"binding":\s*"VINEXT_KV_CACHE"/g) ?? [];
    expect(matches).toHaveLength(2);
  });
});
