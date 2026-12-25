/**
 * @fileoverview Logos, wordmarks and icon sets served from R2 instead of the
 * build.
 *
 * The build (`brandAssetsToR2` in vite.config.ts) turns every image import
 * from `packages/platform/debate-icons` and `packages/rankings/school-rank` (school wordmarks,
 * tournament logos, app and editor icons, the Debate AI wordmark),
 * plus the store badges `react-app-store-buttons` inlines as `data:` URIs,
 * into a `/brand-assets/<key>` URL and stages the file under
 * `dist/brand-assets/` instead of emitting it. `.github/scripts/
 * upload-brand-assets.mjs` copies that folder into the BUILD_ARCHIVE bucket,
 * and this module answers the URLs from it.
 *
 * Keys carry a content hash (`debate-icons/brand/logo.3f2a9c1b.png`), so an
 * object never changes and is cached for a year. Keys omit the domain folder
 * (`platform/`, `rankings/`) so existing R2 objects keep matching after those
 * packages moved. A key that is not in the bucket (the upload has not run
 * yet) is answered with the same file fetched from the public repository on
 * jsDelivr — with the domain folder restored — and re-served same-origin; a
 * redirect would break under the site's `img-src 'self'` CSP. A badge that
 * only exists inside its npm package is answered with a transparent
 * placeholder, so a missing object never breaks a page.
 *
 *     const brand = await brandAssetResponse(request, env.BUILD_ARCHIVE);
 *     if (brand) return brand;
 */

export const BRAND_ASSET_PATH_PREFIX = "/brand-assets/";

/** R2 key prefix inside the bucket, matching the URL path. */
export const BRAND_ASSET_KEY_PREFIX = "brand-assets/";

/** Keys under this prefix were extracted from an npm package and have no file in the repository. */
export const BRAND_ASSET_NPM_PREFIX = "npm/";

/** The repository's `packages/` folder on jsDelivr, for keys not yet uploaded. */
export const BRAND_ASSET_FALLBACK_ORIGIN = "https://cdn.jsdelivr.net/gh/debate/debate-ai.com@master/packages/";

const IMMUTABLE = "public, max-age=31536000, immutable";
const SHORT = "public, max-age=300";

const PLACEHOLDER_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>';

export const BRAND_ASSET_CONTENT_TYPES: Record<string, string> = {
  png: "image/png",
  svg: "image/svg+xml",
  webp: "image/webp",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  avif: "image/avif",
  ico: "image/x-icon",
};

const HASHED_NAME = /^(.*)\.([0-9a-f]{8})\.([a-z0-9]+)$/;

/**
 * The object key (and URL path, after `/brand-assets/`) for a file.
 *
 * @param sourcePath - Path relative to `packages/` with the domain folder
 *   stripped, such as `school-rank/colleges/yale.png`, or
 *   `npm/<package>/<name>.<ext>`.
 * @param hash - First 8 hex digits of the file's SHA-256.
 */
export function brandAssetKey(sourcePath: string, hash: string): string {
  const dot = sourcePath.lastIndexOf(".");
  return `${sourcePath.slice(0, dot)}.${hash}${sourcePath.slice(dot)}`;
}

/** The packages-relative key path a hashed key was made from, or `null` when it has none in the repository. */
export function brandAssetSourcePath(key: string): string | null {
  if (key.startsWith(BRAND_ASSET_NPM_PREFIX)) return null;
  const match = HASHED_NAME.exec(key);
  return match ? `${match[1]}.${match[3]}` : null;
}

/**
 * Filesystem path under `packages/` for a brand-asset key. Keys omit the
 * domain folder so R2 URLs stay stable; jsDelivr needs the current location
 * (`platform/debate-icons`, `rankings/school-rank`).
 */
export function brandAssetRepoPath(sourcePath: string): string {
  if (sourcePath.startsWith("debate-icons/")) return `platform/${sourcePath}`;
  if (sourcePath.startsWith("school-rank/")) return `rankings/${sourcePath}`;
  return sourcePath;
}

/** The slice of an R2 bucket binding this module reads. */
export interface BrandAssetBucket {
  get(key: string): Promise<{
    body: ReadableStream | null;
    httpEtag?: string;
    httpMetadata?: { contentType?: string };
  } | null>;
}

