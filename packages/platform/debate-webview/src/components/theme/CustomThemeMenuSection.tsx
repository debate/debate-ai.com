/**
 * @fileoverview Shared "Custom" block for Appearance / Themes menus: lists
 * saved custom themes beside the presets, with create/edit/delete actions.
 * Consumers wrap each row with their own menu item primitive (Radix radio,
 * dropdown item, etc.).
 */

"use client"

import { useState, type ReactNode } from "react"
import { Check, Pencil, Plus, Trash2 } from "lucide-react"
import type { CustomTheme } from "@debate-ai/round"
import { CustomThemeEditorDialog } from "./CustomThemeEditorDialog"
import { swatchesForTheme } from "./ThemeDropdown"

export function useCustomThemeEditor(onSaved: (theme: CustomTheme) => void) {
  const [editorOpen, setEditorOpen] = useState(false)
  const [editing, setEditing] = useState<CustomTheme | null>(null)

  const openCreate = () => {
    setEditing(null)
    setEditorOpen(true)
  }

  const openEdit = (theme: CustomTheme) => {
    setEditing(theme)
    setEditorOpen(true)
  }

  const dialog = (
    <CustomThemeEditorDialog
      open={editorOpen}
      onOpenChange={setEditorOpen}
      theme={editing}
      onSaved={(saved) => {
        onSaved(saved)
      }}
    />
  )

  return { openCreate, openEdit, dialog }
}

export function CustomThemeSwatches({ themeId }: { themeId: string }) {
  const colors = swatchesForTheme(themeId)
  if (!colors) return <span aria-hidden className="size-3 shrink-0" />
  return (
    <span aria-hidden className="flex shrink-0 items-center gap-1">
      <span className="size-3 rounded-full border border-black/10" style={{ backgroundColor: colors.primary }} />
      <span className="size-3 rounded-full border border-black/10" style={{ backgroundColor: colors.secondary }} />
    </span>
  )
}

export function CustomThemeRowActions({
  theme,
  selected,
  onEdit,
  onDelete,
}: {
  theme: CustomTheme
  selected?: boolean
  onEdit: () => void
  onDelete: () => void
}) {
  return (
    <>
      <CustomThemeSwatches themeId={theme.id} />
      <span className="min-w-0 flex-1 truncate">{theme.name}</span>
      {selected ? <Check aria-hidden className="size-4 shrink-0" /> : null}
      <button
        type="button"
        aria-label={`Edit ${theme.name}`}
        className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
        onClick={(event) => {
          event.preventDefault()
          event.stopPropagation()
          onEdit()
        }}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <Pencil className="size-3.5" />
      </button>
      <button
        type="button"
        aria-label={`Delete ${theme.name}`}
        className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-destructive"
        onClick={(event) => {
          event.preventDefault()
          event.stopPropagation()
          onDelete()
        }}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <Trash2 className="size-3.5" />
      </button>
    </>
  )
}

export function CreateCustomThemeItemContent(): ReactNode {
  return (
    <>
      <Plus aria-hidden className="size-4 shrink-0" />
      <span className="flex-1">Custom theme…</span>
    </>
  )
}
