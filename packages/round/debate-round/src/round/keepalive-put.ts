/**
 * @fileoverview The PUT behind saving a flow or round to the account, which can
 * be asked to outlive the page.
 *
 * @module round/keepalive-put
 */

/**
 * Most bytes of flow and round bodies in flight with `keepalive` at once.
 * Browsers refuse a keepalive request that takes a page past 64 KiB of them,
 * and the tool-record sync may use 32,000 of those as the page closes
 * (`tool-records-client.ts` in debate-search-evidence).
 */
export const MAX_KEEPALIVE_BYTES = 30_000;

let keepaliveBytes = 0;

/**
 * Sends `body` as a JSON PUT. With `keepalive` the request can finish after the
 * page has closed; a body too big for that goes as an ordinary request, which
 * still finishes if the page was only hidden.
 */
export async function putJson(url: string, body: unknown, keepalive = false): Promise<Response> {
  const text = JSON.stringify(body);
  const init: RequestInit = { method: "PUT", headers: { "content-type": "application/json" }, body: text };
  const bytes = keepalive ? new TextEncoder().encode(text).length : 0;
  if (!keepalive || keepaliveBytes + bytes > MAX_KEEPALIVE_BYTES) return fetch(url, init);
  keepaliveBytes += bytes;
  try {
    return await fetch(url, { ...init, keepalive: true });
  } finally {
    keepaliveBytes -= bytes;
  }
}
