"use client"

/**
 * @fileoverview "Your tools" — the Features page's strip of the tools a user
 * starred and the ones they opened lately.
 *
 * Both lists already followed the account (`user_settings.favorite_tools`
 * through `useFavoriteTools`, `user_settings.recent_tools` through
 * `useRecentTools`), but after `/tools` was folded into the Features page the
 * only place that showed them was the Ctrl/Cmd-K palette: the `/tools`
 * favorites strip (`FavoritesController`) and "Recently opened" strip
 * (`RecentlyOpenedTools`) were mounted nowhere. This replaces both with one
 * React-rendered strip on the page the app opens to.
 *
 * - Starred tools come first, in the order they were starred, each with an
 *   Unstar button. Stars are added from a tool page's header star
 *   (`ToolPageHeader`).
 * - Recently opened tools that aren't starred follow, most recent first.
 * - Opening a tool from here counts as a visit (`RecordVisitLink`).
 * - It renders nothing while both lists are empty, so there is no empty
 *   heading to flash before the stored lists are read.
 * - Once favorites load it prunes stars whose tool left the catalog — the
 *   job `FavoritesController` had, and nothing else does (see
 *   `useFavoriteTools#pruneUnknown`).
 *
 * @module components/tools/favorites/YourTools
 */

import { useEffect, useMemo, type ReactNode } from "react"
import { Clock, Star, X } from "lucide-react"
import { cn } from "../../../ui/lib/utils"
import { useFavoriteTools } from "../../../lib/hooks/useFavoriteTools"
import { useRecentTools } from "../../../lib/hooks/useRecentTools"
import { buildYourTools } from "../../../lib/tools/your-tools"
import { ALL_TOOLS, type Tool } from "../../../routes/tools/tool-groups"
import { RecordVisitLink } from "./RecordVisitLink"

const ALL_TOOL_HREFS = ALL_TOOLS.map((tool) => tool.href)

const CHIP =
  "flex items-center gap-2 rounded-full border border-border bg-card/80 py-1.5 px-3 text-sm font-medium text-foreground backdrop-blur-sm transition-colors hover:bg-accent hover:border-accent-foreground/20"

/** Props for {@link YourTools}. */
export interface YourToolsProps {
  className?: string
}

/**
 * The signed-in (or this-browser) user's starred and recently opened tools.
 *
 * @param props - See {@link YourToolsProps}.
 */
export function YourTools({ className }: YourToolsProps) {
  const { favorites, loaded, removeFavorite, pruneUnknown } = useFavoriteTools()
  const { recent } = useRecentTools()

  useEffect(() => {
    if (loaded) pruneUnknown(ALL_TOOL_HREFS)
  }, [loaded, pruneUnknown])

  const tools = useMemo(() => buildYourTools(favorites, recent, ALL_TOOLS), [favorites, recent])

  if (tools.starred.length === 0 && tools.recent.length === 0) return null

  return (
    <section
      aria-labelledby="your-tools-heading"
      className={cn("flex flex-col gap-3", className)}
      data-testid="your-tools"
    >
      <h2
        id="your-tools-heading"
        className="text-xs font-semibold uppercase tracking-wider text-muted-foreground"
      >
        Your tools
      </h2>
      {tools.starred.length > 0 ? (
        <ul className="flex flex-wrap gap-2" aria-label="Starred tools" data-testid="your-tools-starred">
          {tools.starred.map((tool) => (
            <li key={tool.href} className="flex items-center">
              <ToolChip tool={tool} marker={<Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" aria-hidden="true" />} />
              <button
                type="button"
                onClick={() => removeFavorite(tool.href)}
                aria-label={`Unstar ${tool.label}`}
                title={`Unstar ${tool.label}`}
                className="-ml-1 rounded-full p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {tools.recent.length > 0 ? (
        <ul className="flex flex-wrap gap-2" aria-label="Recently opened tools" data-testid="your-tools-recent">
          {tools.recent.map((tool) => (
            <li key={tool.href}>
              <ToolChip tool={tool} marker={<Clock className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />} />
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}

function ToolChip({ tool, marker }: { tool: Tool; marker: ReactNode }) {
  const Icon = tool.icon
  return (
    <RecordVisitLink href={tool.href} title={tool.description} className={CHIP}>
      {marker}
      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      {tool.label}
    </RecordVisitLink>
  )
}
