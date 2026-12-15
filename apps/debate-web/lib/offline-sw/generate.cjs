const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const pkg = require("../../package.json");

// Client assets: Vite plugin v2 writes them under
// `.cloudflare/output/v*/workers/default/assets`. `emit-wrangler-from-build-output.mjs`
// symlinks that directory to `dist/client` so this scan (and archive/smoke
// scripts) keep a stable path. Prefer the symlink when present; otherwise
// resolve Build Output directly so a partial build still works.
function resolveClientAssetsDir() {
  const linked = "dist/client";
  if (fs.existsSync(linked)) return linked;
  const outputRoot = path.join(".cloudflare", "output");
  if (!fs.existsSync(outputRoot)) {
    throw new Error(
      `${linked} and ${outputRoot} are missing; run \`vinext build\` (and emit-wrangler) before generating the service worker.`,
    );
  }
  const versions = fs
    .readdirSync(outputRoot, { withFileTypes: true })
    .filter((e) => e.isDirectory() && /^v\d+$/.test(e.name))
    .map((e) => e.name)
    .sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
  for (let i = versions.length - 1; i >= 0; i--) {
    const candidate = path.join(outputRoot, versions[i], "workers", "default", "assets");
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error(
    `No client assets under ${outputRoot}; run \`vinext build\` before generating the service worker.`,
  );
}
const folderPath = resolveClientAssetsDir();

// Files in the build output we must not precache: source maps, Vite's internal
// manifest dir, Cloudflare routing files, and the service worker itself
// (the browser manages the SW script; caching it would pin a stale worker).
const EXCLUDE_EXACT = new Set([
  "service-worker.js",
  "_headers",
  "_redirects",
  ".assetsignore",
  ".DS_Store",
]);
const isExcluded = (relPath) => {
  if (relPath.endsWith(".map")) return true;
  if (relPath.split("/").includes(".vite")) return true;
  // Server-read data (the 2.4 MB authors snapshot), not something a page loads.
  if (relPath.startsWith("_data/")) return true;
  if (EXCLUDE_EXACT.has(relPath)) return true;
  return false;
};

function getAllFilesInDir(dir) {
  if (!fs.existsSync(dir)) {
    throw new Error(`${dir} does not exist; run \`vinext build\` before generating the service worker.`);
  }

  const entries = fs.readdirSync(dir, { withFileTypes: true });
  return entries.flatMap((entry) => {
    const fullPath = path.join(dir, entry.name);
    return entry.isDirectory() ? getAllFilesInDir(fullPath) : [fullPath];
  });
}

// Static assets emitted by the Vite build, served at the site root.
const staticFiles = getAllFilesInDir(folderPath)
  .map((f) => path.relative(folderPath, f).split(path.sep).join("/"))
  .filter((rel) => !isExcluded(rel))
  .map((rel) => `/${rel}`)
  .sort();

const allFiles = staticFiles;

const fileList = allFiles.length
  ? `export const APP_FILE_LIST = [\n  ${allFiles.map((f) => `'${f}'`).join(",\n  ")}\n];\n`
  : "export const APP_FILE_LIST: string[] = [];\n";
fs.writeFileSync("./lib/offline-sw/app-file-list.ts", fileList);

// The worker names its cache after VERSION and deletes every other cache on
// activate, so VERSION has to change whenever the build output does. Using
// `pkg.version` alone did not: it has sat at the same number across many
// deploys, so every build reused one cache and the purge in `onActivate` was a
// no-op. Entries cached by an older build — including the RSC payloads the
// router fetches for client-side navigation — outlived the build they came
// from and were served in preference to the current one. Fold a digest of the
// emitted files into the version so each distinct build gets its own cache.
const buildDigest = crypto.createHash("sha256");
for (const rel of allFiles) {
  buildDigest.update(rel);
  buildDigest.update(fs.readFileSync(path.join(folderPath, rel.slice(1))));
}
const VERSION = `${pkg.version}-${buildDigest.digest("hex").slice(0, 12)}`;

const versionFile = `export const VERSION = '${VERSION}';\n`;
fs.writeFileSync("./lib/offline-sw/version.ts", versionFile);

console.log(
  `Generated app-file-list.ts (${allFiles.length} files) and version.ts (v${VERSION}) from ${folderPath}`,
);
