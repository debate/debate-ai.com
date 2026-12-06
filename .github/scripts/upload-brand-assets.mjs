#!/usr/bin/env node
/**
 * Uploads the build's logos, wordmarks and icons into R2, where the Worker
 * serves them at `/brand-assets/<key>` (apps/debate-web/lib/brand-assets).
 *
 * The build no longer ships these files: `brandAssetsToR2` in
 * apps/debate-web/vite.config.ts points every import at its `/brand-assets/`
 * URL and stages the file under `dist/brand-assets/`. Until a key is uploaded
 * the Worker proxies the repository copy from jsDelivr same-origin (or, for
 * an image that only exists inside an npm package, a transparent placeholder),
 * so pages keep working under `img-src 'self'`, just without the year-long
 * cache.
 *
 * Runs from apps/debate-web after `bun run build`:
 *
 *   1. creates the bucket if it does not exist yet;
 *   2. reads `brand-assets/_keys.txt`, the keys already uploaded;
 *   3. uploads the staged files that are not in it (`wrangler r2 bulk put`);
 *   4. writes the updated list back.
 *
 * Keys are content-hashed, so a key never needs re-uploading.
 *
 * Usage: node ../../.github/scripts/upload-brand-assets.mjs
 *   BRAND_ASSETS_BUCKET  bucket name, default debate-ai-build-archive (the
 *                        BUILD_ARCHIVE binding the Worker reads)
 *   BRAND_ASSETS_DIR     staging dir, default dist/brand-assets
 *   BRAND_ASSETS_FORCE   set to 1 to re-upload every staged file
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join, relative, sep } from "node:path";

const BUCKET = process.env.BRAND_ASSETS_BUCKET || "debate-ai-build-archive";
const DIR = process.env.BRAND_ASSETS_DIR || "dist/brand-assets";
const FORCE = process.env.BRAND_ASSETS_FORCE === "1";
/** Matches BRAND_ASSET_KEY_PREFIX in apps/debate-web/lib/brand-assets/index.ts. */
const KEY_PREFIX = "brand-assets/";
const MANIFEST_KEY = `${KEY_PREFIX}_keys.txt`;
const CONTENT_TYPES = {
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".avif": "image/avif",
  ".ico": "image/x-icon",
};

function wrangler(args, { quiet = false } = {}) {
  const result = spawnSync("npx", ["wrangler", ...args], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    env: process.env,
  });
  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
  if (!quiet) process.stdout.write(output);
  return { ok: result.status === 0, output };
}

function listFiles(dir) {
  const out = [];
  const walk = (current) => {
    for (const name of readdirSync(current)) {
      const full = join(current, name);
      if (statSync(full).isDirectory()) walk(full);
      else out.push(relative(DIR, full).split(sep).join("/"));
    }
  };
  walk(dir);
  return out;
}

if (!existsSync(DIR)) {
  console.error(`${DIR} does not exist — run the build first.`);
  process.exit(1);
}

if (!wrangler(["r2", "bucket", "info", BUCKET], { quiet: true }).ok) {
  console.log(`Creating R2 bucket ${BUCKET}…`);
  const created = wrangler(["r2", "bucket", "create", BUCKET]);
  if (!created.ok && !/already exists/i.test(created.output)) {
    console.error(`Could not create ${BUCKET}.`);
    process.exit(1);
  }
}

const work = mkdtempSync(join(tmpdir(), "brand-assets-"));
const manifestPath = join(work, "keys.txt");
const uploaded = new Set();
if (!FORCE && wrangler(["r2", "object", "get", `${BUCKET}/${MANIFEST_KEY}`, "--remote", "--file", manifestPath], { quiet: true }).ok) {
  for (const line of readFileSync(manifestPath, "utf8").split("\n")) if (line) uploaded.add(line);
}

const files = listFiles(DIR);
const fresh = files.filter((key) => !uploaded.has(key));
console.log(`${files.length} brand assets staged, ${files.length - fresh.length} already in ${BUCKET}, ${fresh.length} to upload.`);

// `r2 bulk put` takes one content type per call, so upload per extension.
const byType = new Map();
for (const key of fresh) {
  const type = CONTENT_TYPES[extname(key).toLowerCase()] ?? "application/octet-stream";
  byType.set(type, [...(byType.get(type) ?? []), key]);
}
for (const [type, keys] of byType) {
  const listPath = join(work, `bulk-${keys.length}-${type.replace(/\W/g, "_")}.json`);
  writeFileSync(listPath, JSON.stringify(keys.map((key) => ({ key: KEY_PREFIX + key, file: join(DIR, key) }))));
  const put = wrangler([
    "r2", "bulk", "put", BUCKET,
    "--remote",
    "--filename", listPath,
    "--concurrency", "20",
    "--content-type", type,
    "--cache-control", "public, max-age=31536000, immutable",
    "--force",
  ], { quiet: true });
  if (!put.ok) {
    console.error(put.output.slice(-4000));
    console.error("Upload failed; the key list is left as it was so the next run retries.");
    process.exit(1);
  }
  for (const key of keys) uploaded.add(key);
}

if (fresh.length > 0) {
  writeFileSync(manifestPath, [...uploaded].sort().join("\n") + "\n");
  const saved = wrangler([
    "r2", "object", "put", `${BUCKET}/${MANIFEST_KEY}`,
    "--remote",
    "--file", manifestPath,
    "--content-type", "text/plain; charset=utf-8",
  ], { quiet: true });
  if (!saved.ok) {
    console.error(saved.output.slice(-2000));
    process.exit(1);
  }
}

console.log(`Done. ${uploaded.size} brand assets in ${BUCKET}.`);
