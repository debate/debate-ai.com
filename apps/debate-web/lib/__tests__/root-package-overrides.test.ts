import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vite-plus/test";

/**
 * Root `overrides` pins (jsdom, @ai-sdk/*, radix-ui, …) keep
 * `bun install --frozen-lockfile` from floating onto brand-new registry
 * publishes whose tarballs are not live yet. Duplicate keys in that object
 * are a silent last-wins bug (Bun warns and continues), so refuse them.
 */
const repoRoot = path.resolve(import.meta.dirname, "../../../..");
const rootPackageJson = readFileSync(path.join(repoRoot, "package.json"), "utf8");

/** Object-literal keys under `"overrides": { … }`, preserving duplicates. */
function overrideKeys(source: string): string[] {
  const match = source.match(/"overrides"\s*:\s*\{([\s\S]*?)\n  \}/);
  if (!match) return [];
  return [...match[1].matchAll(/^\s*"([^"]+)"\s*:/gm)].map((m) => m[1]);
}

describe("root package.json overrides", () => {
  const keys = overrideKeys(rootPackageJson);

  it("declares an overrides block", () => {
    expect(keys.length).toBeGreaterThan(0);
  });

  it("has no duplicate keys (Bun warns; last wins)", () => {
    const seen = new Set<string>();
    const dupes: string[] = [];
    for (const key of keys) {
      if (seen.has(key)) dupes.push(key);
      seen.add(key);
    }
    expect(dupes, `duplicate override keys: ${dupes.join(", ")}`).toEqual([]);
  });

  it("pins jsdom once to the published 31.0.1 tarball", () => {
    expect(keys.filter((k) => k === "jsdom")).toEqual(["jsdom"]);
    expect(rootPackageJson).toMatch(/"jsdom"\s*:\s*"31\.0\.1"/);
  });

  it("pins radix packages that floated onto a missing-tarball publish wave", () => {
    for (const key of [
      "radix-ui",
      "@radix-ui/react-select",
      "@radix-ui/react-tooltip",
      "@radix-ui/react-dialog",
      "@radix-ui/react-popover",
      "@radix-ui/react-tabs",
    ]) {
      expect(keys, `missing override ${key}`).toContain(key);
    }
    expect(rootPackageJson).toMatch(/"radix-ui"\s*:\s*"1\.9\.0"/);
  });
});
