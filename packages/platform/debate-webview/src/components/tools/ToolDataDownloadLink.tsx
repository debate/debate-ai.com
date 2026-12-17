"use client"

/**
 * @fileoverview "Download" button in a tool page's header: a copy of what this
 * tool saved to the account, as the JSON file the account export writes.
 *
 * `ToolPageHeader` mounts it only for tools that one export file fully covers
 * (`lib/tools/tool-data-export`). It renders only while signed in — read from
 * the published sync snapshot (`useToolSyncSnapshot`), never the driving
 * `useToolRecordSync` — because the export answers 401 without a session.
 * Pages without a `ToolPageHeader` mount it themselves: `/debate`'s start
 * screen passes it as `startScreenActions` (`ViewerDebateFlowPage`), with
 * `size="sm"` to match that header's buttons, and an open round or flow's top
 * bar as `roundActions`, with `size="xs"` to match that bar's h-7 controls.
 *
 * @module components/tools/ToolDataDownloadLink
 */

import { Download } from "lucide-react"
import { useToolSyncSnapshot } from "../../lib/hooks/useToolSyncSnapshot"

const SIZE_CLASSES = {
  default: "h-9 px-3",
  sm: "h-8 px-2.5",
  xs: "h-7 px-2",
} as const

export function ToolDataDownloadLink({
  href,
  label,
  size = "default",
}: {
  href: string
  label: string
  /** `sm` matches the `size="sm"` buttons of a host's header row (h-8);
   *  `xs` the h-7 icon buttons of `/debate`'s open-round top bar. */
  size?: keyof typeof SIZE_CLASSES
}) {
  const { enabled } = useToolSyncSnapshot()
  if (!enabled) return null
  return (
    <a
      href={href}
      download
      title={`Download what ${label} saved to your account (JSON)`}
      data-tool-data-export
      className={`inline-flex ${SIZE_CLASSES[size]} items-center gap-1.5 rounded-md border border-border bg-background text-sm font-medium text-foreground transition-colors hover:bg-accent`}
    >
      <Download className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
      Download
    </a>
  )
}
