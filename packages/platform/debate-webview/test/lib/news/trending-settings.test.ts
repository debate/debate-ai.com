import { describe, expect, it } from "vitest"

import { DEFAULT_NEWS_WIDGET_SETTINGS, newsWidgetSettingsPayload } from "../../../src/lib/news/trending-settings"

describe("newsWidgetSettingsPayload", () => {
  it("exposes the public widget defaults the research-agent homepage reads", () => {
    expect(newsWidgetSettingsPayload()).toEqual({
      enabled: true,
      allowUserTopics: true,
      defaultTopics: "",
      maxTopics: 6,
      showImages: true,
    })
    expect(DEFAULT_NEWS_WIDGET_SETTINGS.enabled).toBe(true)
  })
})
