import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";

/**
 * `src/` is assembled from upstream Debate Editor (`vendor/cardmirror`) +
 * `patches/debate-ai.patch` + `overlay/`, and is committed for coverage. CI
 * fails when the patch no longer applies to the pinned upstream commit, when
 * an overlay file shadows an upstream one, or when `src/` holds an edit that
 * was never recorded with `scripts/sync-upstream.mjs --save` (it would never be
 * committed). The script skips (and passes) when the vendored tree is missing.
 */
describe("upstream Debate Editor sync", () => {
  it("assembles src/ from the submodule, the patch and the overlay", () => {
    const script = join(import.meta.dirname, "..", "scripts", "sync-upstream.mjs");
    const r = spawnSync(process.execPath, [script, "--check"], { encoding: "utf8" });
    expect(r.stderr).toBe("");
    expect(r.status).toBe(0);
  }, 60_000);

  it("applies CardMirror's loro-prosemirror 0.4.3 patch to the installed binding", async () => {
    const script = join(import.meta.dirname, "..", "scripts", "sync-upstream.mjs");
    const r = spawnSync(process.execPath, [script], { encoding: "utf8" });
    expect(r.status).toBe(0);
    const loro = await import("loro-prosemirror");
    expect(typeof (loro as { cardmirrorRegisterUndoStepHook?: unknown }).cardmirrorRegisterUndoStepHook).toBe(
      "function",
    );
  }, 60_000);
});
