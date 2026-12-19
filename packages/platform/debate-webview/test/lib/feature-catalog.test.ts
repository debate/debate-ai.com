import { describe, expect, it } from "vite-plus/test";

import {
  APP_FEATURES,
  FEATURE_CATEGORY_DESCRIPTIONS,
  FEATURE_CATEGORY_LABELS,
  FEATURE_SUBGROUP_META,
  GITHUB_DOCS_BASE_URL,
  buildFeatureCatalogSummaryText,
  buildFeatureSections,
  featureDocUrl,
  searchFeatures,
  type FeatureCategory,
  type FeatureEntry,
} from "../../src/lib/feature-catalog";

const entry = (over: Partial<FeatureEntry> = {}): FeatureEntry => ({
  id: "a",
  title: "Alpha",
  description: "First thing",
  href: "/alpha",
  category: "evidence",
  ...over,
});

describe("APP_FEATURES", () => {
  it("gives every entry a unique id and a unique route", () => {
    const ids = APP_FEATURES.map((feature) => feature.id);
    const hrefs = APP_FEATURES.map((feature) => feature.href);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });

  it("gives every entry an in-app route, a title and a description", () => {
    for (const feature of APP_FEATURES) {
      expect(feature.href.startsWith("/")).toBe(true);
      expect(feature.title.trim().length).toBeGreaterThan(0);
      expect(feature.description.trim().length).toBeGreaterThan(0);
    }
  });

  it("no longer lists the Contacts and Notifications cards, or their routes", () => {
    const ids = APP_FEATURES.map((feature) => feature.id);
    const hrefs = APP_FEATURES.map((feature) => feature.href);
    expect(ids).not.toContain("contacts");
    expect(ids).not.toContain("notifications");
    expect(hrefs).not.toContain("/contacts");
    expect(hrefs).not.toContain("/notifications");
    expect(searchFeatures(APP_FEATURES, "handoff to you as a task")).toEqual([]);
    expect(buildFeatureSections(APP_FEATURES).find((s) => s.category === "collaboration")?.entries).toHaveLength(4);
  });

  it("files every entry under a labelled category", () => {
    for (const feature of APP_FEATURES) {
      expect(FEATURE_CATEGORY_LABELS[feature.category]).toBeTruthy();
      expect(FEATURE_CATEGORY_DESCRIPTIONS[feature.category]).toBeTruthy();
    }
  });

  it("uses every declared category at least once", () => {
    const used = new Set(APP_FEATURES.map((feature) => feature.category));
    for (const category of Object.keys(FEATURE_CATEGORY_LABELS) as FeatureCategory[]) {
      expect(used.has(category)).toBe(true);
    }
  });

  it("nests AI Judge Decision under Pre-Round Intelligence inside Practice & Coaching, not as its own category or ungrouped section", () => {
    expect(Object.keys(FEATURE_CATEGORY_LABELS)).not.toContain("intelligence");
    expect(Object.values(FEATURE_CATEGORY_LABELS)).not.toContain("Pre-Round Intelligence");
    expect(Object.values(FEATURE_CATEGORY_LABELS)).not.toContain("AI Judge Decision");
    const practice = buildFeatureSections(APP_FEATURES).find((s) => s.category === "practice")!;
    expect(practice.label).toBe("Practice & Coaching");
    expect(practice.subgroups.map((group) => group.label)).toEqual(["Pre-Round Intelligence"]);
    expect(practice.subgroups[0].description).toBe(
      "What you know about the opponent and judge before the round starts.",
    );
    expect(practice.subgroups[0].entries.map((feature) => feature.href)).toEqual(["/practice/judge-decision"]);
    expect(practice.subgroups[0].entries.map((feature) => feature.id)).toEqual(["ai-judge-decision"]);
    expect(practice.subgroups[0].entries.map((feature) => feature.title)).toEqual(["AI Judge Decision"]);
    expect(practice.entries.map((feature) => feature.id)).toContain("ai-judge-decision");
    expect(practice.ungroupedEntries.map((feature) => feature.id)).not.toContain("ai-judge-decision");
    expect(APP_FEATURES.find((feature) => feature.id === "ai-judge-decision")?.subgroup).toBe("intelligence");
  });

  it("only uses declared sub-groups", () => {
    for (const feature of APP_FEATURES) {
      if (feature.subgroup) expect(FEATURE_SUBGROUP_META[feature.subgroup]).toBeTruthy();
    }
  });

  it("points each doc reference at a markdown file", () => {
    for (const feature of APP_FEATURES) {
      if (feature.doc) expect(feature.doc.endsWith(".md")).toBe(true);
    }
  });

  // A feature with a real doc under `packages/platform/debate-help-docs/content/docs/features`
  // silently rendered no "Learn more" link anywhere `feature-catalog.ts` is read
  // (`/practice/features`, `FeaturesPanel`, News Stream's "Tool spotlight" posts) — the
  // check above only validates a `doc` that's already present, so a missing one
  // was invisible to CI. These three entries had matching doc files with no
  // `doc` field wired up; pinned individually (rather than a filename-derived
  // sweep) since a doc's filename doesn't always match its entry's `id`.
  it.each([
    ["common-argument-library", "argument-library-collections.md"],
    ["practice-debates", "online-challenges.md"],
  ])("wires %s to its doc file", (id, doc) => {
    expect(APP_FEATURES.find((feature) => feature.id === id)?.doc).toBe(doc);
  });

  it("no longer lists the Core Workspaces tab or its former entries", () => {
    expect(Object.keys(FEATURE_CATEGORY_LABELS)).not.toContain("workspaces");
    expect(Object.values(FEATURE_CATEGORY_LABELS)).not.toContain("Core Workspaces");
    for (const id of ["videos", "card-search", "debate-flow", "research-workspace", "research-agents"]) {
      expect(APP_FEATURES.find((feature) => feature.id === id)).toBeUndefined();
    }
  });

  it("lists Topic Starters under Evidence & Research and omits Team Outlines / My Outlines", () => {
    const topicStarters = APP_FEATURES.find((feature) => feature.id === "topic-starters");
    expect(topicStarters).toMatchObject({
      title: "Topic Starters",
      href: "/vcx27",
      category: "evidence",
    });
    // My Outlines is Research-sidebar only (`/reason-editor`); Reason Editor
    // already owns that route under Documents.
    expect(APP_FEATURES.find((feature) => feature.id === "team-outlines")).toBeUndefined();
    expect(APP_FEATURES.find((feature) => feature.id === "my-outline")).toBeUndefined();
    expect(APP_FEATURES.find((feature) => feature.id === "my-outlines")).toBeUndefined();
    const evidence = buildFeatureSections(APP_FEATURES).find((section) => section.category === "evidence")!;
    expect(evidence.entries[0]?.id).toBe("topic-starters");
  });
});

