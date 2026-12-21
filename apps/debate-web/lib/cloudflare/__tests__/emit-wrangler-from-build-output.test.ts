/**
 * The emit script turns Vite plugin v2 Build Output into the wrangler.json
 * shape smoke + `wrangler deploy --name` still expect. These checks pin the
 * conversion for the bindings this app uses.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vite-plus/test";

const script = fileURLToPath(
  new URL("../emit-wrangler-from-build-output.mjs", import.meta.url),
);
const appRoot = fileURLToPath(new URL("../../", import.meta.url));

describe("emit-wrangler-from-build-output", () => {
  it("converts worker.config.json bindings into dist/server/wrangler.json", () => {
    // Needs a prior `vinext build` (Build Output under .cloudflare/output).
    // In unit-only CI without a build, assert the script exists and return.
    const workerConfig = path.join(
      appRoot,
      ".cloudflare/output/v1/workers/default/worker.config.json",
    );
    if (!existsSync(workerConfig)) {
      expect(existsSync(script)).toBe(true);
      return;
    }

    const result = spawnSync(process.execPath, [script], {
      cwd: appRoot,
      encoding: "utf8",
    });
    expect(result.status, result.stderr || result.stdout).toBe(0);

    const wranglerPath = path.join(appRoot, "dist/server/wrangler.json");
    expect(existsSync(wranglerPath)).toBe(true);
    const wrangler = JSON.parse(readFileSync(wranglerPath, "utf8"));
    expect(wrangler).toMatchObject({
      name: "d-ebate-app",
      no_bundle: true,
      keep_vars: true,
      compatibility_date: "2026-03-10",
    });
    expect(wrangler.main).toContain("bundle/index.js");
    // no_bundle Workers need ESModule rules so `_next/static/*.js` and
    // `ssr/*.js` chunks resolve with index.js (rolldown-runtime, SSR loader).
    expect(wrangler.rules).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: "ESModule",
          globs: expect.arrayContaining(["**/*.js", "**/*.mjs"]),
        }),
      ]),
    );
    expect(wrangler.assets?.binding).toBe("ASSETS");
    expect(wrangler.d1_databases?.some((d: { binding: string }) => d.binding === "debate_db")).toBe(
      true,
    );
    expect(
      wrangler.kv_namespaces?.some((kv: { binding: string }) => kv.binding === "VINEXT_KV_CACHE"),
    ).toBe(true);
    expect(
      wrangler.durable_objects?.bindings?.some(
        (b: { name: string; class_name: string }) =>
          b.name === "DEBATE_ROOMS" && b.class_name === "DebateRoomSignal",
      ),
    ).toBe(true);
    expect(
      wrangler.ratelimits?.some(
        (b: { name: string; simple: { limit: number; period: number } }) =>
          b.name === "D1_IP_BURST_LIMITER" && b.simple.limit === 300 && b.simple.period === 10,
      ),
    ).toBe(true);
    expect(existsSync(path.join(appRoot, "dist/client"))).toBe(true);
    expect(existsSync(path.join(appRoot, ".wrangler/deploy/config.json"))).toBe(true);
  });
});
