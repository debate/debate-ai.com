/**
 * @fileoverview User Settings panel — TODO.md idea #17 ("User Settings —
 * account-linked debate preferences"), first slice, plus follow-up (2)
 * (the `colorTheme`/`themeMode` fields, added to this form's own UI here —
 * previously only synced silently through the dock's separate theme
 * picker). Lets a user view and change the `debateStyle`/`fontSize`
 * preferences already read throughout the flow editor (`DebateRoundPanel`,
 * `SpeechHeaderBar`, `CreateRoundDialog`) but never exposed by any settings
 * UI before this — the dock's gear-icon "Settings" menu only ever linked to
 * Features/Tools/Theme/Account, not app preferences.
 *
 * A change always applies immediately to the local `settings` singleton
 * (`applyUserSettingsToLocalStore`) and, for the theme fields, the same
 * `localStorage`/cookie/DOM-class/`next-themes` writes
 * `ThemeDropdown.tsx`'s `useThemeState` performs — so this panel behaves
 * exactly like today's editor/dock for a signed-out user. When signed in,
 * it additionally loads the account's saved values on mount
 * (`loadAccountPreferences`, via `/api/settings`) and syncs a save to the
 * account (`saveAccountPreferences`) so the same preferences follow the user to
 * another device — a failed account sync is reported, kept and sent again,
 * and never blocks the local apply.
 *
 * Also live-updates across browser tabs: a `storage`-event listener (see
 * `flow/live-update.ts#isUserSettingsPanelLiveUpdateStorageEvent`) refreshes
 * `fontFamily` unconditionally (it applies instantly everywhere, like a
 * derived-view field) and each `form` field individually — but only when
 * that field still matches what was last loaded/saved here, so an
 * in-progress, not-yet-saved edit on any field is never overwritten by
 * another tab's change.
 *
 * @module panels/UserSettingsPanel
 */

"use client"

import { useEffect, useRef, useState } from "react"
import { useTheme } from "next-themes"
import { Badge } from "../ui/primitives/badge"
import { Button } from "../ui/primitives/button"
import { Label } from "../ui/primitives/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../ui/primitives/select"
import { saveUserSettings, type FullUserSettingsPayload } from "../round/user-settings-client"
import { isPreferenceSaveRetried, loadAccountPreferences, saveAccountPreferences } from "../state/accountPreferences"
import { isUserSettingsPanelLiveUpdateStorageEvent } from "../flow/live-update"
import {
  applyUserSettingsToLocalStore,
  DEBATE_STYLE_OPTIONS,
  DEFAULT_USER_SETTINGS,
  FONT_SIZE_OPTIONS,
  readLocalUserSettings,
  refreshLocalUserSettingsFromStorage,
} from "../state/userSettings"
import {
  DEFAULT_THEME_SETTINGS,
  isValidColorTheme,
  isValidThemeMode,
  THEME_MODES,
  THEME_NAMES,
  type ThemeMode,
} from "../state/themeSettings"
import {
  CUSTOM_THEMES_STORAGE_KEY,
  applyCustomThemeVars,
  clearCustomThemeVars,
  getCustomTheme,
  isCustomColorThemeId,
  readCustomThemes,
  resolveThemeMode,
  upgradeCustomThemesForSync,
  type CustomTheme,
} from "../state/customThemes"
import { chooseAccountColorTheme, markColorThemeOnAccount } from "../state/accountColorTheme"
import {
  DEFAULT_FLOW_AUTO_SAVE_MODE,
  isFlowAutoSaveMode,
  readFlowAutoSaveMode,
  setFlowAutoSaveMode,
} from "../state/flowAutoSaveSettings"
import {
  DEFAULT_FONT_FAMILY,
  FONT_OPTIONS,
  isValidFontFamily,
  readLocalFontFamily,
  setLocalFontFamily,
} from "../state/fontSettings"

// `favoriteTools` is starred from the app's `/tools` page; `wordLimitPresets`
// has its own `WordLimitPresetsPanel` UI; `outlineFilterPresets` is managed
// from the Outline tool's own "Filter presets" row; `newsRead`/`newsLiked`
// are synced automatically by `NewsStreamPanel`'s `syncRemote` adapter;
// `myTeamProfile` is managed from the Create Round dialog's own "My Team"
// config panel (`dialogs/CreateRoundDialog/TeamSection.tsx`) — not
// user-editable form fields, all excluded from this form the same way.
type FormState = Omit<
  FullUserSettingsPayload,
  | "favoriteTools"
  | "wordLimitPresets"
  | "outlineFilterPresets"
  | "newsRead"
  | "newsLiked"
  | "myTeamProfile"
  | "flowAutoSave"
