import grab from "grab-url/slim";
/**
 * Derived (rather than imported as a named type) because grab-url's published
 * .d.ts re-exports its option types through an extensionless relative
 * specifier that Node's ESM resolver — and TypeScript's "nodenext" module
 * resolution, used to build this package — can't follow; grab's own default
 * export resolves fine, so its call signature is used to recover the type.
 */
export type GrabOptions = NonNullable<Parameters<typeof grab>[1]>;
/**
 * grab options every client starts with, so an SDK call gets grab's retries
 * and timeout without being configured. Override any of them client-wide with
 * `createClient({ grab })` / `setConfig({ grab })`, or per call with
 * `{ grab }` on the operation.
 *
 * {@link SAFE_METHOD_ONLY} names the ones that reach a read and nothing else —
 * serving a POST from cache, or replaying a DELETE that failed, would change
 * what the API was asked to do.
 */
export declare const DEFAULT_GRAB_OPTIONS: {
    /**
     * Caching is configured but left off: an SDK that served a GET from a
     * minute-old cache would hand back pre-write data after a POST to the same
     * resource, which is not a default anyone can opt out of after the fact.
     * Turn it on with `grab: { cache: true }` — the window below is already set.
     */
    readonly cache: false;
    /** Seconds a cached response stays fresh, once `cache` is on. */
    readonly cacheForTime: 60;
    /** Retries for a read that failed. */
    readonly retryAttempts: 2;
    /** Seconds before a request is aborted. */
    readonly timeout: 30;
};
/**
 * Attaches grab's Ctrl+Alt+I request inspector — a modal listing every request
 * this SDK made, with its parsed response — and makes sure the log it reads is
 * the one this SDK writes to.
 *
 * grab keeps that log on the *global* grab (`window.grab.log`) rather than on
 * the instance a caller holds, so an SDK bundled without anything else
 * importing grab has to publish one; otherwise nothing is ever recorded and
 * the modal opens empty.
 *
 * @returns Whether the inspector is now listening (false outside a browser).
 */
export declare function attachDevTools(): boolean;
/** Default Debate AI API origin used when a client isn't given its own baseUrl. */
export declare const DEFAULT_BASE_URL = "https://debate-ai.com/api";
export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
export interface ClientConfig {
    /** Origin + path prefix every request is resolved against. */
    baseUrl?: string;
    /** Headers merged into every request (per-request headers win on conflict). */
    headers?: Record<string, string>;
    /**
     * Grab options applied to every request, over {@link DEFAULT_GRAB_OPTIONS}.
     * {@link SAFE_METHOD_ONLY} entries here reach reads only; a write asks for
     * them with its own `{ grab }`.
     */
    grab?: Partial<GrabOptions>;
    /**
     * default=true Attach grab's Ctrl+Alt+I request inspector. Set false to
     * leave the keyboard shortcut and the global `window.grab` alone.
     */
    devtools?: boolean;
}
export interface RequestOptions<TBody = unknown> {
    /** OpenAPI-style path, e.g. "/coach-materials/{materialId}". */
    url: string;
    method?: HttpMethod;
    /** Values substituted into "{name}" segments of `url`. */
    path?: Record<string, string | number | boolean | undefined>;
    /** Serialized onto the URL for GET/DELETE requests. */
    query?: Record<string, unknown>;
    /** JSON-serialized as the request body for POST/PUT/PATCH requests. */
    body?: TBody;
    headers?: Record<string, string>;
    /** Per-request override/extension of the client's grab defaults. */
    grab?: Partial<GrabOptions>;
}
export interface RequestResult<TResponse = unknown> {
    data?: TResponse;
    error?: string;
}
export interface Client {
    getConfig: () => ClientConfig;
    setConfig: (config: ClientConfig) => ClientConfig;
    request: <TResponse = unknown, TBody = unknown>(options: RequestOptions<TBody>) => Promise<RequestResult<TResponse>>;
}
/**
 * Creates a client that sends every SDK call through grab() instead of raw
 * fetch/axios, so caching, retries, rate limiting, request dedupe, and mocks
 * (via `grab.mock`) all apply — starting from {@link DEFAULT_GRAB_OPTIONS},
 * which `config.grab` overrides.
 *
 * In a browser it also attaches grab's Ctrl+Alt+I request inspector, unless
 * `config.devtools` is false.
 */
export declare function createClient(config?: ClientConfig): Client;
/** Shared default client, pointed at https://debate-ai.com/api. Call `setConfig` to point it elsewhere (e.g. a staging origin, or a local dev server). */
export declare const client: Client;
//# sourceMappingURL=client.d.ts.map