/**
 * @fileoverview Site-wide defaults for the research-agent homepage news widget
 * (`GET /api/news/settings`).
 *
 * QwkSearch's research-agent-ui fetches this before loading headlines so it
 * knows whether the widget is on, how many topics to show, and whether a
 * visitor's own topic list counts. Debate AI does not yet have an admin panel
 * for these, so the route answers with fixed defaults — same shape as
 * qwksearch-web's public settings payload.
 */

export type NewsWidgetSettings = {
  enabled: boolean
  allowUserTopics: boolean
  defaultTopics: string
  maxTopics: number
  showImages: boolean
}

/** Shipped defaults — widget on, six topics, images on, visitor topics allowed. */
export const DEFAULT_NEWS_WIDGET_SETTINGS: NewsWidgetSettings = {
  enabled: true,
  allowUserTopics: true,
  defaultTopics: "",
  maxTopics: 6,
  showImages: true,
}

/** Public JSON body for `GET /api/news/settings`. */
export function newsWidgetSettingsPayload(
  settings: NewsWidgetSettings = DEFAULT_NEWS_WIDGET_SETTINGS,
): Omit<NewsWidgetSettings, never> {
  return {
    enabled: settings.enabled,
    allowUserTopics: settings.allowUserTopics,
    defaultTopics: settings.defaultTopics,
    maxTopics: settings.maxTopics,
    showImages: settings.showImages,
  }
}
