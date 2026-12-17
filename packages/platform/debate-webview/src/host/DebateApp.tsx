"use client"

/**
 * @fileoverview The whole debate-ai.com app, for a host that isn't Next.
 *
 * This is the web app's root layout (`apps/debate-ai.com/app/layout.tsx`)
 * minus the parts only a document served by Next can have — `<html>`,
 * metadata, and the head scripts — with {@link AppRouter} in place of Next's
 * router. Everything between those two is the same component tree the site
 * renders: the theme provider, the loading overlay, and the `AppShell` with
 * its dock, sidebar, command palette, player and toasts.
 *
 * Hosts import the compiled stylesheet (`@debate-ai/webview/dist/app.css`, from
 * `bun run build:css`), alias `next/link`, `next/navigation` and `next/image`
 * to `@debate-ai/webview/next/*`, and call `configureHost` before rendering.
 */

import { useMemo } from "react"

import {
  applyCustomThemeVars,
  canonicalizeColorTheme,
  clearCustomThemeVars,
  DEFAULT_THEME_SETTINGS,
  getCustomTheme,
  isCustomColorThemeId,
  resolveThemeMode,
} from "@debate-ai/round"
import { ThemeProvider } from "../components/theme/ThemeProvider"
import { AppShell } from "../components/layout/AppShell"
import { FontProvider } from "../components/layout/providers/FontProvider"
import { APP_ROUTES, type AppRoute } from "../routes"
import { AppRouter } from "./AppRouter"
import { loadWebFonts } from "../styles/web-fonts"

/** Guest fallback when localStorage has no valid `color-theme`. */
const DEFAULT_COLOR_THEME = DEFAULT_THEME_SETTINGS.colorTheme

/**
 * What the root layout's pre-paint scripts do on the web: the stored colour
 * theme's `theme-<name>` class and the stored font on `<html>`, plus the
 * webfont stylesheets.
 */
export function applyStoredAppearance(root: HTMLElement = document.documentElement): void {
  let theme = DEFAULT_COLOR_THEME
  let font = ""
  try {
    const stored = localStorage.getItem("color-theme")
    const canonical = canonicalizeColorTheme(stored)
    if (canonical) theme = canonical
    else if (stored && isCustomColorThemeId(stored) && getCustomTheme(stored)) theme = stored
    else if (stored && /^[a-z0-9-]+$/.test(stored)) theme = stored
    const storedFont = localStorage.getItem("fontFamily")
    if (storedFont && storedFont !== "system-default") font = storedFont
  } catch {
    // Storage blocked: the defaults above.
  }
  clearCustomThemeVars(root)
  root.classList.add(`theme-${theme}`)
  if (isCustomColorThemeId(theme)) {
    const custom = getCustomTheme(theme)
    if (custom) applyCustomThemeVars(custom, resolveThemeMode(root), root)
  }
  if (font) root.style.setProperty("--app-font", font)
  else root.style.removeProperty("--app-font")
  document.body?.classList.add("theme-root")
  loadWebFonts(document)
}

export interface DebateAppProps {
  /**
   * Pages of the host's own, matched before the app's — the extension adds
   * its settings this way.
   */
  extraRoutes?: AppRoute[]
}

export function DebateApp({ extraRoutes = [] }: DebateAppProps) {
  const routes = useMemo(() => [...extraRoutes, ...APP_ROUTES], [extraRoutes])
  return (
    <ThemeProvider attribute="class" defaultTheme="light" enableSystem disableTransitionOnChange>
      <FontProvider>
        <AppShell>
          <AppRouter routes={routes} />
        </AppShell>
      </FontProvider>
    </ThemeProvider>
  )
}
