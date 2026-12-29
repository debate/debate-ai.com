/**
 * @fileoverview Pins the two halves of "the app dock stays inside the
 * sidebar": which routes host the dock in a sidebar column at all, and the
 * fact that the tools catalog is no longer one of the dock's own icons.
 */

import { describe, it, expect } from "vite-plus/test";
import {
  APP_DOCK_LINKS,
  LEARNING_LINKS,
  SIDEBAR_TOOL_SECTIONS,
  TOOLS_ROOT_HREF,
  VIDEOS_SECTION_DEBATE_LINKS,
} from "../src/components/navigation/sidebar-nav/sidebar-tool-sections";
import {
  TOOL_SIDEBAR_HREFS,
  matchesToolSidebarHref,
  ownsItsLayout,
  hostsOwnSidebarDock,
  hasEmbeddedDock,
  isGenericToolSidebarRoute,
  isTopicStarterDocsPath,
  isVideoLibraryPath,
} from "../src/components/navigation/sidebar-nav/sidebar-routes";

describe("APP_DOCK_LINKS", () => {
  it("no longer carries the tools catalog", () => {
    // The dock is held to four destinations so its sidebar-hosted instance
    // fits inside the 244px column; tools moved to the nav tree and the
    // dock's Settings menu.
    expect(APP_DOCK_LINKS.map((link) => link.href)).not.toContain(TOOLS_ROOT_HREF);
    expect(APP_DOCK_LINKS).toHaveLength(4);
  });

  it("still reaches the tools catalog through the sidebar", () => {
    expect(TOOLS_ROOT_HREF).toBe("/tools");
    expect(TOOL_SIDEBAR_HREFS.has(TOOLS_ROOT_HREF)).toBe(true);
    expect(isGenericToolSidebarRoute(TOOLS_ROOT_HREF)).toBe(true);
  });

  it("lists no duplicate destinations", () => {
    const hrefs = APP_DOCK_LINKS.map((link) => link.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });
});

describe("matchesToolSidebarHref", () => {
  it("matches every destination the tree links to", () => {
    for (const section of SIDEBAR_TOOL_SECTIONS) {
      expect(matchesToolSidebarHref(section.href)).toBe(true);
      for (const tool of section.tools) {
        expect(matchesToolSidebarHref(tool.href)).toBe(true);
      }
    }
    for (const link of APP_DOCK_LINKS) {
      expect(matchesToolSidebarHref(link.href)).toBe(true);
    }
  });

  it("matches routes nested under a destination", () => {
    // These are why matching is prefix-based: exact-match-only left each of
    // them with the fixed top-left dock floating over the page instead of a
    // dock inside a sidebar.
    expect(matchesToolSidebarHref("/research/cards/awards")).toBe(true);
    expect(matchesToolSidebarHref("/coaching/leaderboard/alice")).toBe(true);
    expect(matchesToolSidebarHref("/research/docs/some-document")).toBe(true);
    expect(matchesToolSidebarHref("/reason-editor/42")).toBe(true);
    expect(matchesToolSidebarHref("/teams/greenhill-ab")).toBe(true);
    expect(matchesToolSidebarHref("/schools/greenhill")).toBe(true);
    expect(matchesToolSidebarHref("/legal/privacy")).toBe(true);
    expect(matchesToolSidebarHref("/legal/terms")).toBe(true);
  });

  it("matches a team's @handle profile page", () => {
    expect(matchesToolSidebarHref("/@greenhill-ab")).toBe(true);
    expect(matchesToolSidebarHref("/@harker-ll")).toBe(true);
  });

  it("does not match a sibling route that merely shares a prefix", () => {
    expect(matchesToolSidebarHref("/docs")).toBe(false);
    expect(matchesToolSidebarHref("/cardsy")).toBe(false);
    expect(matchesToolSidebarHref("/teamsy")).toBe(false);
    expect(matchesToolSidebarHref("/login")).toBe(false);
  });

  it("matches the homepage, but nothing below it through that entry", () => {
    // `/` is an exact-match entry, not a prefix one: the nested-route check
    // compares against `${href}/`, which for `/` would be `//`. So the homepage
    // is covered and every other route still has to be named by a longer entry.
    expect(matchesToolSidebarHref("/")).toBe(true);
    expect(TOOL_SIDEBAR_HREFS.has("/")).toBe(true);
  });
});

describe("hasEmbeddedDock / isGenericToolSidebarRoute", () => {
  it("treats every /videos route as already having its own sidebar dock", () => {
    expect(hasEmbeddedDock("/videos")).toBe(true);
    expect(hasEmbeddedDock("/lectures")).toBe(true);
    // `/videos` renders its own sidebar, so the generic shell must not add a
    // second one.
    expect(isGenericToolSidebarRoute("/videos")).toBe(false);
    expect(isGenericToolSidebarRoute("/lectures")).toBe(false);
  });

  it("reports a sidebar-hosted dock on Debate Editor route", () => {
    for (const route of ["/reason-editor", "/reason-editor/7"]) {
      expect(hasEmbeddedDock(route)).toBe(true);
      expect(isGenericToolSidebarRoute(route)).toBe(true);
    }
  });

  it("falls back to the fixed dock only off the sidebar routes", () => {
    // `/practice/features` and `/legal/privacy` used to be in this list. They are
    // sidebar routes now — see "the features catalog" and "the terms of
    // service page" below, and "the homepage" for `/`.
    for (const route of ["/login", "/contacts"]) {
      expect(hasEmbeddedDock(route)).toBe(false);
      expect(isGenericToolSidebarRoute(route)).toBe(false);
    }
  });

  it("tolerates a missing pathname", () => {
    expect(hasEmbeddedDock(null)).toBe(false);
    expect(hasEmbeddedDock(undefined)).toBe(false);
    expect(hasEmbeddedDock("")).toBe(false);
    expect(isGenericToolSidebarRoute(null)).toBe(false);
  });
});

describe("the features catalog", () => {
  it("is a sidebar route, so it opens inside the app rather than as a bare page", () => {
    expect(TOOL_SIDEBAR_HREFS.has("/practice/features")).toBe(true);
    expect(isGenericToolSidebarRoute("/practice/features")).toBe(true);
    // …and the dock's own floating instance stays hidden, since the sidebar
    // it is wrapped in already hosts one.
    expect(hasEmbeddedDock("/practice/features")).toBe(true);
  });

  it("leaves Formats & Rules and Glossary as docs chrome, not tool-sidebar routes", () => {
    expect(TOOL_SIDEBAR_HREFS.has("/practice/glossary")).toBe(false);
    expect(TOOL_SIDEBAR_HREFS.has("/docs/debate-basics/glossary")).toBe(false);
    expect(isGenericToolSidebarRoute("/docs/debate-basics/glossary")).toBe(false);
    expect(hasEmbeddedDock("/docs/debate-basics/glossary")).toBe(false);
    expect(TOOL_SIDEBAR_HREFS.has("/practice/rules")).toBe(false);
    expect(TOOL_SIDEBAR_HREFS.has("/docs/debate-basics/formats-rules")).toBe(false);
    expect(isGenericToolSidebarRoute("/docs/debate-basics/formats-rules")).toBe(false);
  });

  it("is the homepage too, so the site's front door is not its one bare page", () => {
    // `app/page.tsx` re-exports this same page, so `/` renders the catalog.
    expect(isGenericToolSidebarRoute("/")).toBe(true);
    expect(hasEmbeddedDock("/")).toBe(true);
  });
});

describe("team and school profile pages", () => {
  it("are sidebar routes, so opening one from the rankings table keeps the nav", () => {
    for (const root of ["/teams", "/schools"]) {
      expect(TOOL_SIDEBAR_HREFS.has(root)).toBe(true);
      expect(isGenericToolSidebarRoute(root)).toBe(true);
      expect(hasEmbeddedDock(root)).toBe(true);
    }
    expect(isGenericToolSidebarRoute("/teams/greenhill-ab")).toBe(true);
    expect(isGenericToolSidebarRoute("/schools/greenhill")).toBe(true);
    expect(isGenericToolSidebarRoute("/@greenhill-ab")).toBe(true);
    expect(hasEmbeddedDock("/@harker-ll")).toBe(true);
  });
});

describe("the terms of service and privacy policy pages", () => {
  it("are sidebar routes, so they open inside the app rather than as bare pages", () => {
    expect(TOOL_SIDEBAR_HREFS.has("/legal")).toBe(true);
    for (const route of ["/legal/terms", "/legal/privacy"]) {
      expect(isGenericToolSidebarRoute(route)).toBe(true);
      expect(hasEmbeddedDock(route)).toBe(true);
    }
  });
});

describe("the admin dashboard", () => {
  it("is a sidebar route, so it gets the app dock and scrolls like the rest of the app", () => {
    expect(TOOL_SIDEBAR_HREFS.has("/admin")).toBe(true);
    expect(isGenericToolSidebarRoute("/admin")).toBe(true);
    expect(hasEmbeddedDock("/admin")).toBe(true);
  });
});

describe("the settings page", () => {
  it("gets the generic sidebar, so the account row at its foot stays on screen", () => {
    expect(TOOL_SIDEBAR_HREFS.has("/settings")).toBe(true);
    expect(isGenericToolSidebarRoute("/settings")).toBe(true);
    expect(ownsItsLayout("/settings")).toBe(false);
    expect(hasEmbeddedDock("/settings")).toBe(true);
  });

  it("covers the settings routes nested under it", () => {
    for (const route of ["/settings/research", "/settings/research/models", "/settings/preferences"]) {
      expect(isGenericToolSidebarRoute(route)).toBe(true);
    }
  });
});

describe("Forums (/news)", () => {
  it("is a sidebar route, and so is the old forums address its threads still live under", () => {
    expect(TOOL_SIDEBAR_HREFS.has("/news")).toBe(true);
    expect(TOOL_SIDEBAR_HREFS.has("/practice/forums")).toBe(true);
    expect(isGenericToolSidebarRoute("/news")).toBe(true);
    // A thread page is a detail route under an already-listed parent, matched
    // by prefix — the same way `/doc/<document>` and `/teams/<team>` are.
    expect(isGenericToolSidebarRoute("/practice/forums/3f2504e0-4f89-41d3-9a0c-0305e82c3301")).toBe(true);
    expect(hasEmbeddedDock("/news")).toBe(true);
  });

  it("lists Forums second in the Learning pinned rows (after Lectures), with the forums alias folded into it", () => {
    const tools = SIDEBAR_TOOL_SECTIONS.flatMap((section) => section.tools);
    const row = LEARNING_LINKS.find((tool) => tool.href === "/news");

    expect(LEARNING_LINKS[1]).toMatchObject({ href: "/news", title: "Forums" });
    expect(row?.aliases).toContain("/practice/forums");
    expect(tools.some((tool) => tool.href === "/news")).toBe(false);
    expect(tools.filter((tool) => tool.href === "/practice/forums")).toHaveLength(0);
    expect(VIDEOS_SECTION_DEBATE_LINKS.some((tool) => tool.href === "/news")).toBe(false);
  });
});

describe("Tournaments and Tabroom", () => {
  it("keep the app's own Tournaments row but drop the framed Tabroom row", () => {
    const hrefs = VIDEOS_SECTION_DEBATE_LINKS.map((tool) => tool.href);

    expect(hrefs).toContain("/tournament");
    expect(hrefs).not.toContain("/practice/tabroom");
  });

  it("list Live Debate above Practice above Tournaments among the Videos debate rows, and only there", () => {
    expect(VIDEOS_SECTION_DEBATE_LINKS[0]).toMatchObject({
      href: "/debate",
      title: "Live Debate",
    });
    expect(VIDEOS_SECTION_DEBATE_LINKS[1]).toMatchObject({
      href: "/practice/debates",
      title: "Practice",
    });
    expect(VIDEOS_SECTION_DEBATE_LINKS[2]?.href).toBe("/tournament");
    expect(VIDEOS_SECTION_DEBATE_LINKS[3]?.href).toBe("/rank");
    expect(VIDEOS_SECTION_DEBATE_LINKS.some((tool) => tool.href === "/flow2")).toBe(false);
    for (const section of SIDEBAR_TOOL_SECTIONS) {
      expect(section.tools.some((tool) => tool.href === "/tournament")).toBe(false);
      expect(section.tools.some((tool) => tool.href === "/debate")).toBe(false);
      expect(section.tools.some((tool) => tool.href === "/flow2")).toBe(false);
    }
  });
});

describe("the REASON research workspace", () => {
  it("is still a sidebar destination, though no longer a Research row", () => {
    // It lost its "Debate Docs" row in favour of the dock's own Research button,
    // which is the same route — so the sidebar still has to know about it.
    expect(TOOL_SIDEBAR_HREFS.has("/research/docs")).toBe(true);
    expect(matchesToolSidebarHref("/research/docs")).toBe(true);
    expect(matchesToolSidebarHref("/research/docs/cp-answer-to-states")).toBe(true);
  });

  it("hosts the app dock in its own sidebar, itself and every document beneath it", () => {
    expect(hostsOwnSidebarDock("/doc")).toBe(true);
    expect(hostsOwnSidebarDock("/doc/cp-answer-to-states")).toBe(true);
    // `/docs` is the help site, not the workspace.
    expect(hostsOwnSidebarDock("/docs")).toBe(false);
    expect(hostsOwnSidebarDock(null)).toBe(false);
    expect(ownsItsLayout("/doc")).toBe(true);
  });

  it("is not wrapped in the generic sidebar: its own sidebar is the only one", () => {
    expect(isGenericToolSidebarRoute("/doc")).toBe(false);
    expect(isGenericToolSidebarRoute("/doc/cp-answer-to-states")).toBe(false);
    // The dock is on screen inside that sidebar, so the floating one stays hidden.
    expect(hasEmbeddedDock("/doc")).toBe(true);
    expect(hasEmbeddedDock("/doc/cp-answer-to-states")).toBe(true);
  });
});

describe("the flow workspace", () => {
  it("is still a tree destination, so the sidebar keeps linking to it", () => {
    expect(TOOL_SIDEBAR_HREFS.has("/debate")).toBe(true);
    expect(matchesToolSidebarHref("/debate")).toBe(true);
    expect(matchesToolSidebarHref("/debate/glenbrooks")).toBe(true);
  });

  it("owns its layout, itself and every round beneath it", () => {
    expect(ownsItsLayout("/debate")).toBe(true);
    expect(ownsItsLayout("/debate/glenbrooks")).toBe(true);
    // A sibling that merely shares the prefix is not the workspace.
    expect(ownsItsLayout("/debates")).toBe(false);
    expect(ownsItsLayout("/research/cards")).toBe(false);
    expect(ownsItsLayout(null)).toBe(false);
  });

  it("is not wrapped in the generic sidebar, which would be a second nav column", () => {
    expect(isGenericToolSidebarRoute("/debate")).toBe(false);
    expect(isGenericToolSidebarRoute("/debate/glenbrooks")).toBe(false);
  });

  it("keeps the dock as the floating instance, since it hosts no sidebar one", () => {
    expect(hasEmbeddedDock("/debate")).toBe(false);
    expect(hasEmbeddedDock("/debate/glenbrooks")).toBe(false);
  });
});

describe("video library routes and the category-path redirects", () => {
  it("never redirects a round-video slug the page still serves under /videos", async () => {
    const { SLUG_MAP } = await import("../src/panels/lectureRouteConfig");
    const { canonicalCategoryPathname } = await import(
      "@debate-ai/research-evidence/src/routes/category-paths"
    );
    const moved = new Set(["dictionary", "rankings", "statistics", "stats", "lectures", "toppicks"]);
    for (const slug of Object.keys(SLUG_MAP)) {
      if (moved.has(slug)) continue;
      expect(canonicalCategoryPathname(`/videos/${slug}`), slug).toBeNull();
    }
  });

  it("keeps the round collections (ACC) under /videos and moves their old lecture address there", async () => {
    const { ROUND_COLLECTION_KEYS, isRoundCollection, lectureCategoryHref } = await import(
      "../src/panels/lectureRouteConfig"
    );
    const { canonicalCategoryPathname } = await import(
      "@debate-ai/research-evidence/src/routes/category-paths"
    );
    for (const key of ROUND_COLLECTION_KEYS) {
      expect(canonicalCategoryPathname(`/videos/${key}`), key).toBeNull();
      expect(canonicalCategoryPathname(`/lectures/${key}`), key).toBe(`/videos/${key}`);
      expect(lectureCategoryHref(key)).toBe(`/videos/${key}`);
    }
    expect(isRoundCollection("ACC")).toBe(true);
    expect(isRoundCollection("wsd")).toBe(false);
    expect(canonicalCategoryPathname("/videos/wsd")).toBe("/lectures/wsd");
  });

  it("keeps Mock Trial rounds under /videos and lectures under /lectures", async () => {
    const { lectureCategoryHref } = await import("../src/panels/lectureRouteConfig");
    const { canonicalCategoryPathname } = await import(
      "@debate-ai/research-evidence/src/routes/category-paths"
    );
    expect(canonicalCategoryPathname("/videos/mock_trial")).toBeNull();
    expect(canonicalCategoryPathname("/lectures/mock_trial")).toBeNull();
    expect(lectureCategoryHref("mock_trial")).toBe("/lectures/mock_trial");
  });

  it("keeps Extemp rounds under /videos/extemp and Extemp lectures under /lectures/extemporaneous", async () => {
    const { lectureCategoryHref } = await import("../src/panels/lectureRouteConfig");
    const { canonicalCategoryPathname } = await import(
      "@debate-ai/research-evidence/src/routes/category-paths"
    );
    expect(canonicalCategoryPathname("/videos/extemp")).toBeNull();
    expect(canonicalCategoryPathname("/videos/extemp_rounds")).toBeNull();
    expect(canonicalCategoryPathname("/lectures/extemporaneous")).toBeNull();
    expect(lectureCategoryHref("extemporaneous")).toBe("/lectures/extemporaneous");
  });

  it("keeps Parli rounds under /videos and lectures under /lectures", async () => {
    const { isRoundCollection, lectureCategoryHref } = await import("../src/panels/lectureRouteConfig");
    const { canonicalCategoryPathname } = await import(
      "@debate-ai/research-evidence/src/routes/category-paths"
    );
    expect(canonicalCategoryPathname("/videos/parli")).toBeNull();
    expect(canonicalCategoryPathname("/lectures/parli")).toBeNull();
    expect(isRoundCollection("parli")).toBe(false);
    expect(lectureCategoryHref("parli")).toBe("/lectures/parli");
  });
});

describe("the REASON docs workspace", () => {
  it("draws its own sidebar, so the app's collapses there instead of sitting beside it", () => {
    for (const path of ["/research/docs", "/research/docs/market-analysis"]) {
      expect(ownsItsLayout(path)).toBe(true);
      expect(hostsOwnSidebarDock(path)).toBe(true);
      expect(hasEmbeddedDock(path)).toBe(true);
      expect(isGenericToolSidebarRoute(path)).toBe(false);
    }
    expect(ownsItsLayout("/research/cards")).toBe(false);
  });
});

describe("Researchers and Teamwork", () => {
  const research = SIDEBAR_TOOL_SECTIONS.find((section) => section.id === "research");

  it("lists Researchers directly above Teamwork, and no Prep Workspace", () => {
    const hrefs = research?.tools.map((tool) => tool.href) ?? [];
    expect(hrefs.indexOf("/research/agents")).toBeGreaterThanOrEqual(0);
    expect(hrefs.indexOf("/research")).toBe(hrefs.indexOf("/research/agents") + 1);
    expect(research?.tools.find((tool) => tool.href === "/research/agents")?.title).toBe("Researchers");
    expect(research?.tools.find((tool) => tool.href === "/research")?.title).toBe("Teamwork");
    expect(research?.tools.map((tool) => tool.title)).not.toContain("Prep Workspace");
    expect(hrefs).not.toContain("/practice/prep");
  });

  it("lists My Outlines first so the rail sits it below Rank, and omits Topic Starters", () => {
    const hrefs = research?.tools.map((tool) => tool.href) ?? [];
    expect(hrefs.indexOf("/reason-editor")).toBe(0);
    expect(hrefs).not.toContain("/vcx27");
    expect(research?.tools.map((tool) => tool.title)).not.toContain("Topic Starters");
    expect(research?.tools.find((tool) => tool.href === "/reason-editor")?.title).toBe("My Outlines");
  });

  it("keeps the old prep, coaching, and Outlines Market addresses under the Teamwork row", () => {
    const row = research?.tools.find((tool) => tool.href === "/research");
    for (const alias of [
      "/research/market",
      "/practice/prep",
      "/practice/briefings",
      "/practice/strategy",
      "/practice/opponents",
      "/practice/judges",
      "/practice/prep-notes",
      "/coaching",
      "/practice/predictions",
    ]) {
      expect(row?.aliases, alias).toContain(alias);
    }
  });

  it("files the old Prep Notes and Coaching addresses under Teamwork", () => {
    const tools = SIDEBAR_TOOL_SECTIONS.flatMap((section) => section.tools);
    const prep = tools.find((tool) => tool.href === "/research");
    expect(prep?.aliases).toEqual(
      expect.arrayContaining(["/practice/prep-notes", "/coaching", "/practice/predictions"]),
    );
    expect(tools.some((tool) => tool.href === "/coaching")).toBe(false);
  });

  it("opens the agents inside the main sidebar layout, not the docs workspace's own", () => {
    expect(matchesToolSidebarHref("/research/agents")).toBe(true);
    expect(isGenericToolSidebarRoute("/research/agents")).toBe(true);
    expect(ownsItsLayout("/research/agents")).toBe(false);
    expect(hostsOwnSidebarDock("/research/agents")).toBe(false);
  });
});

describe("a round's short /<topic code>/… address", () => {
  const round = "/cpd27/shirley/octofinals/kansas-ss-harvard-ab/1nc/llm";

  it("is a video library page, with the library's sidebar", () => {
    expect(isVideoLibraryPath(round)).toBe(true);
    expect(isVideoLibraryPath("/vcx27/shirley/octofinals/kansas-ss-harvard-ab")).toBe(true);
    expect(isGenericToolSidebarRoute(round)).toBe(false);
  });

  it("is not a Topic Starter, though the code is shared with them", () => {
    expect(isTopicStarterDocsPath("/vcx27/shirley/octofinals/kansas-ss-harvard-ab")).toBe(false);
    expect(isTopicStarterDocsPath("/vcx27/aff/aff-k/k-aff-answers")).toBe(true);
    expect(isVideoLibraryPath("/vcx27/aff/aff-k/k-aff-answers")).toBe(false);
    expect(isVideoLibraryPath("/vcx27")).toBe(false);
  });
});

describe("former Debates rows under Debates", () => {
  it("has one Practice row, with Practice vs AI folded into it", () => {
    const hrefs = VIDEOS_SECTION_DEBATE_LINKS.map((tool) => tool.href);
    const row = VIDEOS_SECTION_DEBATE_LINKS.find((tool) => tool.href === "/practice/debates");
    expect(row?.title).toBe("Practice");
    expect(row?.aliases).toContain("/practice/versus-ai");
    expect(hrefs).not.toContain("/practice/versus-ai");
    expect(matchesToolSidebarHref("/practice/versus-ai")).toBe(true);
  });

  it("opens Topics from Practice, not as its own sidebar row, and keeps its old addresses as aliases", () => {
    // Topics used to be a Research icon. It is a Practice Debates tab now;
    // `/topics` still renders, and the Practice row lights up there.
    expect(VIDEOS_SECTION_DEBATE_LINKS.some((tool) => tool.title === "Topics")).toBe(false);
    const practice = VIDEOS_SECTION_DEBATE_LINKS.find((tool) => tool.href === "/practice/debates");
    expect(practice?.aliases).toEqual(
      expect.arrayContaining(["/topics", "/practice/statistics", "/research/topics"]),
    );
    const research = SIDEBAR_TOOL_SECTIONS.find((section) => section.id === "research");
    expect(research?.tools.some((tool) => tool.title === "Topics")).toBe(false);
    expect(research?.tools.some((tool) => tool.href === "/topics")).toBe(false);
    expect(matchesToolSidebarHref("/topics")).toBe(true);
    expect(matchesToolSidebarHref("/practice/statistics")).toBe(true);
  });

  it("carries the former Inference links without Prediction Markets, and no Inference or Debates section remains", () => {
    expect(VIDEOS_SECTION_DEBATE_LINKS.map((tool) => [tool.title, tool.href])).toEqual(
      expect.arrayContaining([["Rankings", "/rank"]]),
    );
    expect(VIDEOS_SECTION_DEBATE_LINKS.map((tool) => tool.href)).not.toContain("/topics");
    expect(VIDEOS_SECTION_DEBATE_LINKS.map((tool) => tool.href)).not.toContain("/practice/predictions");
    const research = SIDEBAR_TOOL_SECTIONS.find((section) => section.id === "research");
    expect(research?.tools.some((tool) => tool.href === "/topics")).toBe(false);
    expect(
      VIDEOS_SECTION_DEBATE_LINKS.find((tool) => tool.href === "/practice/debates")?.aliases,
    ).toContain("/topics");
    const prep = research?.tools.find((tool) => tool.href === "/research");
    expect(prep?.aliases).toContain("/practice/predictions");
    expect(SIDEBAR_TOOL_SECTIONS.map((section) => section.id)).not.toContain("insights");
    expect(SIDEBAR_TOOL_SECTIONS.map((section) => section.id)).not.toContain("coaching");
  });

  it("keeps Practice debates out of the dock and in the Debates sidebar", () => {
    expect(APP_DOCK_LINKS.map((link) => link.href)).not.toContain("/practice/debates");
    expect(APP_DOCK_LINKS.map((link) => link.href)).not.toContain("/practice/versus-ai");
    expect(VIDEOS_SECTION_DEBATE_LINKS.find((link) => link.href === "/practice/debates")?.title).toBe(
      "Practice",
    );
  });
});
