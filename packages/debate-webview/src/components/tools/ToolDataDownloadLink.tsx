"use client"

/**
 * @fileoverview "Download" button in a tool page's header: a copy of what this
 * tool saved to the account, as the JSON file the account export writes.
 *
 * `ToolPageHeader` mounts it only for tools that one export file fully covers
 * (`lib/tools/tool-data-export`). It renders only while signed in — read from
 * the published sync snapshot (`useToolSyncSnapshot`), never the driving
 * `useToolRecordSync` — because the export answers 401 without a session.
 *
 * @module components/tools/ToolDataDownloadLink
 */

import { Download } from "lucide-react"
import { useToolSyncSnapshot } from "../../lib/hooks/useToolSyncSnapshot"

export function ToolDataDownloadLink({ href, label }: { href: string; label: string }) {
  const { enabled } = useToolSyncSnapshot()
  if (!enabled) return null
  return (
    <a
      href={href}
      download
      title={`Download what ${label} saved to your account (JSON)`}
      data-tool-data-export
      className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-sm font-medium text-foreground transition-colors hover:bg-accent"
    >
      <Download className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
      Download
    </a>
  )
}
