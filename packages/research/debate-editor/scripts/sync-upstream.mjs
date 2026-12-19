#!/usr/bin/env node
/**
 * Assembles `src/` from the vendored CardMirror tree plus this adapter.
 *
 * This package holds no independent copy of the editor. Upstream CardMirror is
 * the committed tree at `vendor/cardmirror`
 * (formerly `packages/debate-editor-cm` / `@debate-ai/cardmirror`);
 * what this package tracks is only what debate-ai.com adds to it:
 *
 *  - `patches/debate-ai.patch` — edits to upstream files, as a unified diff
 *    from upstream (at the commit pinned in `upstream.json`). The single
 *    scrolling toolbar strip, the embed hooks (`adoptEmbeddedDoc`, `hostPlugins`, `chromeHost`,
 *    narrow chrome), the settings sidebar, the account-sync wiring, and the
 *    rest.
 *  - `overlay/` — files upstream doesn't have: the React shell (`react/`,
 *    `ui/`) and our own engine modules (`editor/settings-tabs.ts`,
 *    `editor/chrome-host.ts`, the learn/quick-cards sync clients, …).
 *
 * `src/` is generated then committed (font binaries git-ignored): upstream's
 * `src/` at the pinned commit, the patch applied, the overlay copied on top.
 * Committing it mirrors `packages/tournaments/debate-tabroom/src/` so Codecov
 * can map coverage to tracked files. The package's exports point into it; it is
 * rebuilt on `postinstall`, `build` and `test`. `typecheck` does not assemble:
 * turbo runs it after this package's `build`, so tsc never reads a half-rebuilt
 * `src/`.
 *
 *   node scripts/sync-upstream.mjs               # assemble src/ (no-op when current)
 *   node scripts/sync-upstream.mjs --save        # record edits made in src/ into patches/ + overlay/
 *   node scripts/sync-upstream.mjs --check       # CI: the patch applies and src/ has no unrecorded edits
 *   node scripts/sync-upstream.mjs --force       # re-assemble, discarding unrecorded edits in src/
 *   node scripts/sync-upstream.mjs --if-available  # postinstall: skip, not fail, without upstream
 *
 * Edit `src/` as usual and run `--save`, or edit `overlay/` directly. An
 * assemble never overwrites unrecorded edits in `src/`; it stops and says so.
 *
 * To take new upstream commits, refresh the vendored tree and rebase onto it.
 * A local git checkout of CardMirror at `vendor/cardmirror` (with `.git`)
 * still works for git-based rebase; otherwise replace the tree and pin
 * `upstream.json` / `vendor/cardmirror/upstream.json` to the new commit first:
 *
 *   # after refreshing vendor/cardmirror to the new commit:
 *   node scripts/sync-upstream.mjs --rebase --ref <sha>
 *
 * A rebase three-way merges every upstream file (base: the old pin, ours:
 * src/, theirs: the new commit) with `git merge-file`, adds files upstream
 * added, drops files upstream deleted, then rewrites the patch and the pin.
 * Conflicts are left in `src/` with `<<<<<<< src` markers and listed; resolve
 * them, run `--save`, and commit `patches/`, `overlay/` and `upstream.json`
 * together with the vendored-tree bump.
 */

import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const PKG = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CONFIG_PATH = join(PKG, "upstream.json");
const config = JSON.parse(readFileSync(CONFIG_PATH, "utf8"));
const SUBMODULE = resolve(PKG, config.submodule);
const SRC = join(PKG, config.srcDir);
const OVERLAY = join(PKG, config.overlayDir);
const PATCH = join(PKG, config.patch);
const VENDOR_UPSTREAM = join(SUBMODULE, "upstream.json");
const VENDOR_SRC = join(SUBMODULE, config.upstreamSrcDir);
/** What the last assemble wrote to src/, so later runs can tell our output from hand edits. */
const MANIFEST = join(SRC, ".assembled.json");

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const log = (msg) => console.log(`[sync-upstream] ${msg}`);
const fail = (msg) => {
  console.error(`[sync-upstream] ${msg}`);
  process.exit(1);
};

function git(gitArgs, opts = {}) {
  const r = spawnSync("git", gitArgs, { encoding: opts.encoding ?? "utf8", maxBuffer: 1 << 30, cwd: opts.cwd });
  if (r.error) throw r.error;
  if (!opts.allowFail && r.status !== 0) {
    throw new Error(`git ${gitArgs.join(" ")} failed (${r.status}): ${r.stderr}`);
  }
  return r;
}

