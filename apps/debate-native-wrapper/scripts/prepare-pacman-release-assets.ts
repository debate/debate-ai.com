#!/usr/bin/env bun
/**
 * prepare-pacman-release-assets.ts
 *
 * Prepares the Tauri pacman bundle for a GitHub Release / AUR publish:
 *   - ensures `bundle/pacman/` has the `.tar.gz`, `PKGBUILD`, and `.SRCINFO`
 *   - rewrites a local-only `source_*` entry to the normalized release URL
 *     (keeps the `{archive}::url` form and existing sha512sums)
 *   - mirrors the same source into `.SRCINFO` (expanded version, as makepkg does)
 *
 * tauri-action does not upload pacman artifacts yet, so the release workflow
 * runs this then `gh release upload`s the three paths it prints.
 *
 * Environment (all required except RELEASE_ASSET_SLUG):
 *   PACMAN_DIR           path to src-tauri/target/release/bundle/pacman
 *   TAG                  release tag, e.g. native-wrapper-v1.0.0
 *   VERSION              app version (no leading v)
 *   GITHUB_REPOSITORY    owner/repo
 *   RELEASE_ASSET_SLUG   optional; default debate-ai (matches normalize-release-assets)
 */

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

function env(name: string, fallback?: string): string {
  const v = process.env[name] ?? fallback;
  if (!v) throw new Error(`Missing required environment variable: ${name}`);
  return v;
}

export function normalizedLinuxTarGz(slug: string, version: string): string {
  return `${slug}-${version}-linux-x64.tar.gz`;
}

export function releaseDownloadUrl(repo: string, tag: string, asset: string): string {
  return `https://github.com/${repo}/releases/download/${tag}/${asset}`;
}

/** PKGBUILD source entry with ${_pkgver}; archive name kept for makepkg. */
export function pkgbuildSourceEntry(archiveName: string, repo: string, tagPrefix: string, slug: string): string {
  // Literal ${_pkgver} for bash — archive left side stays the built file name.
  return `${archiveName}::https://github.com/${repo}/releases/download/${tagPrefix}\${_pkgver}/${slug}-\${_pkgver}-linux-x64.tar.gz`;
}

/** .SRCINFO source_* value with version expanded (makepkg --printsrcinfo style). */
export function srcinfoSourceEntry(
  archiveName: string,
  repo: string,
  tag: string,
  version: string,
  slug: string,
): string {
  return `${archiveName}::${releaseDownloadUrl(repo, tag, normalizedLinuxTarGz(slug, version))}`;
}

/**
 * Rewrites local-only pacman `source_<arch>=(...)` to a GitHub Release URL.
 * Leaves entries that already contain `https://` alone. Returns whether the
 * text changed.
 */
export function rewritePkgbuildSource(
  pkgbuild: string,
  archiveName: string,
  repo: string,
  tagPrefix: string,
  slug: string,
): { text: string; changed: boolean } {
  const entry = pkgbuildSourceEntry(archiveName, repo, tagPrefix, slug);
  const next = pkgbuild.replace(
    /source_([A-Za-z0-9_]+)=\(([^)]*)\)/g,
    (full, arch: string, inner: string) => {
      if (/https:\/\//.test(inner)) return full;
      return `source_${arch}=("${entry}")`;
    },
  );
  return { text: next, changed: next !== pkgbuild };
}

/**
 * Rewrites `.SRCINFO` `source_<arch>` lines that are still local archive names.
 */
export function rewriteSrcinfoSource(
  srcinfo: string,
  archiveName: string,
  repo: string,
  tag: string,
  version: string,
  slug: string,
): { text: string; changed: boolean } {
  const entry = srcinfoSourceEntry(archiveName, repo, tag, version, slug);
  const next = srcinfo.replace(
    /^(\tsource_[A-Za-z0-9_]+ = )(.+)$/gm,
    (full, prefix: string, value: string) => {
      if (/https:\/\//.test(value)) return full;
      if (value === archiveName || value.endsWith(".tar.gz")) {
        return `${prefix}${entry}`;
      }
      return full;
    },
  );
  return { text: next, changed: next !== srcinfo };
}

export function findPacmanArtifacts(dir: string): {
  tarGz: string;
  pkgbuild: string;
  srcinfo: string;
  archiveName: string;
} {
  const names = readdirSync(dir);
  const tarGzName = names.find((n) => n.endsWith(".tar.gz") && !n.endsWith(".tar.gz.sig"));
  if (!tarGzName) throw new Error(`No .tar.gz in ${dir}`);
  if (!names.includes("PKGBUILD")) throw new Error(`No PKGBUILD in ${dir}`);
  if (!names.includes(".SRCINFO")) throw new Error(`No .SRCINFO in ${dir}`);
  return {
    tarGz: join(dir, tarGzName),
    pkgbuild: join(dir, "PKGBUILD"),
    srcinfo: join(dir, ".SRCINFO"),
    archiveName: tarGzName,
  };
}

function tagPrefixOf(tag: string, version: string): string {
  if (tag.endsWith(version)) return tag.slice(0, tag.length - version.length);
  // Fallback: strip a trailing semver-ish suffix.
  return tag.replace(/[\d.]+(?:-[\w.]+)?$/, "") || "native-wrapper-v";
}

export function preparePacmanReleaseAssets(opts: {
  pacmanDir: string;
  tag: string;
  version: string;
  repository: string;
  slug?: string;
}): { tarGz: string; pkgbuild: string; srcinfo: string; rewritten: boolean } {
  const slug = opts.slug ?? "debate-ai";
  const found = findPacmanArtifacts(opts.pacmanDir);
  const tagPrefix = tagPrefixOf(opts.tag, opts.version);

  let pkgbuildText = readFileSync(found.pkgbuild, "utf8");
  let srcinfoText = readFileSync(found.srcinfo, "utf8");

  const pkg = rewritePkgbuildSource(pkgbuildText, found.archiveName, opts.repository, tagPrefix, slug);
  pkgbuildText = pkg.text;

  // When the PKGBUILD already has a remote URL (from tauri.conf pacman.source),
  // still ensure .SRCINFO matches the normalized release asset name if it was
  // left pointing at the local archive only.
  const src = rewriteSrcinfoSource(
    srcinfoText,
    found.archiveName,
    opts.repository,
    opts.tag,
    opts.version,
    slug,
  );
  srcinfoText = src.text;

  // If PKGBUILD already had https but used a non-normalized filename in the
  // URL, leave it — configure writes ${_pkgver} + normalized slug. Only write
  // when something changed.
  if (pkg.changed) writeFileSync(found.pkgbuild, pkgbuildText);
  if (src.changed) writeFileSync(found.srcinfo, srcinfoText);

  return {
    tarGz: found.tarGz,
    pkgbuild: found.pkgbuild,
    srcinfo: found.srcinfo,
    rewritten: pkg.changed || src.changed,
  };
}

function main(): void {
  const result = preparePacmanReleaseAssets({
    pacmanDir: env("PACMAN_DIR"),
    tag: env("TAG"),
    version: env("VERSION"),
    repository: env("GITHUB_REPOSITORY"),
    slug: process.env.RELEASE_ASSET_SLUG || "debate-ai",
  });
  // One path per line for `gh release upload $(…)` / xargs.
  console.log(result.tarGz);
  console.log(result.pkgbuild);
  console.log(result.srcinfo);
  if (result.rewritten) {
    console.error("Rewrote PKGBUILD / .SRCINFO source to the GitHub Release URL.");
  } else {
    console.error("PKGBUILD / .SRCINFO source already points at a remote URL (or needed no change).");
  }
}

if (import.meta.main) {
  main();
}
