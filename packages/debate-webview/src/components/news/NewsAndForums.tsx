"use client"

/**
 * @fileoverview News & Forums — the News Stream, the format-grouped Newsfeed,
 * and the community forums on one tabbed page at `/news`, behind one sidebar
 * row.
 *
 * They used to be two pages: the News Stream at `/news` (product updates,
 * Daily Best Card winners, Contributor Awards, followed teams) and the forums
 * at `/practice/forums`, which the sidebar listed as "Latest News". Both are
 * "what is new in the community", so they now sit side by side as one tab
 * each. `/practice/forums` redirects here with `?section=forums`; a single
 * thread still lives at `/practice/forums/<id>`.
 *
 * Navigation only, on the same tab strip and `?section=` URL sync as the Prep
 * Workspace (`components/hubs/HubSectionNav.tsx`). The section title card is
 * omitted so the tabs and feed are the first thing on the page.
 *
 * @module components/news/NewsAndForums
 */

import { Newspaper, MessagesSquare, Rss } from "lucide-react"
import { ForumsHub } from "@debate-ai/comments/forums/ui"
import { useSession } from "../../lib/hooks/useSession"
import { NewsPageContent } from "../../routes/news/NewsPageContent"
import { panel, type HubSection } from "../hubs/hub-sections"
import { HubSectionNav, HubSectionPanel, useHubSection } from "../hubs/HubSectionNav"
import { NewsfeedPanel } from "./NewsfeedPanel"

/** localStorage key remembering the last open tab. */
const SECTION_KEY = "newsAndForumsSection"

/** One tab per feed. Also the `?section=` values. */
export type NewsAndForumsSectionId = "news" | "newsfeed" | "forums"

/** The page's tabs: the announcement feed, the format-grouped research feed, then forums. */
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
 * The News & Forums URL for one tab.
 *
 * @param section - The tab to open.
 */
export function newsAndForumsHref(section: NewsAndForumsSectionId): string {
  return section === "news" ? "/news" : `/news?section=${section}`
}

/** Props for {@link NewsAndForums}. */
export interface NewsAndForumsProps {
  /** Tab to open when the URL names none (the old route's tab, outside Next). */
  initialSection?: NewsAndForumsSectionId
}

/**
 * Tabbed page over the News Stream, Newsfeed, and the forums.
 *
 * @param props - See {@link NewsAndForumsProps}.
 */
export function NewsAndForums({ initialSection }: NewsAndForumsProps) {
  const [section, setSection] = useHubSection(NEWS_AND_FORUMS_SECTIONS, SECTION_KEY, initialSection)
  const { isAuthenticated } = useSession()

  return (
    <div className="flex flex-col gap-4">
      <HubSectionNav
        sections={NEWS_AND_FORUMS_SECTIONS}
        active={section}
        onChange={setSection}
        label="News and forums"
        showPanelCounts={false}
      />
      <HubSectionPanel id={section}>
        {section === "news" ? (
          <div className="mx-auto w-full max-w-2xl">
            <NewsPageContent />
          </div>
        ) : null}
        {section === "newsfeed" ? (
          <div className="mx-auto w-full max-w-3xl">
            <NewsfeedPanel />
          </div>
        ) : null}
        {section === "forums" ? <ForumsHub isAuthenticated={isAuthenticated} /> : null}
      </HubSectionPanel>
    </div>
  )
}

export default NewsAndForums