/** True when CardMirror still has its own `.git` (optional local clone for rebase). */
const isGitUpstream = () => existsSync(join(SUBMODULE, ".git"));
/** True when the vendored (or cloned) CardMirror tree is present. */
const submoduleCheckedOut = () =>
  isGitUpstream() || (existsSync(join(SUBMODULE, "package.json")) && existsSync(VENDOR_SRC));

function readVendorPin() {
  try {
    return JSON.parse(readFileSync(VENDOR_UPSTREAM, "utf8")).commit ?? null;
  } catch {
    return null;
  }
}

function requireSubmodule() {
  if (!submoduleCheckedOut()) {
    fail(
      `${relative(PKG, SUBMODULE)} is missing — restore the vendored CardMirror package ` +
        `(\`packages/research/debate-editor/vendor/cardmirror\`).`,
    );
  }
}

function resolveCommit(ref) {
  if (isGitUpstream()) {
    return git(["-C", SUBMODULE, "rev-parse", "--verify", `${ref}^{commit}`]).stdout.trim();
  }
  const pin = readVendorPin();
  if (ref === "HEAD" || ref === pin || ref === config.commit) {
    if (!pin) fail(`${relative(PKG, VENDOR_UPSTREAM)} has no commit pin.`);
    return pin;
  }
  fail(
    `vendored CardMirror has no git history — cannot resolve ref ${ref}. ` +
      `Refresh vendor/cardmirror to that commit (and its upstream.json), then retry.`,
  );
}

function hasCommit(ref) {
  if (isGitUpstream()) {
    return git(["-C", SUBMODULE, "cat-file", "-e", `${ref}^{commit}`], { allowFail: true }).status === 0;
  }
  const pin = readVendorPin();
  return Boolean(pin && (ref === pin || ref === config.commit));
}

function requirePinnedCommit() {
  if (isGitUpstream()) {
    if (!hasCommit(config.commit)) {
      log(`fetching the pinned upstream commit ${config.commit.slice(0, 8)} into ${relative(PKG, SUBMODULE)}`);
      git(["-C", SUBMODULE, "fetch", "--quiet", "--depth=1", "--no-tags", "origin", config.commit], { allowFail: true });
    }
    if (!hasCommit(config.commit)) {
      fail(
        `the pinned upstream commit ${config.commit} is missing from ${relative(PKG, SUBMODULE)} — ` +
          `fetch it into a CardMirror checkout there, or refresh the vendored tree.`,
      );
    }
    return;
  }
  const pin = readVendorPin();
  if (!pin) {
    fail(`${relative(PKG, VENDOR_UPSTREAM)} is missing a commit pin for the vendored CardMirror tree.`);
  }
  if (pin !== config.commit) {
    fail(
      `vendored CardMirror is pinned to ${pin} in ${relative(PKG, VENDOR_UPSTREAM)}, but ` +
        `${relative(PKG, CONFIG_PATH)} expects ${config.commit}. Refresh the tree or bump the pin, then --rebase.`,
    );
  }
  if (!existsSync(VENDOR_SRC)) {
    fail(`${relative(PKG, VENDOR_SRC)} is missing — the vendored CardMirror package is incomplete.`);
  }
}

/** Every file under upstream's src dir at `commit`, relative to it. */
function upstreamFiles(commit) {
  if (!isGitUpstream()) {
    requirePinnedCommit();
    if (commit !== config.commit) {
      fail(`vendored CardMirror can only read the pinned commit ${config.commit} (asked for ${commit}).`);
    }
    return listFiles(VENDOR_SRC);
  }
  const out = git(["-C", SUBMODULE, "ls-tree", "-r", "--name-only", commit, "--", `${config.upstreamSrcDir}/`]).stdout;
  const prefix = `${config.upstreamSrcDir}/`;
  return out.split("\n").filter(Boolean).map((p) => p.slice(prefix.length));
}

/** Upstream's copy of one file at `commit`, as bytes. */
function upstreamBlob(commit, path) {
  if (!isGitUpstream()) {
    requirePinnedCommit();
    if (commit !== config.commit) {
      fail(`vendored CardMirror can only read the pinned commit ${config.commit} (asked for ${commit}).`);
    }
    return readFileSync(join(VENDOR_SRC, path));
  }
  return git(["-C", SUBMODULE, "show", `${commit}:${config.upstreamSrcDir}/${path}`], { encoding: "buffer" }).stdout;
}

