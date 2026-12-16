/**
 * Launch-target resolution for the Tauri splash (dist/index.html).
 *
 * When the saved source is a remote site and there is no network, fall back to
 * the profile's bundled offline dashboard (offline/index.html) without changing
 * the saved preference — so the next online launch opens the preferred source
 * again. That dashboard is not a user-facing "Offline Mode" source; normal
 * offline use of local and cached cloud files comes from the live site's
 * service worker and webmanifest.
 */

/** A source URL without a scheme is a page shipped inside dist/. */
export function isBundled(url) {
  return typeof url === "string" && url.indexOf("://") === -1;
}

/** First bundled source URL from the profile/splash source list, if any. */
export function firstBundledUrl(sources) {
  if (!Array.isArray(sources)) return null;
  for (let i = 0; i < sources.length; i++) {
    const url = sources[i] && sources[i].url;
    if (typeof url === "string" && isBundled(url)) return url;
  }
  return null;
}

/**
 * Bundled path used when a remote source is unreachable. Prefers the profile's
 * dedicated offline.fallback over any bundled entry still listed in sources.
 */
export function offlineFallbackUrl({ offlineFallback, sources } = {}) {
  if (typeof offlineFallback === "string" && isBundled(offlineFallback)) {
    return offlineFallback;
  }
  return firstBundledUrl(sources);
}

/**
 * HEAD-check that a bundled page is present (the offline build is optional).
 * Same-origin under tauri://localhost / http://tauri.localhost.
 */
export async function probeBundledExists(url, { fetchImpl = fetch } = {}) {
  try {
    const res = await fetchImpl(url, { method: "HEAD", cache: "no-store" });
    return !!res && res.ok;
  } catch {
    return false;
  }
}

/**
 * Cross-origin reachability probe for a remote source. Uses no-cors so a
 * network success resolves even when CORS would hide the status; a timeout or
 * failed fetch means offline / unreachable.
 */
/**
 * Default reachability budget. 2.5s felt fine on desktop Wi-Fi; on older
 * phones a hung probe delayed the offline fallback that long. 1.2s still
 * catches a live origin and fails faster when there is none.
 */
export const DEFAULT_REMOTE_PROBE_MS = 1200

export async function probeRemoteReachable(
  url,
  { fetchImpl = fetch, timeoutMs = DEFAULT_REMOTE_PROBE_MS } = {},
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    await fetchImpl(url, {
      method: "GET",
      mode: "no-cors",
      cache: "no-store",
      signal: controller.signal,
    });
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * @param {object} opts
 * @param {string} opts.chosenUrl URL for the saved / default source
 * @param {Array<{ id?: string, label?: string, url: string }>} opts.sources
 * @param {string | null | undefined} [opts.offlineFallback] Profile offline.fallback path
 * @param {string} opts.fallbackUrl Used when a chosen bundled page is missing
 * @param {boolean | undefined} opts.online `navigator.onLine` when available
 * @param {(url: string) => Promise<boolean>} [opts.probeBundledExists]
 * @param {(url: string) => Promise<boolean>} [opts.probeRemoteReachable]
 * @returns {Promise<string>}
 */
export async function resolveLaunchUrl({
  chosenUrl,
  sources,
  offlineFallback,
  fallbackUrl,
  online,
  probeBundledExists: probeBundled = probeBundledExists,
  probeRemoteReachable: probeRemote = probeRemoteReachable,
}) {
  if (isBundled(chosenUrl)) {
    return (await probeBundled(chosenUrl)) ? chosenUrl : fallbackUrl;
  }

  // Remote source: treat explicit offline, or a failed reachability probe, as
  // no network and prefer the bundled offline dashboard when it exists.
  const reachable =
    online === false ? false : await probeRemote(chosenUrl);

  if (!reachable) {
    const bundled = offlineFallbackUrl({ offlineFallback, sources });
    if (bundled && (await probeBundled(bundled))) {
      return bundled;
    }
  }

  return chosenUrl;
}
