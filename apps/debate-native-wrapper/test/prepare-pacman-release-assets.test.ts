import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";

import {
  findPacmanArtifacts,
  normalizedLinuxTarGz,
  pkgbuildSourceEntry,
  preparePacmanReleaseAssets,
  rewritePkgbuildSource,
  rewriteSrcinfoSource,
  srcinfoSourceEntry,
} from "../scripts/prepare-pacman-release-assets.ts";

const ARCHIVE = "Debate.AI_1.0.0_x86_64.tar.gz";
const REPO = "debate/debate-ai.com";
const TAG = "native-wrapper-v1.0.0";
const VERSION = "1.0.0";
const SLUG = "debate-ai";

describe("prepare-pacman-release-assets", () => {
  it("builds the normalized linux archive name", () => {
    expect(normalizedLinuxTarGz(SLUG, VERSION)).toBe("debate-ai-1.0.0-linux-x64.tar.gz");
  });

  it("builds PKGBUILD and .SRCINFO source entries", () => {
    expect(pkgbuildSourceEntry(ARCHIVE, REPO, "native-wrapper-v", SLUG)).toBe(
      `${ARCHIVE}::https://github.com/${REPO}/releases/download/native-wrapper-v\${_pkgver}/${SLUG}-\${_pkgver}-linux-x64.tar.gz`,
    );
    expect(srcinfoSourceEntry(ARCHIVE, REPO, TAG, VERSION, SLUG)).toBe(
      `${ARCHIVE}::https://github.com/${REPO}/releases/download/${TAG}/debate-ai-1.0.0-linux-x64.tar.gz`,
    );
  });

  it("rewrites a local-only PKGBUILD source and leaves remote ones alone", () => {
    const local = `pkgname='debate-ai-bin'\nsource_x86_64=("${ARCHIVE}")\nsha512sums_x86_64=('abc')\n`;
    const rewritten = rewritePkgbuildSource(local, ARCHIVE, REPO, "native-wrapper-v", SLUG);
    expect(rewritten.changed).toBe(true);
    expect(rewritten.text).toContain("https://github.com/debate/debate-ai.com/releases/download/");
    expect(rewritten.text).toContain("${_pkgver}");
    expect(rewritten.text).toContain(`${ARCHIVE}::`);

    const remote = `source_x86_64=("${ARCHIVE}::https://example.test/a.tar.gz")\n`;
    expect(rewritePkgbuildSource(remote, ARCHIVE, REPO, "native-wrapper-v", SLUG).changed).toBe(false);
  });

  it("rewrites a local-only .SRCINFO source", () => {
    const local = `\tsource_x86_64 = ${ARCHIVE}\n\tsha512sums_x86_64 = abc\n`;
    const rewritten = rewriteSrcinfoSource(local, ARCHIVE, REPO, TAG, VERSION, SLUG);
    expect(rewritten.changed).toBe(true);
    expect(rewritten.text).toContain(
      `\tsource_x86_64 = ${ARCHIVE}::https://github.com/${REPO}/releases/download/${TAG}/debate-ai-1.0.0-linux-x64.tar.gz`,
    );
  });

  it("finds and prepares artifacts in a pacman bundle directory", () => {
    const dir = mkdtempSync(join(tmpdir(), "pacman-"));
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, ARCHIVE), "fake-archive");
    writeFileSync(
      join(dir, "PKGBUILD"),
      `pkgname='debate-ai-bin'\n_pkgver='1.0.0'\nsource_x86_64=("${ARCHIVE}")\nsha512sums_x86_64=('deadbeef')\n`,
    );
    writeFileSync(
      join(dir, ".SRCINFO"),
      `pkgbase = debate-ai-bin\n\tsource_x86_64 = ${ARCHIVE}\n\tsha512sums_x86_64 = deadbeef\n\npkgname = debate-ai-bin\n`,
    );

    const found = findPacmanArtifacts(dir);
    expect(found.archiveName).toBe(ARCHIVE);

    const prepared = preparePacmanReleaseAssets({
      pacmanDir: dir,
      tag: TAG,
      version: VERSION,
      repository: REPO,
      slug: SLUG,
    });
    expect(prepared.rewritten).toBe(true);
    expect(readFileSync(prepared.pkgbuild, "utf8")).toContain("https://github.com/");
    expect(readFileSync(prepared.srcinfo, "utf8")).toContain("debate-ai-1.0.0-linux-x64.tar.gz");
  });
});