describe("buildFeatureSections", () => {
  it("orders sections by FEATURE_CATEGORY_LABELS and omits empty ones", () => {
    const sections = buildFeatureSections([
      entry({ id: "r", category: "recognition" }),
      entry({ id: "p", category: "practice" }),
      entry({ id: "e", category: "evidence" }),
    ]);
    expect(sections.map((section) => section.category)).toEqual([
      "evidence",
      "practice",
      "recognition",
    ]);
  });

  it("preserves entry order within a category and carries the category copy", () => {
    const sections = buildFeatureSections([
      entry({ id: "one", category: "practice" }),
      entry({ id: "two", category: "practice" }),
    ]);
    expect(sections).toHaveLength(1);
    expect(sections[0].entries.map((feature) => feature.id)).toEqual(["one", "two"]);
    expect(sections[0].label).toBe(FEATURE_CATEGORY_LABELS.practice);
    expect(sections[0].description).toBe(FEATURE_CATEGORY_DESCRIPTIONS.practice);
  });

  it("defaults to the whole catalog", () => {
    const total = buildFeatureSections().reduce((sum, section) => sum + section.entries.length, 0);
    expect(total).toBe(APP_FEATURES.length);
  });
});

describe("searchFeatures", () => {
  it("returns every entry for an empty or whitespace query", () => {
    expect(searchFeatures(APP_FEATURES, "")).toBe(APP_FEATURES);
    expect(searchFeatures(APP_FEATURES, "   ")).toBe(APP_FEATURES);
  });

  it("matches titles and descriptions case-insensitively", () => {
    const matches = searchFeatures(APP_FEATURES, "JUDGE DECISION");
    expect(matches.map((feature) => feature.id)).toContain("ai-judge-decision");
  });

  it("matches a route", () => {
    const matches = searchFeatures(APP_FEATURES, "/research/cards/streaks");
    expect(matches.map((feature) => feature.id)).toEqual(["quest-streaks"]);
  });

  it("matches jargon that only appears in tags", () => {
    // "elo" appears nowhere in Team Rankings' visible title/description copy.
    const matches = searchFeatures(APP_FEATURES, "elo");
    expect(matches.map((feature) => feature.id)).toEqual(["team-rankings"]);
  });

  it("preserves order and returns nothing for a miss", () => {
    const entries = [entry({ id: "a", title: "Flow" }), entry({ id: "b", title: "Flow log" })];
    expect(searchFeatures(entries, "flow").map((feature) => feature.id)).toEqual(["a", "b"]);
    expect(searchFeatures(entries, "critique")).toEqual([]);
  });
});

describe("featureDocUrl", () => {
  it("defaults to a same-origin, extensionless docs-site URL", () => {
    expect(featureDocUrl(entry({ doc: "task-inbox.md" }))).toBe("/docs/features/task-inbox");
  });

  it("accepts .mdx sources and still drops the extension by default", () => {
    expect(featureDocUrl(entry({ doc: "task-inbox.mdx" }))).toBe("/docs/features/task-inbox");
  });

  it("builds a GitHub blob URL, extension kept, when told to", () => {
    expect(
      featureDocUrl(entry({ doc: "task-inbox.md" }), {
        baseUrl: GITHUB_DOCS_BASE_URL,
        stripExtension: false,
      }),
    ).toBe("https://github.com/debate/debate-ai.com/blob/master/docs/features/task-inbox.md");
  });

  it("returns undefined when the entry has no doc", () => {
    expect(featureDocUrl(entry())).toBeUndefined();
  });
});

describe("buildFeatureCatalogSummaryText", () => {
  it("counts features and categories with a per-category breakdown", () => {
    const text = buildFeatureCatalogSummaryText(
      buildFeatureSections([
        entry({ id: "p", category: "practice" }),
        entry({ id: "e1", category: "evidence" }),
        entry({ id: "e2", category: "evidence" }),
      ]),
    );
    expect(text).toBe(
      "3 features across 2 categories: Evidence & Research (2), Practice & Coaching (1)",
    );
  });

  it("singularizes a lone feature in a lone category", () => {
    expect(buildFeatureCatalogSummaryText(buildFeatureSections([entry()]))).toBe(
      "1 feature across 1 category: Evidence & Research (1)",
    );
  });
});
