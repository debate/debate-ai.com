import { describe, expect, it } from "vite-plus/test";
import {
  MONTH_BADGE_COLORS,
  STYLE_COLORS,
  TOURNAMENT_COLORS,
  formatElimBadgeLabel,
  formatVideoDate,
  splitElimBadgeLabel,
  getMonthBadgeColor,
  getRoundBadgeColor,
  getYearTopic,
} from "../src/components/videos/card/videoCardUtils";
import type { TopicType } from "../src/types/videos";

const topics = [
  {
    year: 2024,
    policy_topic_name: "Fiscal redistribution",
    policy_topic: "The United States federal government should substantially increase fiscal redistribution.",
    pf_topics: [
      { start_month: "September", topic_name: "AI", topic: "AI regulation" },
      { start_month: "January", topic_name: "NATO", topic: "NATO expansion" },
    ],
    ld_topics: [
      { start_month: "September", topic_name: "Wealth tax", topic: "Wealth tax" },
    ],
    ndt_topic_name: "Arctic policy",
    ndt_topic: "The United States Federal Government should substantially increase its exploration of the Arctic.",
  },
] satisfies TopicType[];

describe("getRoundBadgeColor", () => {
  it("gives finals the strongest amber treatment", () => {
    expect(getRoundBadgeColor("Finals")).toContain("bg-amber-400");
    expect(getRoundBadgeColor("champ")).toContain("bg-amber-400");
  });

  it("is case and whitespace insensitive", () => {
    expect(getRoundBadgeColor("  FINALS ")).toBe(getRoundBadgeColor("finals"));
  });

  it("fades progressively through the elimination bracket", () => {
    expect(getRoundBadgeColor("Semifinals")).toContain("bg-yellow-400");
    expect(getRoundBadgeColor("Quarterfinals")).toContain("bg-yellow-300");
    expect(getRoundBadgeColor("Octafinals")).toContain("bg-yellow-200");
    expect(getRoundBadgeColor("Doubles")).toContain("bg-yellow-50");
  });

  it("falls back to the muted style for prelims", () => {
    expect(getRoundBadgeColor("R4")).toContain("bg-amber-50/50");
  });
});

describe("getYearTopic", () => {
  it("picks the topic field matching the debate style", () => {
    expect(getYearTopic(2024, 1, topics)).toBe(
      "Fiscal redistribution<br>The United States federal government should substantially increase fiscal redistribution.",
    );
    expect(getYearTopic(2024, 2, topics)).toBe("September: AI regulation<br>January: NATO expansion");
    expect(getYearTopic(2024, 3, topics)).toBe("September: Wealth tax");
    expect(getYearTopic(2024, 4, topics)).toBe(
      "Arctic policy<br>The United States Federal Government should substantially increase its exploration of the Arctic.",
    );
  });

  it("floats only the LD/PF topic in force for the publish month", () => {
    expect(getYearTopic(2024, 2, topics, "Sep")).toBe("September: AI<br>AI regulation");
    expect(getYearTopic(2024, 2, topics, "Jan")).toBe("January: NATO<br>NATO expansion");
    expect(getYearTopic(2024, 2, topics, "Oct")).toBe("September: AI<br>AI regulation");
    // Title matches the resolution text, so the tooltip stays on one line.
    expect(getYearTopic(2024, 3, topics, "Sep")).toBe("September: Wealth tax");
  });

  it("falls back to legacy ld_topic/pf_topic strings", () => {
    const legacy = [
      {
        year: 2010,
        pf_topic: "Bush tax cuts<br>Armed pilots",
        ld_topic: "Violent revolution",
        policy_topic: "Education",
        ndt_topic: "Sanctions",
      },
    ] satisfies TopicType[];
    expect(getYearTopic(2010, 2, legacy)).toBe("Bush tax cuts<br>Armed pilots");
    expect(getYearTopic(2010, 3, legacy)).toBe("Violent revolution");
  });

  it("returns undefined for unknown years, styles or missing data", () => {
    expect(getYearTopic(1999, 1, topics)).toBeUndefined();
    expect(getYearTopic(2024, 99, topics)).toBeUndefined();
    expect(getYearTopic(2024, 1, undefined)).toBeUndefined();
    expect(getYearTopic(0, 1, topics)).toBeUndefined();
  });
});

describe("badge color maps", () => {
  it("covers all four debate styles", () => {
    for (const style of [1, 2, 3, 4]) {
      expect(STYLE_COLORS[style], `style ${style}`).toBeTruthy();
      expect(TOURNAMENT_COLORS[style], `style ${style}`).toBeTruthy();
    }
  });
});

describe("formatVideoDate", () => {
  it("formats a full date and a bare month", () => {
    // Parsed as UTC midnight, so assert on the parts rather than a locale
    // string that shifts with the runner's timezone.
    expect(formatVideoDate("2026-03-14T12:00:00Z")).toContain("2026");
    expect(formatVideoDate("2026-03-14T12:00:00Z")).toContain("Mar");
    expect(formatVideoDate("2026-03-14T12:00:00Z")).toContain("14");
    expect(formatVideoDate("2026-03-14T12:00:00Z", "month")).toBe("Mar");
  });

  it("returns the fallback for a date that does not parse", () => {
    // The grid renders one of these per row; an unparseable date has to read
    // as missing rather than as the literal "Invalid Date".
    expect(formatVideoDate("not a date")).toBe("");
    expect(formatVideoDate("", "full", "—")).toBe("—");
  });
});

describe("formatElimBadgeLabel", () => {
  it.each([
    ["Semis", "Top 4 Semis"],
    ["Quarters", "Top 8 Quarters"],
    ["Octas", "Top 16 Octos"],
    ["Doubles", "Top 32 Doubles"],
    ["Triples", "Top 64 Triples"],
    ["Final", "Final"],
    ["R3", "R3"],
  ])("%s -> %s", (input, expected) => {
    expect(formatElimBadgeLabel(input)).toBe(expected);
  });

  it("keeps the badge colour of the underlying round", () => {
    expect(getRoundBadgeColor(formatElimBadgeLabel("Doubles"))).toBe(getRoundBadgeColor("Doubles"));
  });
});

describe("splitElimBadgeLabel", () => {
  it.each([
    ["Semis", "Top 4", "Semis"],
    ["Quarters", "Top 8", "Quarters"],
    ["Octas", "Top 16", "Octos"],
    ["Doubles", "Top 32", "Doubles"],
  ])("%s stacks %s over %s", (input, top, name) => {
    expect(splitElimBadgeLabel(input)).toEqual({ top, name });
  });

  it("leaves finals and prelims on one row", () => {
    expect(splitElimBadgeLabel("Final")).toEqual({ top: null, name: "Final" });
    expect(splitElimBadgeLabel("R3")).toEqual({ top: null, name: "R3" });
  });
});

describe("getMonthBadgeColor", () => {
  it("gives every month its own color", () => {
    expect(new Set(MONTH_BADGE_COLORS).size).toBe(12)
  })

  it("picks the color by the upload month", () => {
    expect(getMonthBadgeColor("2026-11-14T12:00:00")).toBe(MONTH_BADGE_COLORS[10])
    expect(getMonthBadgeColor("2026-01-05T12:00:00")).toBe(MONTH_BADGE_COLORS[0])
  })

  it("returns undefined for an unparseable date", () => {
    expect(getMonthBadgeColor("not a date")).toBeUndefined()
  })
})
