import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vite-plus/test";

/**
 * After the domain-subfolder reorg, leftover files were recommitted at the old
 * flat package paths (commit 50b897150). Nested package gitignores do not apply
 * there, so font binaries, cf-app build output, and vendor/tabroom landed in
 * git. Packages must stay as real directories under packages/<domain>/ — no
 * compatibility shims, redirects, or symlinks at the old paths.
 */
const repoRoot = path.resolve(import.meta.dirname, "../../../..");
const packagesRoot = path.join(repoRoot, "packages");

const DOMAIN_FOLDERS = [
  "community",
  "platform",
  "practice",
  "rankings",
  "research",
  "round",
  "tournaments",
  "videos",
] as const;

/** Old flat paths that must not be tracked (or present as redirects). */
const STALE_FLAT_PATHS = [
  "packages/debate-editor",
  "packages/debate-round-practice-ai",
  "packages/debate-tournaments",
  "packages/debate-rankings-sync-data",
  "packages/debate-tournaments-tabroom",
  "packages/debate-api-client",
  "packages/debate-help-docs",
] as const;

function trackedUnder(prefix: string): string[] {
  const out = execFileSync("git", ["ls-files", "--", prefix], {
    cwd: repoRoot,
    encoding: "utf8",
  });
  return out.split("\n").filter(Boolean);
}

function ignored(paths: readonly string[]): string[] {
  const out = execFileSync("git", ["check-ignore", "--", ...paths], {
    cwd: repoRoot,
    encoding: "utf8",
  });
  return out.trim().split("\n").filter(Boolean).sort();
}

/** True when `path` exists as a file, dir, or symlink. Does not follow links. */
function presentNoFollow(target: string): boolean {
  try {
    lstatSync(target);
    return true;
  } catch {
    return false;
  }
}

describe("packages domain layout", () => {
  it("keeps only domain folders and the package index at packages/", () => {
    const names = readdirSync(packagesRoot).sort();
    expect(names).toEqual([...DOMAIN_FOLDERS, "README.md"].sort());
    for (const name of names) {
      const st = lstatSync(path.join(packagesRoot, name));
      expect(st.isSymbolicLink(), `${name} must not be a symlink`).toBe(false);
    }
  });

  it("tracks real package directories under each domain, not leftover flat trees", () => {
    const trackedTops = [
      ...new Set(
        trackedUnder("packages/")
          .map((file) => file.split("/")[1])
          .filter(Boolean),
      ),
    ].sort();
    expect(trackedTops).toEqual([...DOMAIN_FOLDERS, "README.md"].sort());

    for (const stale of STALE_FLAT_PATHS) {
      expect(trackedUnder(stale), `${stale} must not be tracked`).toEqual([]);
      expect(presentNoFollow(path.join(repoRoot, stale)), `${stale} must not exist`).toBe(false);
    }
    // extract-pdf/site is not a package in this repo. If a recursive symlink
    // ever appears here, fail without following it.
    expect(presentNoFollow(path.join(packagesRoot, "extract-pdf"))).toBe(false);
    expect(trackedUnder("packages/extract-pdf")).toEqual([]);
  });

  it("does not use compatibility shims or package.json files at domain roots", () => {
    for (const domain of DOMAIN_FOLDERS) {
      const domainPath = path.join(packagesRoot, domain);
      expect(lstatSync(domainPath).isDirectory()).toBe(true);
      expect(existsSync(path.join(domainPath, "package.json"))).toBe(false);
      for (const entry of readdirSync(domainPath)) {
        const st = lstatSync(path.join(domainPath, entry));
        expect(st.isSymbolicLink(), `packages/${domain}/${entry} must not be a symlink`).toBe(
          false,
        );
      }
    }
    expect(existsSync(path.join(packagesRoot, "research/debate-editor/package.json"))).toBe(true);
    expect(existsSync(path.join(packagesRoot, "practice/debate-round-practice-ai/package.json"))).toBe(
      true,
    );
    expect(existsSync(path.join(packagesRoot, "tournaments/debate-tournaments/package.json"))).toBe(
      true,
    );
    expect(existsSync(path.join(packagesRoot, "platform/debate-icons/package.json"))).toBe(true);
    expect(presentNoFollow(path.join(packagesRoot, "rankings/debate-icons"))).toBe(false);
  });

  it("ignores leftover flat package paths so they cannot be recommitted", () => {
    expect(ignored(STALE_FLAT_PATHS)).toEqual([...STALE_FLAT_PATHS].sort());
  });
});
