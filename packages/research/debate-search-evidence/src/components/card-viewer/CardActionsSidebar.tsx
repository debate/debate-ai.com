/**
 * @fileoverview Legacy Actions rail for Shared Cites / `/cite/…`.
 *
 * Desktop Shared Cites now mounts the MDX page-tool menus in the article chrome
 * ({@link HeaderToolbar} via registered Toolbar) instead of this column.
 * Kept for tests and any unbound host that still mounts it. Hosts the same
 * menus via {@link getSharedCitesPageTools}; the web app registers them from
 * `@debate-ai/help-docs` so this package never imports help-docs.
 */

"use client"

import { X } from "lucide-react"

import { Button } from "../../ui/primitives/button"
import {
  getSharedCitesPageTools,
  type SharedCitesActionsContext,
} from "./shared-cites-page-tools"

export type { SharedCitesActionsContext }

export interface CardActionsSidebarProps {
  /** Bound MDX page-tool context for the selected card (markdown blob, neighbours, …). */
  toolsContext: SharedCitesActionsContext
  onClose?: () => void
  onCollapse?: () => void
}

/**
 * Sticky Actions rail: registered docs menus when the host has bound them.
 */
export function CardActionsSidebar({
  toolsContext,
  onClose,
  onCollapse,
}: CardActionsSidebarProps) {
  const tools = getSharedCitesPageTools()

  return (
    <aside
      className="flex h-full min-h-0 flex-col overflow-hidden border-l bg-background"
      aria-label="Card actions"
      data-testid="card-actions-sidebar"
    >
      <div className="flex items-center justify-between gap-2 border-b px-3 py-2">
        <h3 className="text-sm font-semibold">Actions</h3>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Collapse card actions"
          onClick={() => {
            onClose?.()
            onCollapse?.()
          }}
        >
          <X className="h-5 w-5" />
        </Button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-3">
        {tools ? (
          <tools.Toolbar context={toolsContext} />
        ) : (
          <div
            className="flex flex-col gap-1.5"
            data-testid="card-action-tools"
            role="toolbar"
            aria-label="Page tools"
          >
            <p className="text-xs text-muted-foreground">
              Page tools are unavailable until the host registers the MDX docs menus.
            </p>
          </div>
        )}
      </div>
    </aside>
  )
}
