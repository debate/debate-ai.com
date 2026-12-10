"use client"
/**
 * @file suggest-edits-context.tsx
 * @description Thin client context for docs suggest-edit mode. Kept separate
 * from the reason-editor surface so hosts like `DocsPageHeader` can read
 * `editing` without pulling the editor bundle or its CSS.
 */
import {
  createContext,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react"

export interface SuggestEditsContextValue {
  page: string
  title: string
  markdownUrl: string
  editing: boolean
  enterEdit: () => void
  exitEdit: () => void
}

const SuggestEditsContext = createContext<SuggestEditsContextValue | null>(null)

export function useSuggestEdits(): SuggestEditsContextValue {
  const ctx = useContext(SuggestEditsContext)
  if (!ctx) throw new Error("SuggestEdits components must sit inside SuggestEditsRoot")
  return ctx
}

/** Optional read for hosts that may sit outside edit mode. */
export function useSuggestEditsOptional(): SuggestEditsContextValue | null {
  return useContext(SuggestEditsContext)
}

export interface SuggestEditsRootProps {
  page: string
  title: string
  markdownUrl: string
  children: ReactNode
}

/** Provides suggest-edit mode to the toolbar button and the page body swap. */
export function SuggestEditsRoot({ page, title, markdownUrl, children }: SuggestEditsRootProps) {
  const [editing, setEditing] = useState(false)
  const value = useMemo<SuggestEditsContextValue>(
    () => ({
      page,
      title,
      markdownUrl,
      editing,
      enterEdit: () => setEditing(true),
      exitEdit: () => setEditing(false),
    }),
    [page, title, markdownUrl, editing],
  )
  return <SuggestEditsContext.Provider value={value}>{children}</SuggestEditsContext.Provider>
}
