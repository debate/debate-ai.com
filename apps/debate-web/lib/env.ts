/**
 * Access environment variables consistently across Next.js and CF Workers.
 * Falls back to process.env for local development.
 *
 * Worker `env` also holds non-string bindings (D1, R2, …) typed as `unknown`
 * on the dual-D1 context — only return string plaintext vars here.
 */
import { getCloudflareContext } from "./database/context";

export function getEnv(key: string): string | undefined {
  // Try Cloudflare Workers env binding first
  const context = getCloudflareContext();
  const fromWorker = context?.env?.[key];
  if (typeof fromWorker === "string" && fromWorker.length > 0) {
    return fromWorker;
  }

  // Fall back to process.env for local/Next.js
  return process.env[key];
}