/** The key a `/brand-assets/…` pathname names, or `null` when it is not a well-formed one. */
export function brandAssetKeyFromPath(pathname: string): string | null {
  if (!pathname.startsWith(BRAND_ASSET_PATH_PREFIX)) return null;
  let key: string;
  try {
    key = decodeURIComponent(pathname.slice(BRAND_ASSET_PATH_PREFIX.length));
  } catch {
    return null;
  }
  if (!key || key.split("/").some((part) => part === "" || part === "." || part === "..")) return null;
  if (!HASHED_NAME.test(key)) return null;
  return key;
}

function contentTypeOf(key: string): string {
  return BRAND_ASSET_CONTENT_TYPES[key.slice(key.lastIndexOf(".") + 1).toLowerCase()] ?? "application/octet-stream";
}

function placeholder(head: boolean): Response {
  return new Response(head ? null : PLACEHOLDER_SVG, {
    headers: { "content-type": "image/svg+xml", "cache-control": SHORT, "x-brand-asset": "placeholder" },
  });
}

async function readObject(key: string, bucket: BrandAssetBucket | undefined): Promise<Response | null> {
  if (!bucket) return null;
  let object: Awaited<ReturnType<BrandAssetBucket["get"]>> = null;
  try {
    object = await bucket.get(BRAND_ASSET_KEY_PREFIX + key);
  } catch (error) {
    console.error("brand-assets: R2 read failed", key, error);
  }
  if (!object?.body) return null;
  const headers = new Headers({
    "content-type": object.httpMetadata?.contentType || contentTypeOf(key),
    "cache-control": IMMUTABLE,
    "x-content-type-options": "nosniff",
  });
  if (object.httpEtag) headers.set("etag", object.httpEtag);
  return new Response(object.body, { headers });
}

/**
 * Repository copy of a key that is not in R2 yet, re-served at the
 * `/brand-assets/…` URL so `img-src 'self'` (and the vinext optimizer) can
 * load it. Placeholder when the key has no repo source or the CDN miss fails.
 */
async function fallbackObject(
  key: string,
  head: boolean,
  fetcher: (url: string) => Promise<Response>,
): Promise<Response> {
  const source = brandAssetSourcePath(key);
  if (!source) return placeholder(head);
  let fallback: Response;
  try {
    fallback = await fetcher(BRAND_ASSET_FALLBACK_ORIGIN + brandAssetRepoPath(source));
  } catch (error) {
    console.error("brand-assets: fallback fetch failed", key, error);
    return placeholder(head);
  }
  if (!fallback.ok || (!head && !fallback.body)) return placeholder(head);
  const headers = new Headers({
    "content-type": contentTypeOf(key),
    "cache-control": SHORT,
    "x-brand-asset": "fallback",
    "x-content-type-options": "nosniff",
  });
  return new Response(head ? null : fallback.body, { headers });
}

/**
 * The response for a GET or HEAD of `/brand-assets/<key>`, or `null` for every
 * other request. Served from the bucket when the object is there; otherwise
 * the repository copy proxied same-origin, or a transparent placeholder.
 */
export async function brandAssetResponse(
  request: Request,
  bucket: BrandAssetBucket | undefined,
  fetcher: (url: string) => Promise<Response> = (url) => fetch(url),
): Promise<Response | null> {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  const key = brandAssetKeyFromPath(new URL(request.url).pathname);
  if (key === null) {
    if (!new URL(request.url).pathname.startsWith(BRAND_ASSET_PATH_PREFIX)) return null;
    return new Response("Not found\n", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  }
  const head = request.method === "HEAD";
  const stored = await readObject(key, bucket);
  if (stored) return head ? new Response(null, { headers: stored.headers }) : stored;
  return fallbackObject(key, head, fetcher);
}

/**
 * The image bytes for a `/brand-assets/…` path, for the `/_vinext/image`
 * optimizer. `null` when `path` is not a brand asset.
 */
export async function fetchBrandAsset(
  path: string,
  bucket: BrandAssetBucket | undefined,
  fetcher: (url: string) => Promise<Response> = (url) => fetch(url),
): Promise<Response | null> {
  const key = brandAssetKeyFromPath(new URL(path, "https://brand.invalid").pathname);
  if (key === null) return null;
  const stored = await readObject(key, bucket);
  if (stored) return stored;
  return fallbackObject(key, false, fetcher);
}
