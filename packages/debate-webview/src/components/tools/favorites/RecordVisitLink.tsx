"use client"

/**
 * @fileoverview A `next/link` that also records the click in the
 * "Recent" tools store (`lib/hooks/useRecentTools.ts`) — the same store the
 * command palette's own "Recent" group already reads and writes.
 *
 * Before this, only a palette selection promoted a tool to "Recent" (see
 * `command-palette.mdx`'s Known gaps: "a tool opened via its own `/tools`
 * card, a direct link, or the editor's Workspace menu doesn't promote it
 * here"). The Features page's "Your tools" strip (`YourTools.tsx`) uses
 * this in place of a plain `Link` for its chips, so opening a tool from
 * there counts too.
 *
 * @module components/tools/favorites/RecordVisitLink
 */

import Link from "next/link"
import type { ComponentProps } from "react"
import { useRecentTools } from "../../../lib/hooks/useRecentTools"

type Props = ComponentProps<typeof Link>

export function RecordVisitLink({ href, onClick, ...rest }: Props) {
  const { recordVisit } = useRecentTools()

  return (
    <Link
      href={href}
      onClick={(event) => {
        onClick?.(event)
        if (typeof href === "string") recordVisit(href)
      }}
      {...rest}
    />
  )
}
