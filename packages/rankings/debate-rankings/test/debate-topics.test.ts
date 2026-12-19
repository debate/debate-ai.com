import { describe, expect, it } from "vite-plus/test";
import {
  formatNamedTopic,
  formatSeasonalTopics,
  formatTopicItemTooltip,
  getSeasonTopicItems,
  getStyleTopicItems,
  getStyleTopicText,
  pickSeasonalTopicItem,
  shortTopicName,
  topicDisplayLines,
  type DebateTopicYear,
} from "../src/topics/debate-topics";

const year: DebateTopicYear = {
  year: 2025,
  ndt_topic_name: " Water ",
  ndt_topic_emoji: " 💧 ",
  ndt_topic_category: "Environment",
  ndt_topic: "Resolved: The USFG should protect water.",
  policy_topic_name: "Arctic",
  policy_topic: "Resolved: Arctic policy.",
  ld_topics: [
    { start_month: "September", topic: "LD one", topic_name: "One", emoji: "1" },
    { topic: "LD two" },
  ],
  pf_topics: [{ start_month: " March ", topic: "PF one", category: " Trade " }],
};

describe("formatSeasonalTopics", () => {
  it("joins month-prefixed topics with <br> and leaves month-less ones bare", () => {
    expect(formatSeasonalTopics(year.ld_topics)).toBe("September: LD one<br>LD two");
  });
  it("returns legacy strings unchanged and undefined for empty input", () => {
    expect(formatSeasonalTopics("legacy<br>html")).toBe("legacy<br>html");
    expect(formatSeasonalTopics([])).toBeUndefined();
    expect(formatSeasonalTopics(undefined)).toBeUndefined();
  });
});

describe("formatNamedTopic", () => {
  it("prefixes the trimmed name when there is one", () => {
    expect(formatNamedTopic(" Name ", "Topic")).toBe("Name<br>Topic");
    expect(formatNamedTopic("  ", "Topic")).toBe("Topic");
    expect(formatNamedTopic(undefined, "Topic")).toBe("Topic");
  });
  it("is undefined without a topic", () => {
    expect(formatNamedTopic("Name", undefined)).toBeUndefined();
    expect(formatNamedTopic("Name", "")).toBeUndefined();
  });
});

describe("getStyleTopicText", () => {
  it("picks the text for each format", () => {
    expect(getStyleTopicText(year, 1)).toBe("Arctic<br>Resolved: Arctic policy.");
    expect(getStyleTopicText(year, 2)).toBe("March: PF one");
    expect(getStyleTopicText(year, 3)).toContain("September: LD one");
    expect(getStyleTopicText(year, 4)).toBe("Water<br>Resolved: The USFG should protect water.");
  });
  it("falls back to the legacy strings and returns undefined otherwise", () => {
    expect(getStyleTopicText({ year: 2020, pf_topic: "old pf", ld_topic: "old ld" }, 2)).toBe("old pf");
    expect(getStyleTopicText({ year: 2020, ld_topic: "old ld" }, 3)).toBe("old ld");
    expect(getStyleTopicText(year, 7)).toBeUndefined();
    expect(getStyleTopicText(undefined, 1)).toBeUndefined();
  });
});

describe("topicDisplayLines", () => {
  it("turns every <br> variant into a newline", () => {
    expect(topicDisplayLines("a<br>b<BR/>c<br />d")).toBe("a\nb\nc\nd");
  });
});

