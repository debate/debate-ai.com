import { describe, expect, it } from "vite-plus/test"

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