>

type SaveStatus =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "saved-local"; message: string }
  | { kind: "saved-account"; message: string }
  | { kind: "error"; message: string }


/** Swaps the `theme-*` class on `<html>` to `colorTheme`, leaving `localStorage`/the cookie untouched — the piece of `applyThemeLocally` that a cross-tab refresh (whose write already landed in `localStorage`/the cookie, a store shared across tabs) still needs to redo, since each tab has its own in-memory `document`. */
function applyColorThemeClass(colorTheme: string) {
  if (typeof document === "undefined") return
  const root = document.documentElement
  const toRemove: string[] = []
  root.classList.forEach((className) => {
    if (className.startsWith("theme-")) toRemove.push(className)
  })
  for (const className of toRemove) root.classList.remove(className)
  clearCustomThemeVars(root)
  root.classList.add(`theme-${colorTheme}`)
  if (isCustomColorThemeId(colorTheme)) {
    const custom = getCustomTheme(colorTheme)
    if (custom) applyCustomThemeVars(custom, resolveThemeMode(root), root)
  }
}

/** Applies a resolved colorTheme/themeMode to localStorage/cookie/DOM class, mirroring `ThemeDropdown.tsx`'s `applyColorTheme`/`handleThemeChange` so this panel's Save button and the dock's picker never disagree about how a theme choice is persisted locally. */
function applyThemeLocally(colorTheme: string, themeMode: ThemeMode, setTheme: (mode: string) => void) {
  if (typeof document === "undefined") return
  applyColorThemeClass(colorTheme)
  localStorage.setItem("color-theme", colorTheme)
  document.cookie = `color-theme=${colorTheme}; path=/; max-age=31536000`
  setTheme(themeMode)
}

/** Why a save didn't reach the account, and that it will be sent again when it will be. */
function saveErrorMessage(error: unknown, fallback: string): string {
  const reason = error instanceof Error && error.message ? error.message : fallback
  return isPreferenceSaveRetried(error) ? `${reason} Your choice is kept in this browser and will be sent again.` : reason
}

function isSelectableColorTheme(value: string): boolean {
  return isValidColorTheme(value) || (isCustomColorThemeId(value) && getCustomTheme(value) !== null)
}

function formatThemeName(name: string, customs: CustomTheme[] = readCustomThemes()) {
  const custom = customs.find((entry) => entry.id === name)
  if (custom) return custom.name
  return name
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ")
}

/** Save-gated and immediate-apply rows this panel can show. */
export type UserSettingsField =
  | "debateStyle"
  | "fontSize"
  | "fontFamily"
  | "flowAutoSave"
  | "colorTheme"
  | "themeMode"

const ALL_USER_SETTINGS_FIELDS: readonly UserSettingsField[] = [
  "debateStyle",
  "fontSize",
  "fontFamily",
  "flowAutoSave",
  "colorTheme",
  "themeMode",
]

/** Fields that go through the Save button (not apply-on-change). */
const SAVE_GATED_FIELDS: readonly UserSettingsField[] = [
  "debateStyle",
  "fontSize",
  "colorTheme",
  "themeMode",
]

/**
 * Renders the User Settings panel: a `debateStyle`/`fontSize`/`colorTheme`/
 * `themeMode` form that applies locally on save and, when signed in, syncs
 * to the account via `/api/settings`.
 *
 * Reads local/remote state on mount only (client-side), so it renders a
 * loading state during SSR/hydration rather than throwing.
 *
 * `embedded` drops the panel's own "Settings" heading and centered page
 * padding, for a host that already frames it — `/settings`' Preferences tab.
 *
 * `fields` limits which rows render. Settings → Debate Account mounts only
 * `debateStyle`; Settings → Interfaces mounts the rest. Save/Reset only touch
 * the visible save-gated fields so a split mount cannot overwrite the other
 * tab's unsaved edits.
 */
