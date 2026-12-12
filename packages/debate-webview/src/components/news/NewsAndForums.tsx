"use client"

/**
 * @fileoverview News area at `/news` — the News Stream, the format-grouped
 * Newsfeed, and the community forums. The three views sit as the top items of
 * the forums channel sidebar (not a separate tab strip), so switching stays in
 * the same chrome the forums already use.
 *
 * They used to be two pages: the News Stream at `/news` and the forums at
 * `/practice/forums`. Both are "what is new in the community", so they share
 * one route with `?section=`. `/practice/forums` redirects here with
 * `?section=forums`; a single thread still lives at `/practice/forums/<id>`.
 *
 * @module components/news/NewsAndForums
 */

import { useState, type ReactNode } from "react"
import { Menu, Newspaper, MessagesSquare, Rss } from "lucide-react"
import {
  ForumChannelDrawer,
  ForumChannelSidebar,
  ForumsHub,
} from "@debate-ai/comments/forums/ui"
import { newsAreaHref, type NewsAreaSection } from "@debate-ai/comments/forums/format"
import { useSession } from "../../lib/hooks/useSession"
import { NewsPageContent } from "../../routes/news/NewsPageContent"
import { panel, type HubSection } from "../hubs/hub-sections"
import { HubSectionPanel, useHubSection } from "../hubs/HubSectionNav"
import { NewsfeedPanel } from "./NewsfeedPanel"

/** localStorage key remembering the last open view. */
const SECTION_KEY = "newsAndForumsSection"

/** One view per feed. Also the `?section=` values. */
export type NewsAndForumsSectionId = NewsAreaSection

/** The page's views: the announcement feed, the format-grouped research feed, then forums. */
export const NEWS_AND_FORUMS_SECTIONS: readonly HubSection<NewsAndForumsSectionId>[] = [
  {
    id: "news",
    label: "News",
    icon: Rss,
    description: "New rounds, new files, forum activity, and the teams you follow.",
    guide: "research-collaboration",
    panels: [panel("News Stream")],
  },
  {
    id: "newsfeed",
    label: "Newsfeed",
    icon: Newspaper,
    description: "Latest caselist files and full Aff/Neg debates, grouped by format.",
    guide: "research-collaboration",
    panels: [panel("Newsfeed")],
  },
  {
    id: "forums",
    label: "Forums",
    icon: MessagesSquare,
    description: "What debaters are talking about right now, newest activity first. Post a thread, and the replies live under it.",
    guide: "research-collaboration",
    panels: [panel("Forums")],
  },
]

/**
 * The News area URL for one view.
 *
 * @param section - The view to open.
 */
export function newsAndForumsHref(section: NewsAndForumsSectionId): string {
  return newsAreaHref(section)
}

/** Props for {@link NewsAndForums}. */
export interface NewsAndForumsProps {
  /** View to open when the URL names none (the old route's tab, outside Next). */
  initialSection?: NewsAndForumsSectionId
}

/**
 * Sidebar chrome shared by News and Newsfeed so those views use the same
 * channel list Forums already shows, with News / Newsfeed / Forums on top.
 */
function NewsAreaSidebarShell({
  section,
  onSelectSection,
  children,
}: {
  section: NewsAndForumsSectionId
  onSelectSection: (next: NewsAndForumsSectionId) => void
  children: ReactNode
}) {
  const [drawerOpen, setDrawerOpen] = useState(false)
  const sidebar = (
    <ForumChannelSidebar
      activeSection={section}
      onSelectSection={(next) => {
        onSelectSection(next)
        setDrawerOpen(false)
      }}
      category={null}
    />
  )

  return (
    <div className="mx-auto flex w-full max-w-6xl gap-6">
      <aside className="hidden w-56 shrink-0 md:block lg:w-60" aria-label="Channels">
        <div className="sticky top-20 max-h-[calc(100vh-6rem)] overflow-y-auto pb-6 pr-1">{sidebar}</div>
      </aside>

      <ForumChannelDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)}>
        {sidebar}
      </ForumChannelDrawer>

      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <div className="flex items-start gap-3 md:hidden">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open channels"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <Menu className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

/**
 * News Stream, Newsfeed, and forums behind one sidebar.
 *
 * @param props - See {@link NewsAndForumsProps}.
 */
export function NewsAndForums({ initialSection }: NewsAndForumsProps) {
  const [section, setSection] = useHubSection(NEWS_AND_FORUMS_SECTIONS, SECTION_KEY, initialSection)
  const { isAuthenticated } = useSession()

  return (
    <HubSectionPanel id={section}>
      {section === "forums" ? (
        <ForumsHub isAuthenticated={isAuthenticated} onSelectSection={setSection} />
      ) : (
        <NewsAreaSidebarShell section={section} onSelectSection={setSection}>
          {section === "news" ? (
            <div className="mx-auto w-full max-w-2xl">
              <NewsPageContent />
            </div>
          ) : (
            <div className="mx-auto w-full max-w-3xl">
              <NewsfeedPanel />
            </div>
          )}
        </NewsAreaSidebarShell>
      )}
    </HubSectionPanel>
  )
}

export default NewsAndForums
