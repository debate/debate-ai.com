"use client"

/**
 * Yellow search-match highlights inside a settings item description.
 * Reads the live query from {@link SettingsSearchQueryContext} so every
 * description under `/settings` can share one search box without threading
 * the string through every section prop.
 */

import { createContext, useContext, useMemo, type CSSProperties, type ReactNode } from "react"
import {
  SETTINGS_SEARCH_MARK_CLASS,
  splitSettingsSearchMatch,
} from "../../lib/settings/settings-search"

/** Current settings-sidebar search string (empty when not searching). */
export const SettingsSearchQueryContext = createContext("")

/** Read the settings search query; empty outside the settings panel. */
export function useSettingsSearchQuery(): string {
  return useContext(SettingsSearchQueryContext)
}

/**
 * Render `text` with case-insensitive matches of the settings search query
 * wrapped in a yellow `<mark>`. When the query is empty, renders plain text.
 */
export function HighlightedSettingText({
  text,
  className,
  style,
  as: Tag = "span",
}: {
  text: string
  className?: string
  style?: CSSProperties
  as?: "span" | "p" | "div"
}): ReactNode {
  const query = useSettingsSearchQuery()
  const segments = useMemo(() => splitSettingsSearchMatch(text, query), [text, query])

  if (!query.trim()) {
    return (
      <Tag className={className} style={style} data-setting-item-desc="">
        {text}
      </Tag>
    )
  }

  return (
    <Tag className={className} style={style} data-setting-item-desc="">
      {segments.map((segment, index) =>
        segment.matched ? (
          <mark key={index} className={SETTINGS_SEARCH_MARK_CLASS}>
            {segment.text}
          </mark>
        ) : (
          <span key={index}>{segment.text}</span>
        ),
      )}
    </Tag>
  )
}
