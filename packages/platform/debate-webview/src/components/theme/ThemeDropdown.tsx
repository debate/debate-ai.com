/**
 * @fileoverview Theme registry (names, preview colours, display formatting) and
 * the `useThemeState` hook for selecting colour themes and toggling light/dark
 * mode. Persists selections to localStorage and a cookie, and applies theme CSS
 * classes to the document root. When signed in, also syncs the selection to the
 * account via `/api/settings` (TODO.md idea #17, follow-up (2)) so it follows
 * the user to another device, falling back to the local-only behavior below
 * when signed out. Custom themes (`custom-*`) are stored beside the presets in
 * localStorage and applied as inline CSS variables. Their palettes reach the
 * account through the tool-record sync (`customThemes`), apart from which one is
 * selected, so a selection can arrive first: it is applied once its palette does.
 * A custom theme deleted on another device stops being the selected one here
 * (`handleCustomThemesChanged`). `CategoryDock`
 * is the only consumer of this hook's state — it renders its own theme-picker
 * UI on top of it.
 */

"use client"

import { useState, useEffect, useRef, useCallback } from "react"
import { useTheme } from "next-themes"
import {
  THEME_NAMES,
  DEFAULT_THEME_SETTINGS,
  isValidThemeMode,
  fetchUserSettings,
  saveUserSettings,
  resetFontFamilyToTheme,
  isCustomColorThemeId,
  readCustomThemes,
  getCustomTheme,
  applyCustomThemeVars,
  clearCustomThemeVars,
  resolveThemeMode,
  deleteCustomTheme,
  upgradeCustomThemesForSync,
  usableColorTheme,
  chooseAccountColorTheme,
  markColorThemeOnAccount,
  type ThemeMode,
  type CustomTheme,
} from "@debate-ai/round"

/** Guest / unsigned fallback when nothing is stored locally or on the account. */
const DEFAULT_COLOR_THEME = DEFAULT_THEME_SETTINGS.colorTheme

/** Registry of all available colour theme names — re-exported from `debate-round`'s `THEME_NAMES`, the same list `/api/settings` validates against. */
export const themeNames: readonly string[] = THEME_NAMES

/**
 * Map of theme names to their representative primary and secondary colour swatches
 * used in the dropdown preview dots.
 */
export const themeColors: Record<string, { primary: string; secondary: string }> = {
  "new-york": { primary: "#0e7490", secondary: "#f3e6d0" },
  "modern-minimal": { primary: "#3b82f6", secondary: "#f3f4f6" },
  "elegant-luxury": { primary: "#9b2c2c", secondary: "#fdf2d6" },
  cyberpunk: { primary: "#ff00c8", secondary: "#f0f0ff" },
  twitter: { primary: "#1e9df1", secondary: "#0f1419" },
  "mocha-mousse": { primary: "#A37764", secondary: "#BAAB92" },
  bubblegum: { primary: "#d04f99", secondary: "#8acfd1" },
  "amethyst-haze": { primary: "#8a79ab", secondary: "#dfd9ec" },
  "pink-lemonade": { primary: "#a84370", secondary: "#f1c4e6" },
  notebook: { primary: "#606060", secondary: "#dedede" },
  "doom-64": { primary: "#b71c1c", secondary: "#556b2f" },
  catppuccin: { primary: "#8839ef", secondary: "#ccd0da" },
  graphite: { primary: "#606060", secondary: "#e0e0e0" },
  perpetuity: { primary: "#06858e", secondary: "#d9eaea" },
  "kodama-grove": { primary: "#8d9d4f", secondary: "#decea0" },
  "cosmic-night": { primary: "#6e56cf", secondary: "#e4dfff" },
  tangerine: { primary: "#e05d38", secondary: "#f3f4f6" },
  "quantum-rose": { primary: "#e6067a", secondary: "#ffd6ff" },
  nature: { primary: "#2e7d32", secondary: "#e8f5e9" },
  "bold-tech": { primary: "#8b5cf6", secondary: "#f3f0ff" },
  "amber-minimal": { primary: "#f59e0b", secondary: "#f3f4f6" },
  supabase: { primary: "#72e3ad", secondary: "#fdfdfd" },
  "neo-brutalism": { primary: "#ff3333", secondary: "#ffff00" },
  "solar-dusk": { primary: "#B45309", secondary: "#E4C090" },
  claymorphism: { primary: "#6366f1", secondary: "#d6d3d1" },
  "pastel-dreams": { primary: "#a78bfa", secondary: "#e9d8fd" },
}

export function formatThemeName(name: string) {
  if (isCustomColorThemeId(name)) {
    const custom = getCustomTheme(name)
    if (custom) return custom.name
  }
  return name
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ")
}

/** Swatch colours for a theme id — presets from {@link themeColors}, customs from their light palette. */
export function swatchesForTheme(name: string): { primary: string; secondary: string } | undefined {
  if (themeColors[name]) return themeColors[name]
  const custom = getCustomTheme(name)
  if (custom) return { primary: custom.light.primary, secondary: custom.light.accent }
  return undefined
}