export function UserSettingsPanel({
  embedded = false,
  fields = ALL_USER_SETTINGS_FIELDS,
}: {
  embedded?: boolean
  fields?: readonly UserSettingsField[]
} = {}) {
  const show = (field: UserSettingsField) => fields.includes(field)
  const saveGatedVisible = SAVE_GATED_FIELDS.filter((field) => show(field))
  const { setTheme, theme, resolvedTheme } = useTheme()
  const [form, setForm] = useState<FormState | null>(null)
  const [remoteAvailable, setRemoteAvailable] = useState(false)
  const [loading, setLoading] = useState(true)
  const [status, setStatus] = useState<SaveStatus>({ kind: "idle" })
  // Applies as soon as it's picked rather than waiting on the Save button below, so
  // it lives outside `form`; when signed in it is pushed to the account on change
  // (see handleFontFamilyChange).
  const [fontFamily, setFontFamily] = useState(DEFAULT_FONT_FAMILY)
  const [customThemes, setCustomThemes] = useState<CustomTheme[]>([])
  // The last values `form` was loaded/saved from — i.e. what's actually
  // persisted right now, as far as this tab knows. The cross-tab
  // `storage`-event handler below only refreshes a field whose current
  // `form` value still matches its `baselineRef` entry (meaning the user
  // hasn't started editing it since); a field that differs is an
  // in-progress edit and is left alone.
  const baselineRef = useRef<FormState | null>(null)
  // The account's custom theme while its colours haven't reached this device:
  // Save must not replace it with the theme shown meanwhile.
  const waitingForThemeRef = useRef<string | null>(null)

  useEffect(() => {
    setFontFamily(readLocalFontFamily())
    // Picking a colour theme resets the font to "Theme Default" from outside
    // this panel; keep the select in step with it.
    const syncFont = () => setFontFamily(readLocalFontFamily())
    window.addEventListener("client-config-changed", syncFont)
    return () => window.removeEventListener("client-config-changed", syncFont)
  }, [])

  // Lists a theme created in a theme menu, or arriving from the account, without a reload.
  useEffect(() => {
    const syncCustomThemes = () => setCustomThemes(readCustomThemes())
    const handleStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === CUSTOM_THEMES_STORAGE_KEY) syncCustomThemes()
    }
    syncCustomThemes()
    window.addEventListener("custom-themes-changed", syncCustomThemes)
    window.addEventListener("storage", handleStorage)
    return () => {
      window.removeEventListener("custom-themes-changed", syncCustomThemes)
      window.removeEventListener("storage", handleStorage)
    }
  }, [])

  const handleFontFamilyChange = (value: string) => {
    setFontFamily(value)
    setLocalFontFamily(value)
    saveAccountPreferences({ fontFamily: value }).catch((err) =>
      setStatus({ kind: "error", message: saveErrorMessage(err, "Failed to save font to your account.") }),
    )
  }

  useEffect(() => {
    let cancelled = false

    // Before `color-theme` is read: it may rename the selected custom theme.
    upgradeCustomThemesForSync()
    const localColorTheme = localStorage.getItem("color-theme")
    const localThemeMode = resolvedTheme || theme
    const initialForm: FormState = {
      ...readLocalUserSettings(),
      colorTheme: localColorTheme && isSelectableColorTheme(localColorTheme) ? localColorTheme : DEFAULT_THEME_SETTINGS.colorTheme,
      themeMode: localThemeMode && isValidThemeMode(localThemeMode) ? localThemeMode : DEFAULT_THEME_SETTINGS.themeMode,
    }
    setForm(initialForm)
    baselineRef.current = initialForm

    loadAccountPreferences()
      .then((remote) => {
        if (cancelled) return
        if (remote) {
          setRemoteAvailable(true)
          const { debateStyle, fontSize, colorTheme, themeMode } = remote
          // Read again: a theme may have been picked in a menu while this loaded.
          const storedColorTheme = localStorage.getItem("color-theme")
          const shownColorTheme =
            storedColorTheme && isSelectableColorTheme(storedColorTheme) ? storedColorTheme : initialForm.colorTheme
          const choice = chooseAccountColorTheme(colorTheme, shownColorTheme)
          const resolvedColorTheme = choice.colorTheme ?? shownColorTheme
          waitingForThemeRef.current = choice.waitingFor
          if (choice.colorTheme) markColorThemeOnAccount(choice.colorTheme)
          const remoteForm: FormState = { debateStyle, fontSize, colorTheme: resolvedColorTheme, themeMode }
          setForm(remoteForm)
          baselineRef.current = remoteForm
          applyUserSettingsToLocalStore(remote)
          applyThemeLocally(resolvedColorTheme, themeMode, setTheme)
          // Adopt the account's auto-save mode; with none chosen yet, seed it from
          // this device's choice so other devices pick it up.
          // Same for the font: the account's choice wins; with none saved yet, seed it
          // from this device's so other devices pick it up.
          if (isValidFontFamily(remote.fontFamily)) {
            setFontFamily(remote.fontFamily)
            setLocalFontFamily(remote.fontFamily)
          } else if (readLocalFontFamily() !== DEFAULT_FONT_FAMILY) {
            void saveAccountPreferences({ fontFamily: readLocalFontFamily() }).catch(() => {})
          }
          if (isFlowAutoSaveMode(remote.flowAutoSave)) {
            setFlowAutoSaveMode(remote.flowAutoSave)
          } else if (readFlowAutoSaveMode() !== DEFAULT_FLOW_AUTO_SAVE_MODE) {
            void saveUserSettings({ flowAutoSave: readFlowAutoSaveMode() }).catch(() => {})
          }
        }
      })
      .catch(() => {
        // Signed in but the load failed (network/server error) — keep the
        // local values already set above rather than blocking the form.
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once on mount, same as before this slice; theme/resolvedTheme are only read for their initial value.
  }, [])

  /**
   * Live-updates this form across browser tabs — e.g. another tab's own
   * `UserSettingsPanel` Save, or `ThemeDropdown.tsx`'s dock picker
   * changing `color-theme`/`theme` — but only fields that still match
   * `baselineRef` (untouched since they were last loaded/saved here), so an
   * in-progress, not-yet-saved edit is never overwritten. `fontFamily` is
   * refreshed unconditionally since it isn't a Save-gated draft; it always
   * applies immediately, so there's nothing to protect. A `colorTheme`
   * refresh also reapplies the `theme-*` class, since that's per-tab DOM
   * state that a `storage` event alone doesn't update — `themeMode`'s
   * equivalent DOM effect is already handled by next-themes' own storage
   * listener.
   */
  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (!isUserSettingsPanelLiveUpdateStorageEvent(event)) return
      setFontFamily(readLocalFontFamily())

      const baseline = baselineRef.current
      if (!baseline) return

      const localColorTheme = localStorage.getItem("color-theme")
      const localThemeMode = resolvedTheme || theme
      const next: FormState = {
        ...refreshLocalUserSettingsFromStorage(),
        colorTheme:
          localColorTheme && isSelectableColorTheme(localColorTheme)
            ? localColorTheme
            : DEFAULT_THEME_SETTINGS.colorTheme,
        themeMode:
          localThemeMode && isValidThemeMode(localThemeMode) ? localThemeMode : DEFAULT_THEME_SETTINGS.themeMode,
      }

      setForm((prev) => {
        if (!prev) return prev
        const updated: FormState = {
          debateStyle: prev.debateStyle === baseline.debateStyle ? next.debateStyle : prev.debateStyle,
          fontSize: prev.fontSize === baseline.fontSize ? next.fontSize : prev.fontSize,
          colorTheme: prev.colorTheme === baseline.colorTheme ? next.colorTheme : prev.colorTheme,
          themeMode: prev.themeMode === baseline.themeMode ? next.themeMode : prev.themeMode,
        }
        if (
          updated.debateStyle === prev.debateStyle &&
          updated.fontSize === prev.fontSize &&
          updated.colorTheme === prev.colorTheme &&
          updated.themeMode === prev.themeMode
        ) {
          return prev
        }

        baselineRef.current = {
          debateStyle: prev.debateStyle === baseline.debateStyle ? next.debateStyle : baseline.debateStyle,
          fontSize: prev.fontSize === baseline.fontSize ? next.fontSize : baseline.fontSize,
          colorTheme: prev.colorTheme === baseline.colorTheme ? next.colorTheme : baseline.colorTheme,
          themeMode: prev.themeMode === baseline.themeMode ? next.themeMode : baseline.themeMode,
        }
        if (updated.colorTheme !== prev.colorTheme) applyColorThemeClass(updated.colorTheme)
        return updated
      })
    }

    window.addEventListener("storage", handleStorage)
    return () => window.removeEventListener("storage", handleStorage)
  }, [theme, resolvedTheme])

  if (!form) {
    return (
      <div className={embedded ? "max-w-lg" : "max-w-lg mx-auto p-4 sm:p-6"}>
        {!embedded && <h1 className="text-xl font-semibold mb-4">Settings</h1>}
        <p className="text-sm text-muted-foreground">Loading…</p>
      </div>
    )
  }

  const handleSave = async () => {
    setStatus({ kind: "saving" })
    const localPatch: Partial<FormState> = {}
    if (show("debateStyle")) localPatch.debateStyle = form.debateStyle
    if (show("fontSize")) localPatch.fontSize = form.fontSize
    if (show("colorTheme")) localPatch.colorTheme = form.colorTheme
    if (show("themeMode")) localPatch.themeMode = form.themeMode
    applyUserSettingsToLocalStore({
      ...(localPatch.debateStyle !== undefined ? { debateStyle: localPatch.debateStyle } : {}),
      ...(localPatch.fontSize !== undefined ? { fontSize: localPatch.fontSize } : {}),
    })
    if (show("colorTheme") || show("themeMode")) {
      applyThemeLocally(form.colorTheme, form.themeMode, setTheme)
    }
    const loaded = baselineRef.current
    const loadedColorTheme = loaded?.colorTheme
    // These values are now what's actually persisted locally, so a later
    // cross-tab refresh should treat them as the new baseline rather than
    // as an unsaved edit relative to whatever was loaded before this Save.
    baselineRef.current = form

    const accountPatch: Partial<FormState> = { ...localPatch }
    // The account hasn't loaded, so the rows left alone hold this browser's
    // values, not the account's: send only what was changed here.
    if (!remoteAvailable) {
      for (const key of Object.keys(accountPatch) as (keyof FormState)[]) {
        if (form[key] === loaded?.[key]) delete accountPatch[key]
      }
    }
    // The account's theme can't be shown here yet and the user didn't pick another: leave it.
    const waitingFor = waitingForThemeRef.current
    if (waitingFor && !getCustomTheme(waitingFor) && form.colorTheme === loadedColorTheme) {
      delete accountPatch.colorTheme
    } else if (accountPatch.colorTheme) {
      waitingForThemeRef.current = null
    }
    if (Object.keys(accountPatch).length === 0) {
      setStatus({
        kind: "saved-local",
        message: remoteAvailable
          ? "Nothing to save. Your account's theme is still loading here."
          : "Saved on this device. Sign in to sync your settings across devices.",
      })
      return
    }

    try {
      const saved = await saveAccountPreferences(accountPatch)
      if (!saved) {
        setStatus({
          kind: "saved-local",
          message: "Saved on this device. Sign in to sync your settings across devices.",
        })
        return
      }
      setRemoteAvailable(true)
      const { debateStyle, fontSize, colorTheme, themeMode } = saved
      const savedForm: FormState = {
        debateStyle,
        fontSize,
        // The account's answer may name a theme this patch left alone.
        colorTheme: accountPatch.colorTheme ? colorTheme : form.colorTheme,
        themeMode,
      }
      if (accountPatch.colorTheme) markColorThemeOnAccount(colorTheme)
      setForm(savedForm)
      baselineRef.current = savedForm
      setStatus({ kind: "saved-account", message: "Saved to your account." })
    } catch (err) {
      setStatus({ kind: "error", message: saveErrorMessage(err, "Failed to save to your account.") })
    }
  }

  const handleResetToDefaults = () => {
    // An explicit choice of the default theme, even if it is the one showing.
    if (show("colorTheme")) waitingForThemeRef.current = null
    setForm((prev) => {
      if (!prev) return prev
      return {
        debateStyle: show("debateStyle") ? DEFAULT_USER_SETTINGS.debateStyle : prev.debateStyle,
        fontSize: show("fontSize") ? DEFAULT_USER_SETTINGS.fontSize : prev.fontSize,
        colorTheme: show("colorTheme") ? DEFAULT_THEME_SETTINGS.colorTheme : prev.colorTheme,
        themeMode: show("themeMode") ? DEFAULT_THEME_SETTINGS.themeMode : prev.themeMode,
      }
    })
    if (show("fontFamily")) handleFontFamilyChange(DEFAULT_FONT_FAMILY)
    setStatus({ kind: "idle" })
  }

  return (
    <div className={embedded ? "max-w-lg" : "max-w-lg mx-auto p-4 sm:p-6"}>
      {!embedded && <h1 className="text-xl font-semibold mb-1">Settings</h1>}
      <p className="text-sm text-muted-foreground mb-6">
        {loading
          ? "Loading your saved settings…"
          : remoteAvailable
            ? "Signed in — changes sync to your account."
            : "Signed out — changes apply to this browser only."}
      </p>

      <div className="space-y-5">
        {show("debateStyle") ? (
          <div className="space-y-1.5">
            <Label htmlFor="settings-debate-style">Debate style</Label>
            <Select
              value={String(form.debateStyle)}
              onValueChange={(value) => setForm({ ...form, debateStyle: Number(value) })}
            >
              <SelectTrigger id="settings-debate-style">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DEBATE_STYLE_OPTIONS.map((label, index) => (
                  <SelectItem key={label} value={String(index)}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Already-created flows won't be affected by this setting.
            </p>
          </div>
        ) : null}

        {show("fontSize") ? (
          <div className="space-y-1.5">
            <Label htmlFor="settings-font-size">Font size</Label>
            <Select
              value={String(form.fontSize)}
              onValueChange={(value) => setForm({ ...form, fontSize: Number(value) })}
            >
              <SelectTrigger id="settings-font-size">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {FONT_SIZE_OPTIONS.map((px) => (
                  <SelectItem key={px} value={String(px)}>
                    {px}px
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}

        {show("fontFamily") ? (
          <div className="space-y-1.5">
            <Label htmlFor="settings-font-family">Font family</Label>
            <Select value={fontFamily} onValueChange={handleFontFamilyChange}>
              <SelectTrigger id="settings-font-family">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="max-h-[min(360px,60vh)]">
                {FONT_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Applies immediately in this browser — unlike the settings above, this one isn't saved to your account.
            </p>
          </div>
        ) : null}

        {show("colorTheme") ? (
          <div className="space-y-1.5">
            <Label htmlFor="settings-color-theme">Color theme</Label>
            <Select
              value={form.colorTheme}
              onValueChange={(value) => setForm({ ...form, colorTheme: value })}
            >
              <SelectTrigger id="settings-color-theme">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="max-h-[min(360px,60vh)]">
                {THEME_NAMES.map((name) => (
                  <SelectItem key={name} value={name}>
                    {formatThemeName(name)}
                  </SelectItem>
                ))}
                {customThemes.map((custom) => (
                  <SelectItem key={custom.id} value={custom.id}>
                    {custom.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              The same picker as the dock&apos;s palette icon — create or edit a custom theme from
              Appearance / Themes. Signed in, your custom themes and the one you pick follow your account.
            </p>
          </div>
        ) : null}

        {show("themeMode") ? (
          <div className="space-y-1.5">
            <Label htmlFor="settings-theme-mode">Light / dark mode</Label>
            <Select
              value={form.themeMode}
              onValueChange={(value) => setForm({ ...form, themeMode: value as ThemeMode })}
            >
              <SelectTrigger id="settings-theme-mode">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {THEME_MODES.map((mode) => (
                  <SelectItem key={mode} value={mode}>
                    {formatThemeName(mode)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}

        {saveGatedVisible.length > 0 || show("fontFamily") ? (
          <div className="flex items-center gap-2">
            {saveGatedVisible.length > 0 ? (
              <Button onClick={handleSave} disabled={status.kind === "saving"}>
                {status.kind === "saving" ? "Saving…" : "Save"}
              </Button>
            ) : null}
            <Button type="button" variant="outline" onClick={handleResetToDefaults} disabled={status.kind === "saving"}>
              Reset to defaults
            </Button>
          </div>
        ) : null}

        {status.kind === "saved-local" && (
          <Badge variant="secondary" className="block w-fit">
            {status.message}
          </Badge>
        )}
        {status.kind === "saved-account" && (
          <Badge variant="secondary" className="block w-fit">
            {status.message}
          </Badge>
        )}
        {status.kind === "error" && (
          <Badge variant="destructive" className="block w-fit">
            {status.message}
          </Badge>
        )}
      </div>
    </div>
  )
}
