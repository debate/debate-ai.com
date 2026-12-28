/**
 * @fileoverview Create/edit dialog for a user-defined colour theme: a name
 * plus the semantic token colours presets use (background, primary, accent…).
 * Saves into `localStorage` via `@debate-ai/round`'s custom-theme helpers;
 * signed in, the tool-record sync (`customThemes`) carries it to the account.
 */

"use client"

import { useEffect, useMemo, useState } from "react"
import {
  CUSTOM_THEME_COLOR_KEYS,
  CUSTOM_THEME_COLOR_LABELS,
  createDefaultCustomTheme,
  upsertCustomTheme,
  type CustomTheme,
  type CustomThemeColorKey,
  type CustomThemePalette,
} from "@debate-ai/round"
import { Button } from "../../ui/primitives/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../ui/primitives/dialog"
import { Input } from "../../ui/primitives/input"
import { Label } from "../../ui/primitives/label"
import { cn } from "../../ui/lib/utils"
import { describeToolStorage } from "../../lib/tools/tool-storage"

/** The same "where it's saved" line the other synced settings print. */
const SYNC_NOTE = describeToolStorage({ kind: "synced", collections: ["customThemes"] })

type ModeTab = "light" | "dark"

export type CustomThemeEditorDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Existing theme to edit; omit/null to create a new one. */
  theme?: CustomTheme | null
  /** Called after a successful save with the persisted theme. */
  onSaved?: (theme: CustomTheme) => void
}

function ColorField({
  colorKey,
  value,
  onChange,
}: {
  colorKey: CustomThemeColorKey
  value: string
  onChange: (value: string) => void
}) {
  return (
    <div className="flex items-center gap-2">
      <input
        type="color"
        aria-label={CUSTOM_THEME_COLOR_LABELS[colorKey]}
        value={value.length === 7 ? value : "#000000"}
        onChange={(event) => onChange(event.target.value)}
        className="size-8 shrink-0 cursor-pointer rounded border border-border bg-transparent p-0"
      />
      <div className="min-w-0 flex-1 space-y-0.5">
        <Label htmlFor={`custom-theme-${colorKey}`} className="text-xs text-muted-foreground">
          {CUSTOM_THEME_COLOR_LABELS[colorKey]}
        </Label>
        <Input
          id={`custom-theme-${colorKey}`}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          spellCheck={false}
          className="h-8 font-mono text-xs"
        />
      </div>
    </div>
  )
}

export function CustomThemeEditorDialog({ open, onOpenChange, theme, onSaved }: CustomThemeEditorDialogProps) {
  const creating = !theme
  const [name, setName] = useState("My theme")
  const [modeTab, setModeTab] = useState<ModeTab>("light")
  const [light, setLight] = useState<CustomThemePalette>(() => createDefaultCustomTheme().light)
  const [dark, setDark] = useState<CustomThemePalette>(() => createDefaultCustomTheme().dark)
  const [themeId, setThemeId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setError(null)
    setModeTab("light")
    if (theme) {
      setName(theme.name)
      setLight({ ...theme.light })
      setDark({ ...theme.dark })
      setThemeId(theme.id)
    } else {
      const draft = createDefaultCustomTheme()
      setName(draft.name)
      setLight(draft.light)
      setDark(draft.dark)
      setThemeId(draft.id)
    }
  }, [open, theme])

  const palette = modeTab === "light" ? light : dark
  const setPalette = modeTab === "light" ? setLight : setDark

  const previewSwatches = useMemo(
    () => [
      { label: "Primary", color: palette.primary },
      { label: "Accent", color: palette.accent },
      { label: "Background", color: palette.background },
    ],
    [palette],
  )

  const handleSave = () => {
    const trimmed = name.trim()
    if (!trimmed) {
      setError("Give your theme a name.")
      return
    }
    if (!themeId) {
      setError("Missing theme id.")
      return
    }
    try {
      const saved = upsertCustomTheme({
        id: themeId,
        syncId: themeId,
        name: trimmed,
        light,
        dark,
      })
      onSaved?.(saved)
      onOpenChange(false)
    } catch {
      setError("Could not save this theme. Check the colour values.")
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg" data-custom-theme-editor="">
        <DialogHeader>
          <DialogTitle>{creating ? "Create custom theme" : "Edit custom theme"}</DialogTitle>
          <DialogDescription>
            Name your theme and set the same colour tokens the built-in presets use. {SYNC_NOTE}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="custom-theme-name">Theme name</Label>
            <Input
              id="custom-theme-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={48}
              placeholder="My theme"
              data-custom-theme-name=""
            />
          </div>

          <div className="flex gap-1 rounded-md border p-1" role="tablist" aria-label="Light or dark palette">
            {(["light", "dark"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={modeTab === tab}
                className={cn(
                  "flex-1 rounded-sm px-3 py-1.5 text-sm capitalize transition-colors",
                  modeTab === tab ? "bg-accent text-accent-foreground" : "text-muted-foreground hover:bg-muted",
                )}
                onClick={() => setModeTab(tab)}
              >
                {tab}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 rounded-md border bg-muted/40 px-3 py-2" aria-hidden>
            {previewSwatches.map((swatch) => (
              <span key={swatch.label} className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <span className="size-3 rounded-full border border-black/10" style={{ backgroundColor: swatch.color }} />
                {swatch.label}
              </span>
            ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {CUSTOM_THEME_COLOR_KEYS.map((colorKey) => (
              <ColorField
                key={colorKey}
                colorKey={colorKey}
                value={palette[colorKey]}
                onChange={(value) => setPalette((prev) => ({ ...prev, [colorKey]: value }))}
              />
            ))}
          </div>

          {error ? (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" onClick={handleSave} data-custom-theme-save="">
            {creating ? "Create theme" : "Save theme"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