describe("getStyleTopicItems", () => {
  it("trims names, emoji and categories for yearly formats", () => {
    expect(getStyleTopicItems(year, 4)).toEqual([
      { title: "Water", emoji: "💧", category: "Environment", text: "Resolved: The USFG should protect water." },
    ]);
    expect(getStyleTopicItems(year, 1)).toEqual([
      { title: "Arctic", emoji: undefined, category: undefined, text: "Resolved: Arctic policy." },
    ]);
  });
  it("lists seasonal topics one item each", () => {
    expect(getStyleTopicItems(year, 3)).toEqual([
      { title: "One", emoji: "1", category: undefined, month: "September", text: "LD one" },
      { title: undefined, emoji: undefined, category: undefined, month: undefined, text: "LD two" },
    ]);
    expect(getStyleTopicItems(year, 2)[0]).toMatchObject({ month: "March", category: "Trade" });
  });
  it("returns legacy strings as one item with line breaks converted", () => {
    expect(getStyleTopicItems({ year: 2019, pf_topic: "a<br>b" }, 2)).toEqual([{ text: "a\nb" }]);
  });
  it("is empty for unknown formats, missing entries and missing topics", () => {
    expect(getStyleTopicItems(year, 5)).toEqual([]);
    expect(getStyleTopicItems(undefined, 1)).toEqual([]);
    expect(getStyleTopicItems({ year: 2000 }, 1)).toEqual([]);
    expect(getStyleTopicItems({ year: 2000 }, 3)).toEqual([]);
  });
});

describe("shortTopicName", () => {
  it("prefers the curated title", () => {
    expect(shortTopicName({ title: "Curated", text: "whatever" })).toBe("Curated");
  });
  it("strips a leading Resolved and keeps short text whole", () => {
    expect(shortTopicName({ text: "  Resolved:   Short   text " })).toBe("Short text");
  });
  it("cuts long text at a word boundary with an ellipsis", () => {
    const text = "The United States federal government should substantially reduce tariffs";
    const name = shortTopicName({ text }, 28);
    expect(name.endsWith("…")).toBe(true);
    expect(name).toBe("The United States federal…");
  });
  it("hard-cuts when the only space is too early", () => {
    expect(shortTopicName({ text: "Averyveryveryverylongsingleword here" }, 10)).toBe("Averyveryv…");
  });
});

describe("getSeasonTopicItems", () => {
  const topics = [year, { year: "2026", pf_topic: "next" } as DebateTopicYear];
  it("reads the entry keyed by the season's end year, whether number or string", () => {
    expect(getSeasonTopicItems(topics, 2025, 4)).toHaveLength(1);
    expect(getSeasonTopicItems(topics, 2026, 2)).toEqual([{ text: "next" }]);
  });
  it("is empty without topics, a season, or a matching year", () => {
    expect(getSeasonTopicItems(undefined, 2025, 4)).toEqual([]);
    expect(getSeasonTopicItems(topics, undefined, 4)).toEqual([]);
    expect(getSeasonTopicItems(topics, 1999, 4)).toEqual([]);
  });
});

describe("pickSeasonalTopicItem", () => {
  const ld = [
    { month: "September", title: "Outer Space Colonization", emoji: "🚀", text: "Resolved: Outer space." },
    { month: "November", title: "De-Extinction", emoji: "🧬", text: "Resolved: De-extinction." },
  ];

  it("picks the topic in force for the publish month", () => {
    expect(pickSeasonalTopicItem(ld, "Sep")?.title).toBe("Outer Space Colonization");
    expect(pickSeasonalTopicItem(ld, "Oct")?.emoji).toBe("🚀");
    expect(pickSeasonalTopicItem(ld, "Nov")?.title).toBe("De-Extinction");
    expect(pickSeasonalTopicItem(ld, "Feb")?.emoji).toBe("🧬");
  });

  it("falls back to the first item without a month", () => {
    expect(pickSeasonalTopicItem(ld)?.title).toBe("Outer Space Colonization");
    expect(pickSeasonalTopicItem([])).toBeUndefined();
  });
});

describe("formatTopicItemTooltip", () => {
  it("floats emoji, month, title and the resolution", () => {
    expect(
      formatTopicItemTooltip({
        month: "September",
        title: "Outer Space Colonization",
        emoji: "🚀",
        text: "Resolved: Outer space colonization is a moral imperative.",
      }),
    ).toBe(
      "🚀 September: Outer Space Colonization<br>Resolved: Outer space colonization is a moral imperative.",
    );
  });

  it("keeps a title-less topic on one line", () => {
    expect(formatTopicItemTooltip({ month: "March", text: "PF one" })).toBe("March: PF one");
  });
});
