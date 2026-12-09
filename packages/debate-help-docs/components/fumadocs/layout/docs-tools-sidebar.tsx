"use client"
/**
 * @file docs-tools-sidebar.tsx
 * @description Host for MDX page-tool panels (Marks, Ask AI, Voice, Info, …).
 * Panels open as a full sidebar under the topbar control grid instead of
 * floating dropdowns. Only one panel is open at a time.
 */
import {
  useEffect,
  useState,
  type ReactNode,
} from "react"
import { createPortal } from "react-dom"
import { cn } from "../../../lib/utils"

/** Element under the topbar button grid that open tool panels portal into. */
export const DOCS_TOOLS_SIDEBAR_ID = "docs-tools-sidebar"

/** Fired when a tool panel opens so every other panel can close. */
export const DOCS_TOOLS_SIDEBAR_OPEN_EVENT = "debate-docs-tools-sidebar-open"

/** Tell every other tools panel to close; `id` is the panel that is opening. */
export function announceDocsToolsSidebarOpen(id: string) {
  window.dispatchEvent(
    new CustomEvent(DOCS_TOOLS_SIDEBAR_OPEN_EVENT, { detail: id }),
  )
}

/**
 * Keeps this panel exclusive: when another panel announces open, close this
 * one. Call `announce` from the open transition (not while already open).
 */
export function useExclusiveDocsToolsPanel(
  id: string,
  open: boolean,
  setOpen: (open: boolean) => void,
) {
  useEffect(() => {
    if (!open) return
    announceDocsToolsSidebarOpen(id)
  }, [id, open])

  useEffect(() => {
    const onOpen = (event: Event) => {
      const other = (event as CustomEvent<string>).detail
      if (other !== id) setOpen(false)
    }
    window.addEventListener(DOCS_TOOLS_SIDEBAR_OPEN_EVENT, onOpen)
    return () => window.removeEventListener(DOCS_TOOLS_SIDEBAR_OPEN_EVENT, onOpen)
  }, [id, setOpen])
}

/** Empty host the open panel portals into (under the topbar buttons). */
export function DocsToolsSidebarHost({ className }: { className?: string }) {
  return (
    <div
      id={DOCS_TOOLS_SIDEBAR_ID}
      className={cn("docs-tools-sidebar", className)}
      data-docs-tools-sidebar=""
    />
  )
}

/**
 * Renders `children` into {@link DOCS_TOOLS_SIDEBAR_ID} when that host exists;
 * otherwise as an in-flow panel under the trigger (Shared Cites rail, tests).
 * With `keepMounted`, the panel stays in the DOM while closed (`hidden`).
 */
export function DocsToolsSidebarPanel({
  open,
  label,
  role = "dialog",
  className,
  keepMounted = false,
  children,
  dataAttrs,
}: {
  open: boolean
  label: string
  role?: "dialog" | "menu"
  className?: string
  keepMounted?: boolean
  children: ReactNode
  /** Extra `data-*` attributes on the panel root (e.g. Ask AI markers). */
  dataAttrs?: Record<string, string | undefined>
}) {
  const [host, setHost] = useState<HTMLElement | null>(null)

  useEffect(() => {
    setHost(document.getElementById(DOCS_TOOLS_SIDEBAR_ID))
  }, [open, keepMounted])

  if (!open && !keepMounted) return null

  const panel = (
    <div
      role={role}
      aria-label={label}
      hidden={!open}
      data-docs-tools-sidebar-panel={label}
      className={cn("docs-tools-sidebar-panel", className)}
      {...dataAttrs}
    >
      {children}
    </div>
  )

  if (host) return createPortal(panel, host)
  return panel
}
