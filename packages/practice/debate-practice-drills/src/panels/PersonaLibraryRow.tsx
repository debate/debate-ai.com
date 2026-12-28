/**
 * @fileoverview One entry of the Practice Round Simulator's "My persona
 * library": the persona's name and style, with **Use for this round**,
 * **Edit** and **Delete**. Edit swaps the row for an inline form (name,
 * debating style, "Share with my team"); Delete asks first. Saving and
 * deleting go through `useCustomOpponentPersonaLibrary`, which updates this
 * browser first and then the account.
 *
 * @module panels/PersonaLibraryRow
 */

"use client"

import { useEffect, useId, useRef, useState, type FormEvent, type Ref } from "react"
import { Badge } from "@debate-ai/round/src/ui/primitives/badge"
import { Button } from "@debate-ai/round/src/ui/primitives/button"
import { Input } from "@debate-ai/round/src/ui/primitives/input"
import { Label } from "@debate-ai/round/src/ui/primitives/label"
import { Textarea } from "@debate-ai/round/src/ui/primitives/textarea"
import {
  MAX_CUSTOM_NAME_LENGTH,
  MAX_CUSTOM_NOTES_LENGTH,
} from "@debate-ai/speech-writer/src/opponent/opponent-personas"
import {
  buildOpponentPersonaDeleteConfirm,
  type CustomOpponentPersonaLibraryEntryInput,
  type SavedCustomOpponentPersona,
} from "../state/customOpponentPersonaLibrary"

export type PersonaLibraryRowProps = {
  entry: SavedCustomOpponentPersona
  /** Whether the library is syncing to the account; only changes the delete prompt. */
  synced: boolean
  /** Whether a deep link names this entry: it is outlined and marked `aria-current`. */
  isLinked: boolean
  rowRef?: Ref<HTMLDivElement>
  onUse: (entry: SavedCustomOpponentPersona) => void
  onSave: (input: CustomOpponentPersonaLibraryEntryInput) => void
  onDelete: (id: string) => void
}

type Draft = { name: string; notes: string; shared: boolean }

/** Renders one saved persona, or its edit form while it is being edited. */
export function PersonaLibraryRow({
  entry,
  synced,
  isLinked,
  rowRef,
  onUse,
  onSave,
  onDelete,
}: PersonaLibraryRowProps) {
  const [draft, setDraft] = useState<Draft | null>(null)
  const [error, setError] = useState<string | null>(null)
  const fieldId = useId()
  const nameRef = useRef<HTMLInputElement | null>(null)
  const editButtonRef = useRef<HTMLButtonElement | null>(null)
  const wasEditing = useRef(false)
  const editing = draft !== null

  // Keyboard focus follows the swap: into the form, then back to Edit.
  useEffect(() => {
    if (editing) nameRef.current?.focus()
    else if (wasEditing.current) editButtonRef.current?.focus()
    wasEditing.current = editing
  }, [editing])

  const close = () => {
    setDraft(null)
    setError(null)
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (!draft) return
    if (!draft.name.trim() || !draft.notes.trim()) {
      setError("A persona needs a name and a debating style.")
      return
    }
    try {
      onSave({ id: entry.id, ...draft })
    } catch {
      setError("Could not save this persona. Your browser's storage may be full.")
      return
    }
    close()
  }

  const handleDelete = () => {
    if (!window.confirm(buildOpponentPersonaDeleteConfirm(entry, synced))) return
    onDelete(entry.id)
  }

  return (
    <div
      ref={rowRef}
      data-linked={isLinked || undefined}
      aria-current={isLinked ? "true" : undefined}
      className={`rounded-md border px-3 py-2 ${isLinked ? "border-primary ring-2 ring-primary/30" : "border-border"}`}
    >
      {draft ? (
        <form aria-label={`Edit ${entry.name}`} className="space-y-3" onSubmit={handleSubmit}>
          <div className="space-y-1.5">
            <Label htmlFor={`${fieldId}-name`}>Persona name</Label>
            <Input
              ref={nameRef}
              id={`${fieldId}-name`}
              value={draft.name}
              maxLength={MAX_CUSTOM_NAME_LENGTH}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              className="max-w-xs"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${fieldId}-notes`}>Debating style</Label>
            <Textarea
              id={`${fieldId}-notes`}
              value={draft.notes}
              maxLength={MAX_CUSTOM_NOTES_LENGTH}
              onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
            />
          </div>
          <label className="flex items-center gap-1.5 text-sm text-foreground">
            <input
              type="checkbox"
              checked={draft.shared}
              onChange={(e) => setDraft({ ...draft, shared: e.target.checked })}
            />
            Share with my team
          </label>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm">
              Save changes
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={close}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium text-foreground">{entry.name}</span>
              {entry.shared && <Badge variant="outline">Shared with team</Badge>}
            </div>
            <p className="truncate text-xs text-muted-foreground">{entry.notes}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => onUse(entry)}>
              Use for this round
            </Button>
            <Button
              ref={editButtonRef}
              type="button"
              size="sm"
              variant="ghost"
              aria-label={`Edit ${entry.name}`}
              onClick={() => setDraft({ name: entry.name, notes: entry.notes, shared: entry.shared })}
            >
              Edit
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              aria-label={`Delete ${entry.name}`}
              className="text-destructive"
              onClick={handleDelete}
            >
              Delete
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
