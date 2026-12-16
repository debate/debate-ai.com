/**
 * The wrapper's offline dashboard: the whole debate-ai.com app (`debate-webview`)
 * bundled into the app as dist/offline/, so the window has something to show
 * when a remote source is unreachable at launch. This is an automatic
 * fallback from splash-resolve.js — not a user-facing "Offline Mode" source
 * in settings or the tray's Load From menu. See src-tauri/src/app_source.rs
 * and the profile's offline.fallback field.
 *
 * This is the same package the website mounts from Next and the browser
 * extension mounts on its Options page; like the extension, this host routes
 * through the URL fragment and sends `/api` to the live site, since there is
 * no server behind the app's own origin (`tauri://localhost`). Tools that run
 * in the page (timer, flow, editor) work offline; anything that reads from
 * the server needs the network, and signing in happens on the live site.
 *
 * Normal offline use of local files and cloud files already cached on device
 * comes from the live site's service worker and webmanifest when the remote
 * hosts (debate-ai.com / d.ebate.app) load successfully. This bundled host
 * has no service worker of its own; public `/api` GETs still use IndexedDB
 * stale-while-revalidate via `api-response-cache.ts`.
 */

// First, so `/api` is repointed before any module the app imports (the auth
// client among them) can hold on to the unwrapped `fetch`.
import { SITE } from "./api-proxy"

import React from "react"
import ReactDOM from "react-dom/client"
import { DebateApp, applyStoredAppearance, configureHost } from "@debate-ai/webview"

type Invoke = (cmd: string, args?: Record<string, unknown>) => Promise<unknown>
const invoke = (window as unknown as { __TAURI__?: { core?: { invoke?: Invoke } } }).__TAURI__?.core?.invoke

/** Opens a page of the live site in the system browser. */
function openInBrowser(url: string): void {
  if (invoke) void invoke("plugin:opener|open_url", { url })
  else window.open(url, "_blank", "noopener")
}

/** Inline, since the compiled stylesheet only has the classes the app uses. */
const SETTINGS_LINK_STYLE: React.CSSProperties = {
  position: "fixed",
  right: 12,
  bottom: 12,
  zIndex: 50,
  padding: "6px 12px",
  borderRadius: 999,
  border: "1px solid var(--border)",
  background: "var(--background)",
  color: "var(--foreground)",
  font: "500 12px/1.2 system-ui, sans-serif",
  textDecoration: "none",
  opacity: 0.85,
}

configureHost({
  // No server behind this origin to frame, no network for Google's One Tap
  // script, and no service worker at the root of a bundled page.
  framing: false,
  oneTap: false,
  serviceWorker: false,
  // Sign-in is the site's native OAuth handoff (docs/OAUTH.md), which lands
  // the window on the live site; switch the source back from settings.
  signIn: () => window.location.assign(`${SITE}/login`),
  openOnSite: (path) => openInBrowser(`${SITE}${path}`),
})

applyStoredAppearance()
if (!window.location.hash) window.history.replaceState(null, "", "#/videos")

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <DebateApp />
    {/* Wrapper settings: pick debate-ai.com or the beta once the network is back. */}
    <a
      href="../settings.html"
      style={SETTINGS_LINK_STYLE}
      title="Choose where the app loads from: debate-ai.com or the beta"
    >
      Settings
    </a>
  </React.StrictMode>,
)