function removeThemeClasses(root: HTMLElement) {
  const toRemove: string[] = []
  root.classList.forEach((className) => {
    if (className.startsWith("theme-")) toRemove.push(className)
  })
  for (const className of toRemove) root.classList.remove(className)
}

/**
 * Hook that provides theme state and handlers for use in custom UI.
 */
export function useThemeState() {
  const { theme, setTheme, resolvedTheme } = useTheme()
  const [colorTheme, setColorTheme] = useState(DEFAULT_COLOR_THEME)
  const [customThemes, setCustomThemes] = useState<CustomTheme[]>([])
  const [mounted, setMounted] = useState(false)
  const [previewTheme, setPreviewTheme] = useState<string | null>(null)
  // Mirrors of `previewTheme`/`colorTheme` for handlers that run from a stale
  // closure — e.g. a menu's close callback firing in the same event as a click
  // that has just committed a theme, which must not be reverted.
  const previewRef = useRef<string | null>(null)
  const colorThemeRef = useRef(DEFAULT_COLOR_THEME)
  // Whether `/api/settings` resolved (i.e. the user is signed in) rather than
  // 401ing, so change handlers below know whether a sync push is worth
  // attempting instead of firing a doomed request on every theme change.
  const remoteAvailable = useRef(false)
  // The account's theme, once known: what this device falls back to when its
  // selected custom theme is deleted on another one.
  const remoteThemeRef = useRef<string | null>(null)
  // The account's custom theme while its palette hasn't synced here yet, and
  // the theme showing meanwhile. A pick made since then cancels the wait.
  const waitingRef = useRef<{ id: string; showing: string } | null>(null)

  const refreshCustomThemes = useCallback(() => {
    setCustomThemes(readCustomThemes())
  }, [])

  const applyColorTheme = useCallback((newTheme: string) => {
    const root = document.documentElement
    removeThemeClasses(root)
    clearCustomThemeVars(root)
    root.classList.add(`theme-${newTheme}`)
    if (isCustomColorThemeId(newTheme)) {
      const custom = getCustomTheme(newTheme)
      if (custom) applyCustomThemeVars(custom, resolveThemeMode(root), root)
    }
  }, [])

  const reapplyActiveCustomVars = useCallback(() => {
    const active = colorThemeRef.current
    if (!isCustomColorThemeId(active)) return
    const custom = getCustomTheme(active)
    if (!custom) return
    applyCustomThemeVars(custom, resolveThemeMode(document.documentElement), document.documentElement)
  }, [])

  /** Switches this device to a theme the user didn't just pick here, so nothing is sent to the account. */
  const adoptColorTheme = useCallback((next: string) => {
    setColorTheme(next)
    colorThemeRef.current = next
    localStorage.setItem("color-theme", next)
    document.cookie = `color-theme=${next}; path=/; max-age=31536000`
    applyColorTheme(next)
  }, [applyColorTheme])

  /**
   * Follows a change to the saved custom themes made elsewhere on the page, in
   * another tab, or by the account sync. Adopts the account's custom theme when
   * this is its palette arriving. When the selected one is gone, adopts what
   * `color-theme` now names, else the account's theme, else the default,
   * without saving that to the account: the user didn't pick it.
   */
  const handleCustomThemesChanged = useCallback(() => {
    refreshCustomThemes()
    // Browsers fire `storage` only in other tabs; tell this page's settings form too.
    const announce = (next: string) =>
      window.dispatchEvent(new StorageEvent("storage", { key: "color-theme", newValue: next }))
    const waiting = waitingRef.current
    if (waiting) {
      // Another theme menu on the page, or another tab, may have picked or adopted one since.
      const stored = usableColorTheme(localStorage.getItem("color-theme")) ?? DEFAULT_COLOR_THEME
      if (stored !== waiting.showing && stored !== waiting.id) {
        waitingRef.current = null
      } else if (getCustomTheme(waiting.id)) {
        waitingRef.current = null
        markColorThemeOnAccount(waiting.id)
        adoptColorTheme(waiting.id)
        announce(waiting.id)
        return
      }
    }
    const active = colorThemeRef.current
    if (!isCustomColorThemeId(active) || getCustomTheme(active)) {
      reapplyActiveCustomVars()
      return
    }
    const next =
      usableColorTheme(localStorage.getItem("color-theme")) ??
      usableColorTheme(remoteThemeRef.current) ??
      DEFAULT_COLOR_THEME
    adoptColorTheme(next)
    announce(next)
  }, [adoptColorTheme, reapplyActiveCustomVars, refreshCustomThemes])

  useEffect(() => {
    setMounted(true)
    upgradeCustomThemesForSync()
    refreshCustomThemes()
    const savedRaw = localStorage.getItem("color-theme")
    const saved = usableColorTheme(savedRaw)
    if (saved) {
      setColorTheme(saved)
      colorThemeRef.current = saved
      // Rewrite a legacy alias (e.g. debate-ai → new-york) so later reads hit THEME_NAMES.
      if (savedRaw !== saved) {
        localStorage.setItem("color-theme", saved)
        document.cookie = `color-theme=${saved}; path=/; max-age=31536000`
      }
      applyColorTheme(saved)
    } else {
      document.documentElement.classList.add(`theme-${DEFAULT_COLOR_THEME}`)
    }

    let cancelled = false
    fetchUserSettings()
      .then((remote) => {
        if (cancelled || !remote) return
        remoteAvailable.current = true
        // Account theme wins when present; guests (401 → null) keep the local
        // / default above. Never overwrite a signed-in user's saved theme with
        // the guest default, nor a custom theme here the account was never
        // sent, but still adopt the account's light/dark mode.
        remoteThemeRef.current = remote.colorTheme
        // From storage, not this hook's state: another menu on the page may have
        // already switched to the account's theme.
        const showing = usableColorTheme(localStorage.getItem("color-theme")) ?? colorThemeRef.current
        const { colorTheme: next, waitingFor } = chooseAccountColorTheme(remote.colorTheme, showing)
        waitingRef.current = waitingFor ? { id: waitingFor, showing } : null
        if (next) {
          markColorThemeOnAccount(next)
          if (next !== colorThemeRef.current) adoptColorTheme(next)
        }
        if (isValidThemeMode(remote.themeMode)) {
          setTheme(remote.themeMode)
        }
      })
      .catch(() => {
        // Signed in but the load failed (network/server error) — keep the
        // local-only theme already applied above rather than blocking.
      })

    window.addEventListener("custom-themes-changed", handleCustomThemesChanged)
    window.addEventListener("storage", handleCustomThemesChanged)

    return () => {
      cancelled = true
      window.removeEventListener("custom-themes-changed", handleCustomThemesChanged)
      window.removeEventListener("storage", handleCustomThemesChanged)
    }
  }, [adoptColorTheme, applyColorTheme, refreshCustomThemes, handleCustomThemesChanged, setTheme])

  // When light/dark/system flips, refresh custom CSS vars for the new mode.
  useEffect(() => {
    if (!mounted) return
    reapplyActiveCustomVars()
  }, [mounted, resolvedTheme, theme, reapplyActiveCustomVars])

  /** Best-effort account sync — never blocks or surfaces an error to the caller, matching `UserSettingsPanel`'s local-first behavior. */
  const syncToAccount = (patch: { colorTheme?: string; themeMode?: ThemeMode; fontFamily?: string }) => {
    if (!remoteAvailable.current) return
    const picked = patch.colorTheme
    if (picked) remoteThemeRef.current = picked
    saveUserSettings(patch)
      .then(() => {
        if (picked && colorThemeRef.current === picked) markColorThemeOnAccount(picked)
      })
      .catch(() => {
        // Best-effort — the change already applied locally above.
      })
  }

  const handleThemeChange = (newTheme: string) => {
    setColorTheme(newTheme)
    colorThemeRef.current = newTheme
    previewRef.current = null
    waitingRef.current = null
    localStorage.setItem("color-theme", newTheme)
    document.cookie = `color-theme=${newTheme}; path=/; max-age=31536000`
    applyColorTheme(newTheme)
    setPreviewTheme(null)
    // A theme carries its own typeface (`--font-sans` in themes.css). Drop any
    // explicit font override so picking the theme also switches the font
    // across the whole shell (see FontProvider). Custom themes keep the
    // current font — they do not ship a `--font-sans` override.
    const fontReset = isCustomColorThemeId(newTheme) ? false : resetFontFamilyToTheme()
    syncToAccount(fontReset ? { colorTheme: newTheme, fontFamily: "system-default" } : { colorTheme: newTheme })
  }

  const handleThemePreview = (themeName: string) => {
    previewRef.current = themeName
    setPreviewTheme(themeName)
    applyColorTheme(themeName)
  }

  const handlePreviewEnd = () => {
    if (previewRef.current) {
      previewRef.current = null
      applyColorTheme(colorThemeRef.current)
      setPreviewTheme(null)
    }
  }

  const toggleLightDark = () => {
    const currentTheme = resolvedTheme || theme || "light"
    const newTheme = currentTheme === "dark" ? "light" : "dark"
    setTheme(newTheme)
    syncToAccount({ themeMode: newTheme })
  }

  /** Sets light/dark/system mode explicitly (vs. `toggleLightDark`'s light/dark flip) — mirrors the Appearance section pattern. */
  const setMode = (newMode: ThemeMode) => {
    setTheme(newMode)
    syncToAccount({ themeMode: newMode })
  }

  const removeCustomTheme = (id: string) => {
    // Before the delete, whose change event would already move off this theme.
    if (colorThemeRef.current === id) {
      handleThemeChange(DEFAULT_COLOR_THEME)
    }
    deleteCustomTheme(id)
    refreshCustomThemes()
  }

  const isDark = (resolvedTheme || theme) === "dark"

  return {
    colorTheme,
    customThemes,
    mounted,
    isDark,
    mode: theme,
    handleThemeChange,
    handleThemePreview,
    handlePreviewEnd,
    toggleLightDark,
    setMode,
    refreshCustomThemes,
    removeCustomTheme,
    previewTheme,
  }
}