function readIfExists(path) {
  return existsSync(path) ? readFileSync(path) : null;
}

function write(path, bytes) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, bytes);
}

/** Every file under `dir`, relative to it, with `/` separators. */
function listFiles(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  const walk = (d) => {
    for (const entry of readdirSync(d, { withFileTypes: true })) {
      const full = join(d, entry.name);
      if (entry.isDirectory()) walk(full);
      else out.push(relative(dir, full).split(sep).join("/"));
    }
  };
  walk(dir);
  return out.sort();
}

function removeEmptyDirs(dir, root) {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) removeEmptyDirs(join(dir, entry.name), root);
  }
  if (dir !== root && readdirSync(dir).length === 0) rmSync(dir, { recursive: true });
}

const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const isBinary = (bytes) => bytes.subarray(0, 8000).includes(0);
/** Font binaries are not committed (see .gitignore); assemble skips them too. */
const skipCommittedPath = (path) => /\.woff2$/i.test(path);

// ── assemble ────────────────────────────────────────────────────────────────

/** Upstream at `commit` + the patch + the overlay, written into `dest`. */
function assembleInto(dest, commit) {
  const tmp = mkdtempSync(join(tmpdir(), "debate-editor-assemble-"));
  try {
    for (const path of upstreamFiles(commit)) write(join(tmp, "src", path), upstreamBlob(commit, path));
    // Applied in a scratch dir outside any repo, so `git apply` behaves like
    // `patch` and takes the a/src/… paths relative to it.
    const r = git(["apply", "--whitespace=nowarn", PATCH], { cwd: tmp, allowFail: true });
    if (r.status !== 0) {
      fail(
        `${relative(PKG, PATCH)} does not apply to upstream ${commit.slice(0, 8)}:\n${r.stderr}` +
          `  The patch was built against the commit pinned in upstream.json; if the submodule moved, use --rebase.`,
      );
    }
    rmSync(dest, { recursive: true, force: true });
    cpSync(join(tmp, "src"), dest, { recursive: true });
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  // Drop font binaries from the assembled tree — they are git-ignored and not
  // part of Debate AI coverage (see packages/research/debate-editor/.gitignore).
  for (const path of listFiles(dest)) {
    if (skipCommittedPath(path)) rmSync(join(dest, path), { force: true });
  }
  for (const path of listFiles(OVERLAY)) {
    if (skipCommittedPath(path)) continue;
    if (existsSync(join(dest, path))) {
      fail(`overlay/${path} shadows an upstream file — move the change into the patch (edit src/, then --save).`);
    }
    write(join(dest, path), readFileSync(join(OVERLAY, path)));
  }
}

/** The inputs an assembled src/ was built from; a change to any means a rebuild. */
function inputsKey() {
  const h = createHash("sha256");
  h.update(`${config.commit}\n`);
  h.update(readFileSync(PATCH));
  for (const path of listFiles(OVERLAY)) h.update(`\n${path}\n`).update(readFileSync(join(OVERLAY, path)));
  return h.digest("hex");
}

function readManifest() {
  try {
    return JSON.parse(readFileSync(MANIFEST, "utf8"));
  } catch {
    return null;
  }
}

/** Files in src/ that differ from what the last assemble wrote there. */
function unrecordedEdits() {
  const manifest = readManifest();
  if (!manifest) return listFiles(SRC).filter((p) => p !== ".assembled.json" && !skipCommittedPath(p));
  const edits = [];
  const seen = new Set();
  for (const path of listFiles(SRC)) {
    if (path === ".assembled.json" || skipCommittedPath(path)) continue;
    seen.add(path);
    if (manifest.files[path] !== hash(readFileSync(join(SRC, path)))) edits.push(path);
  }
  for (const path of Object.keys(manifest.files)) {
    if (skipCommittedPath(path)) continue;
    if (!seen.has(path)) edits.push(`${path} (deleted)`);
  }
  return edits;
}

function writeManifest() {
  const files = {};
  for (const path of listFiles(SRC)) {
    if (path === ".assembled.json" || skipCommittedPath(path)) continue;
    files[path] = hash(readFileSync(join(SRC, path)));
  }
  write(MANIFEST, `${JSON.stringify({ inputs: inputsKey(), commit: config.commit, files }, null, 2)}\n`);
}

/** CardMirror's collab binding only typechecks and runs with this dependency patch.
 *  CI installs with `--ignore-scripts`, so assemble — not patch-package — has to
 *  apply it. The patch is written for loro-prosemirror 0.4.3 and does not apply
 *  cleanly to 0.4.4. Bun installs the package behind a symlink, and `patch`
 *  will not follow that, so the apply targets the real directory. */
const LORO_PATCH = join(SUBMODULE, "patches", "loro-prosemirror+0.4.3.patch");
const LORO_MARK = "cardmirrorRegisterUndoStepHook";

function installedLoroDirs() {
  const dirs = new Set();
  for (const candidate of [
    join(PKG, "node_modules", "loro-prosemirror"),
    join(PKG, "..", "..", "..", "node_modules", "loro-prosemirror"),
  ]) {
    if (existsSync(candidate)) dirs.add(realpathSync(candidate));
  }
  return [...dirs];
}

function applyLoroProsemirrorPatch() {
  if (!existsSync(LORO_PATCH)) return;
  for (const dir of installedLoroDirs()) {
    const dts = join(dir, "dist", "index.d.ts");
    if (!existsSync(dts)) continue;
    if (readFileSync(dts, "utf8").includes(LORO_MARK)) continue;
    const version = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")).version;
    if (version !== "0.4.3") {
      fail(
        `loro-prosemirror@${version} is installed at ${dir}; ` +
          `${relative(PKG, LORO_PATCH)} applies to 0.4.3. Keep @debate-ai/editor on loro-prosemirror@0.4.3.`,
      );
    }
    const r = spawnSync("patch", ["-p3", "--forward", "--batch", "-d", dir], {
      input: readFileSync(LORO_PATCH),
      encoding: "utf8",
    });
    if (r.status !== 0 || !readFileSync(dts, "utf8").includes(LORO_MARK)) {
      fail(`failed to apply ${relative(PKG, LORO_PATCH)} to ${dir}:\n${r.stdout ?? ""}\n${r.stderr ?? ""}`);
    }
    log(`patched loro-prosemirror 0.4.3 at ${dir}`);
  }
}

function assemble({ force = false, quiet = false } = {}) {
  // Patch before the src/ early-return: a current tree still needs the
  // installed binding patched, and typecheck does not assemble on its own.
  applyLoroProsemirrorPatch();
  if (!submoduleCheckedOut()) {
    if (existsSync(MANIFEST) || flag("--if-available")) {
      log(`${relative(PKG, SUBMODULE)} is missing — keeping the existing src/.`);
      return;
    }
    fail(
      `${relative(PKG, SUBMODULE)} is missing — restore the vendored CardMirror package ` +
        `(\`packages/research/debate-editor/vendor/cardmirror\`).`,
    );
  }
  requirePinnedCommit();
  const inputs = inputsKey();
  const manifest = readManifest();
  const edits = existsSync(SRC) ? unrecordedEdits() : [];
  if (!force && manifest?.inputs === inputs && edits.length === 0) {
    if (!quiet) log(`src/ is current (upstream ${config.commit.slice(0, 8)} + patch + overlay)`);
    return;
  }
  if (!force && edits.length && manifest) {
    fail(
      `src/ has ${edits.length} unrecorded edit(s) — record them with --save, or discard them with --force:\n` +
        edits.slice(0, 20).map((e) => `  - ${e}`).join("\n") +
        (edits.length > 20 ? `\n  … and ${edits.length - 20} more` : ""),
    );
  }
  assembleInto(SRC, config.commit);
  writeManifest();
  const head = resolveCommit("HEAD");
  if (head !== config.commit) {
    log(
      `note: vendored CardMirror is at ${head.slice(0, 8)}, the patch is pinned to ${config.commit.slice(0, 8)} — run --rebase to take it.`,
    );
  }
  log(`assembled src/ from upstream ${config.commit.slice(0, 8)} + ${relative(PKG, PATCH)} + ${relative(PKG, OVERLAY)}/`);
}

// ── save ────────────────────────────────────────────────────────────────────

/**
 * The patch: a diff from upstream at `commit` to src/, over upstream's files
 * only (our own files live in overlay/). Both sides are written fresh into a
 * temp dir so file modes and line endings can't show up as spurious changes.
 */
function buildPatch(commit) {
  const tmp = mkdtempSync(join(tmpdir(), "debate-editor-patch-"));
  try {
    for (const path of upstreamFiles(commit)) {
      if (skipCommittedPath(path)) continue;
      write(join(tmp, "u", path), upstreamBlob(commit, path));
      const ours = readIfExists(join(SRC, path));
      if (ours) write(join(tmp, "d", path), ours);
    }
    mkdirSync(join(tmp, "d"), { recursive: true });
    const r = git(
      ["-c", "core.quotepath=off", "diff", "--no-index", "--no-color", "--binary", "--no-prefix", "--no-renames", "u", "d"],
      { cwd: tmp, allowFail: true },
    );
    if (r.status !== 0 && r.status !== 1) throw new Error(`git diff failed: ${r.stderr}`);
    // Header paths point at the temp dirs; rewrite them to src/ so `git
    // apply` works from the assemble scratch dir.
    const body = r.stdout
      .split("\n")
      .map((line) =>
        /^(diff --git |--- |\+\+\+ )/.test(line)
          ? line.replace(/(^| )u\//g, "$1a/src/").replace(/(^| )d\//g, "$1b/src/")
          : line,
      )
      .join("\n");
    const header =
      `# debate-ai.com changes to upstream CardMirror (vendor/cardmirror).\n` +
      `# Base: ${config.repository} @ ${commit}\n` +
      `# Generated by scripts/sync-upstream.mjs — edit src/ and run --save; do not edit by hand.\n`;
    return header + body;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

function patchStats(patch) {
  const files = (patch.match(/^diff --git /gm) ?? []).length;
  const added = (patch.match(/^\+(?!\+\+ )/gm) ?? []).length;
  const removed = (patch.match(/^-(?!-- )/gm) ?? []).length;
  return `${files} upstream files changed, +${added} −${removed}`;
}

/** Record src/ into patches/ (upstream files) and overlay/ (ours). */
function save() {
  requireSubmodule();
  requirePinnedCommit();
  if (!existsSync(SRC)) fail("src/ has not been assembled — nothing to save.");
  const upstream = new Set(upstreamFiles(config.commit));
  const patch = buildPatch(config.commit);
  write(PATCH, patch);
  const ours = listFiles(SRC).filter((p) => p !== ".assembled.json" && !skipCommittedPath(p) && !upstream.has(p));
  rmSync(OVERLAY, { recursive: true, force: true });
  for (const path of ours) write(join(OVERLAY, path), readFileSync(join(SRC, path)));
  writeManifest();
  log(`wrote ${relative(PKG, PATCH)} (${patchStats(patch)}) and ${relative(PKG, OVERLAY)}/ (${ours.length} files)`);
}

// ── check ───────────────────────────────────────────────────────────────────

function check() {
  if (!submoduleCheckedOut()) {
    log(`${relative(PKG, SUBMODULE)} missing — skipping the check.`);
    return;
  }
  if (!hasCommit(config.commit)) {
    log(`pinned commit ${config.commit} is not available in ${relative(PKG, SUBMODULE)} — skipping the check.`);
    return;
  }
  // The patch applies cleanly and the overlay shadows nothing (both fail() inside).
  const tmp = mkdtempSync(join(tmpdir(), "debate-editor-check-"));
  try {
    assembleInto(join(tmp, "src"), config.commit);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  // An assembled src/ with hand edits would be lost on the next assemble.
  if (existsSync(MANIFEST)) {
    const edits = unrecordedEdits();
    if (edits.length) {
      fail(
        `src/ has ${edits.length} edit(s) not recorded in patches/ or overlay/. Run:\n` +
          `    node packages/research/debate-editor/scripts/sync-upstream.mjs --save\n` +
          edits.slice(0, 20).map((e) => `  - ${e}`).join("\n"),
      );
    }
  }
  log(`ok — upstream ${config.commit.slice(0, 8)} + ${relative(PKG, PATCH)} (${patchStats(readFileSync(PATCH, "utf8"))}) + ${relative(PKG, OVERLAY)}/`);
}

// ── rebase ──────────────────────────────────────────────────────────────────

/** Three-way merge `src/` from upstream `base` onto upstream `target`. */
function rebase(base, target) {
  const baseFiles = new Set(upstreamFiles(base));
  const targetFiles = new Set(upstreamFiles(target));
  const conflicts = [];
  let merged = 0;
  let added = 0;
  let removed = 0;
  const tmp = mkdtempSync(join(tmpdir(), "debate-editor-sync-"));
  try {
    for (const path of new Set([...baseFiles, ...targetFiles])) {
      const dest = join(SRC, path);
      const ours = readIfExists(dest);
      const baseBytes = baseFiles.has(path) ? upstreamBlob(base, path) : null;
      const theirs = targetFiles.has(path) ? upstreamBlob(target, path) : null;

      if (!baseBytes) {
        // Upstream added it. A same-named file of ours would be silently
        // replaced — stop instead and let a human pick a new name for ours.
        if (ours && !ours.equals(theirs)) {
          conflicts.push(`${path} (upstream added a file with the same name as one of ours)`);
        } else if (!ours) {
          write(dest, theirs);
          added++;
        }
        continue;
      }
      if (!theirs) {
        // Upstream deleted it: drop it too, unless we had changed it.
        if (ours && !ours.equals(baseBytes)) {
          conflicts.push(`${path} (upstream deleted it; we had changed it)`);
        } else if (ours) {
          rmSync(dest);
          removed++;
        }
        continue;
      }
      if (!ours) {
        // We deleted it (recorded in the patch). Fine while upstream leaves it alone.
        if (!theirs.equals(baseBytes)) conflicts.push(`${path} (we deleted it; upstream changed it)`);
        continue;
      }
      if (theirs.equals(baseBytes) || ours.equals(theirs)) continue;
      if (ours.equals(baseBytes)) {
        write(dest, theirs);
        merged++;
        continue;
      }
      if (isBinary(ours) || isBinary(theirs)) {
        conflicts.push(`${path} (binary, changed on both sides — src/ keeps ours)`);
        continue;
      }
      writeFileSync(join(tmp, "base"), baseBytes);
      writeFileSync(join(tmp, "theirs"), theirs);
      const r = git(["merge-file", "-L", "src", "-L", "base", "-L", "upstream", dest, join(tmp, "base"), join(tmp, "theirs")], {
        allowFail: true,
      });
      if (r.status < 0 || r.status === null) throw new Error(`git merge-file failed on ${path}: ${r.stderr}`);
      if (r.status > 0) conflicts.push(`${path} (${r.status} conflict${r.status === 1 ? "" : "s"})`);
      merged++;
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  removeEmptyDirs(SRC, SRC);
  log(`${merged} files merged, ${added} added, ${removed} removed`);
  return conflicts;
}

// ── main ────────────────────────────────────────────────────────────────────
if (flag("--check")) {
  check();
} else if (flag("--save")) {
  save();
} else if (flag("--rebase")) {
  requireSubmodule();
  if (!isGitUpstream() && !option("--ref")) {
    fail(
      `--rebase on the vendored CardMirror tree needs --ref <sha> after you refresh ` +
        `vendor/cardmirror to that commit (and update its upstream.json). ` +
        `A local git checkout at vendor/cardmirror also works without --ref.`,
    );
  }
  requirePinnedCommit();
  assemble({ quiet: true });
  const target = resolveCommit(option("--ref") ?? "HEAD");
  if (target === config.commit) {
    log(`already at ${target.slice(0, 8)} — nothing to rebase`);
  } else if (!isGitUpstream()) {
    fail(
      `cannot three-way rebase onto ${target.slice(0, 8)} without git history in ` +
        `${relative(PKG, SUBMODULE)}. Refresh the vendored tree to ${target}, set both ` +
        `upstream.json pins, then re-assemble (or keep a temporary CardMirror git checkout for --rebase).`,
    );
  } else {
    log(`rebasing src/ from upstream ${config.commit.slice(0, 8)} onto ${target.slice(0, 8)}`);
    const conflicts = rebase(config.commit, target);
    config.commit = target;
    writeFileSync(CONFIG_PATH, `${JSON.stringify(config, null, 2)}\n`);
    log(`pinned upstream.json to ${target}`);
    if (conflicts.length) {
      console.error(`[sync-upstream] ${conflicts.length} file(s) need a hand merge — resolve them in src/, then run --save:`);
      for (const c of conflicts) console.error(`  - ${c}`);
      process.exitCode = 1;
    } else {
      save();
    }
  }
} else {
  assemble({ force: flag("--force") });
}
