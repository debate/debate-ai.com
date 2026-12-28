/**
 * @fileoverview Pins what `ToolNavTree` renders when a caller narrows it to a
 * subset of sections.
 *
 * The regression this covers: `/research/cards` used to get the whole nav — every tool
 * section and the glossary/rankings pair — stacked under its document panels.
 * The app's `AppSidebarShell` now asks for the Research section alone, and
 * the two things that have to hold for that column to be usable are that
 * nothing else renders, and that the one section shown is *open*: `/research/cards` is
 * a dock destination that no tool section lists, so following the route
 * blindly would leave a heading with no links under it.
 *
 * Static markup is enough — the question is which rows the tree renders.
 */

import { describe, it, expect, vi } from "vite-plus/test";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement, type ReactNode } from "react";

const pathname = vi.hoisted(() => ({ current: "/research/cards" }));

vi.mock("next/navigation", () => ({
  useParams: () => ({}),
  usePathname: () => pathname.current,
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("next/link", () => ({
  default: ({ href, children, className }: { href: string; children?: ReactNode; className?: string }) =>
    createElement("a", { href, className }, children),
}));

vi.mock("next/image", () => ({
  default: ({ src, alt }: { src: unknown; alt?: string }) =>
    createElement("img", { src: typeof src === "string" ? src : (src as { src: string }).src, alt }),
}));

import type { ToolNavTreeProps } from "../src/components/navigation/sidebar-nav/ToolNavTree";

const { ToolNavTree } = await import("../src/components/navigation/sidebar-nav/ToolNavTree");
const { RESEARCH_SECTION_ID, VIDEOS_SECTION_DEBATE_LINKS } = await import(
  "../src/components/navigation/sidebar-nav/sidebar-tool-sections"
);

function render(props: ToolNavTreeProps): string {
  return renderToStaticMarkup(<ToolNavTree {...props} />);
}

describe("ToolNavTree sectionIds", () => {
  it("renders only the named section's heading", () => {
    const html = render({ sectionIds: [RESEARCH_SECTION_ID] });

    expect(html).toContain("Research");
    expect(html).not.toContain('href="/practice/debates"');
    expect(html).not.toContain("Inference");
    expect(html).not.toMatch(/<h1[^>]*>Practice<\/h1>/);
  });

  it("lists Researchers above Teamwork, with no Prep Workspace and no Practice row", () => {
    const html = render({ sectionIds: [RESEARCH_SECTION_ID] });

    expect(html).not.toContain('href="/practice/versus-ai"');
    expect(html).not.toContain('href="/practice/debates"');
    expect(html).not.toContain("Prep Workspace");
    expect(html).not.toContain('href="/practice/prep"');
    expect(html).toContain('href="/research/agents"');
    expect(html).toContain('href="/research"');
    expect(html.indexOf("Researchers")).toBeGreaterThan(-1);
    expect(html.indexOf("Researchers")).toBeLessThan(html.indexOf("Teamwork"));
  });

  it("leaves out the glossary/rankings pair, which rides with Inference", () => {
    const html = render({ sectionIds: [RESEARCH_SECTION_ID] });

    expect(html).not.toContain("/dictionary");
    expect(html).not.toContain("/practice/rankings");
  });

  it("renders no Apps node in any shape", () => {
    // It was the app dock's own five icons spelled out as text directly
    // below the dock — the column saying everything twice.
    for (const html of [render({}), render({ sectionIds: [RESEARCH_SECTION_ID] })]) {
      expect(html).not.toContain(">Apps<");
      expect(html).not.toContain("All Tools");
      expect(html).not.toContain('href="/tools"');
    }
  });

  it("opens the one section shown even though the route matches another", () => {
    // `/research/cards` is an app-dock destination that no tool section lists, so
    // `sidebarSectionForPath` returns null for it. Without the fallback the
    // column would be a single collapsed heading.
    const html = render({ sectionIds: [RESEARCH_SECTION_ID] });

    // Team Research merged into the Research Workspace row, which also
    // answers for `/research/team`.
    expect(html).toContain("Teamwork");
    expect(html).toContain("Shared Cites");
  });

  it("lists My Outlines at /reason-editor but not a Debate Docs row under Research", () => {
    // My Outlines deep-links into personal files (`/reason-editor`). Debate
    // Docs used to restate the dock's Docs button under Research and was
    // removed; that label must stay gone. Routes keep their sidebars — see
    // `sidebar-routes`' `EXTRA_SIDEBAR_HREFS` and `APP_DOCK_LINKS`.
    for (const html of [render({}), render({ sectionIds: [RESEARCH_SECTION_ID] })]) {
      expect(html).toContain('href="/reason-editor"');
      expect(html).toContain(">My Outlines<");
      expect(html).not.toContain(">Debate Docs<");
      expect(html).not.toContain(">Reason Editor<");
    }
  });

  it("still renders every section when no sections are named", () => {
    const html = render({});

    expect(html).toContain("Research");
    expect(html).not.toContain("Inference");
    expect(html).not.toContain('href="/practice/debates"');
  });

  it("does not render Debates; those links live under VideoSidebarTree", () => {
    const html = render({});
    expect(html).not.toMatch(/<h1[^>]*>Debate<\/h1>/);
    expect(html).not.toContain("/rank");
    expect(html).not.toContain("/practice/predictions");
    expect(VIDEOS_SECTION_DEBATE_LINKS.map((link) => link.href)).toEqual([
      "/debate",
      "/flow2",
      "/practice/debates",
      "/tournament",
      "/rank",
    ]);
  });

  it("ignores an id no section carries rather than throwing", () => {
    const html = render({ sectionIds: [RESEARCH_SECTION_ID, "no-such-section"] });

    expect(html).toContain("Research");
    expect(html).not.toContain('href="/practice/debates"');
  });
});

describe("SIDEBAR_TOOL_SECTIONS", () => {
  it("is Research alone; Debates merged into the Debates section", async () => {
    const { SIDEBAR_TOOL_SECTIONS } = await import(
      "../src/components/navigation/sidebar-nav/sidebar-tool-sections"
    );
    expect(SIDEBAR_TOOL_SECTIONS.map((section) => section.title)).toEqual([
      "Research",
    ]);
    // Every link appears in exactly one section.
    const hrefs = SIDEBAR_TOOL_SECTIONS.flatMap((section) => section.tools.map((tool) => tool.href));
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });
});

describe("Rankings", () => {
  it("is a Videos debate link, and nowhere else", async () => {
    const { SIDEBAR_TOOL_SECTIONS, VIDEOS_SECTION_DEBATE_LINKS, LEARNING_LINKS } = await import(
      "../src/components/navigation/sidebar-nav/sidebar-tool-sections"
    );
    expect(VIDEOS_SECTION_DEBATE_LINKS.find((tool) => tool.href === "/rank")).toMatchObject({
      href: "/rank",
      title: "Rankings",
    });
    for (const section of SIDEBAR_TOOL_SECTIONS) {
      expect(section.tools.some((tool) => tool.href === "/rank")).toBe(false);
    }
    expect(LEARNING_LINKS.some((link) => link.href === "/rank")).toBe(false);
  });
});

describe("Learning links", () => {
  it("pins Lectures, Forums, then Homepage outside the tool sections, and not Introduction", async () => {
    const { SIDEBAR_TOOL_SECTIONS, LEARNING_LINKS } = await import(
      "../src/components/navigation/sidebar-nav/sidebar-tool-sections"
    );
    expect(LEARNING_LINKS.map((link) => [link.href, link.title])).toEqual([
      ["/lectures", "Lectures"],
      ["/news", "Forums"],
      ["/practice/features", "Homepage"],
    ]);
    expect(LEARNING_LINKS.some((link) => link.href === "/docs" || link.title === "Introduction")).toBe(false);
    const toolHrefs = SIDEBAR_TOOL_SECTIONS.flatMap((section) => section.tools.map((tool) => tool.href));
    expect(toolHrefs).not.toContain("/practice/rules");
    expect(toolHrefs).not.toContain("/practice/glossary");
    expect(toolHrefs).not.toContain("/practice/features");
    expect(toolHrefs).not.toContain("/lectures");
    expect(toolHrefs).not.toContain("/docs");
  });

  it("lists Formats & Rules and the Glossary as separate reference pages, not pinned rows", async () => {
    const { LEARNING_LINKS, REFERENCE_DOC_LINKS, ALL_LEARNING_LINKS } = await import(
      "../src/components/navigation/sidebar-nav/sidebar-tool-sections"
    );
    expect(REFERENCE_DOC_LINKS.map((link) => [link.href, link.title])).toEqual([
      ["/docs/debate-basics/formats-rules", "Formats & Rules"],
      ["/docs/debate-basics/glossary", "Glossary"],
    ]);
    expect(REFERENCE_DOC_LINKS[0]?.reloadDocument).toBe(true);
    expect(REFERENCE_DOC_LINKS[0]?.aliases).toEqual(["/practice/rules"]);
    expect(REFERENCE_DOC_LINKS[1]?.reloadDocument).toBe(true);
    expect(REFERENCE_DOC_LINKS[1]?.aliases).toEqual(["/practice/glossary"]);
    expect(LEARNING_LINKS.some((link) => REFERENCE_DOC_LINKS.some((ref) => ref.href === link.href))).toBe(false);
    expect(ALL_LEARNING_LINKS.map((link) => link.href)).toEqual([
      "/lectures",
      "/news",
      "/practice/features",
      "/docs/debate-basics/formats-rules",
      "/docs/debate-basics/glossary",
    ]);
  });

  it("matches Lectures and Homepage on their pages, and an exact link only on its own page", async () => {
    const { LEARNING_LINKS, REFERENCE_DOC_LINKS, matchesLearningLink } = await import(
      "../src/components/navigation/sidebar-nav/sidebar-tool-sections"
    );
    const lectures = LEARNING_LINKS[0]!;
    const news = LEARNING_LINKS[1]!;
    const home = LEARNING_LINKS[2]!;
    expect(matchesLearningLink("/news", news)).toBe(true);
    expect(matchesLearningLink("/practice/forums/t1", news)).toBe(true);
    expect(matchesLearningLink("/lectures", lectures)).toBe(true);
    expect(matchesLearningLink("/lectures/topic_lectures", lectures)).toBe(true);
    expect(matchesLearningLink("/practice/features", home)).toBe(true);
    expect(matchesLearningLink("/practice/features/extra", home)).toBe(true);
    const exact = { href: "/docs", title: "Docs", icon: home.icon, exact: true as const };
    expect(matchesLearningLink("/docs", exact)).toBe(true);
    expect(matchesLearningLink("/docs/features", exact)).toBe(false);
    expect(matchesLearningLink("/docs/debate-basics/formats-rules", REFERENCE_DOC_LINKS[0]!)).toBe(true);
    expect(matchesLearningLink("/practice/rules", REFERENCE_DOC_LINKS[0]!)).toBe(true);
    expect(matchesLearningLink("/docs/debate-basics/glossary", REFERENCE_DOC_LINKS[1]!)).toBe(true);
    expect(matchesLearningLink("/practice/glossary", REFERENCE_DOC_LINKS[1]!)).toBe(true);
    expect(matchesLearningLink("/practice/rules", REFERENCE_DOC_LINKS[1]!)).toBe(false);
  });
});

describe("the Research section", () => {
  it("lists My Outlines after Shared Cites, with coaching under Teamwork and Topics off the tree", async () => {
    const { SIDEBAR_TOOL_SECTIONS, RESEARCH_SECTION_ID, LEARNING_LINKS } = await import(
      "../src/components/navigation/sidebar-nav/sidebar-tool-sections"
    );
    const research = SIDEBAR_TOOL_SECTIONS.find((entry) => entry.id === RESEARCH_SECTION_ID);
    expect(research?.tools.map((tool) => [tool.href, tool.title])).toEqual([
      ["/reason-editor", "My Outlines"],
      ["/research/agents", "Researchers"],
      ["/research", "Teamwork"],
      ["/research/cards", "Shared Cites"],
    ]);
    expect(research?.tools.map((tool) => tool.title)).not.toContain("Coach Workspace");
    expect(research?.tools.some((tool) => tool.href === "/news")).toBe(false);
    expect(LEARNING_LINKS[1]).toMatchObject({ href: "/news", title: "Forums" });
    const prep = research?.tools.find((tool) => tool.href === "/research");
    expect(prep?.aliases).toEqual(
      expect.arrayContaining(["/coaching", "/practice/prep-notes", "/practice/predictions"]),
    );
    for (const section of SIDEBAR_TOOL_SECTIONS.filter((entry) => entry.id !== RESEARCH_SECTION_ID)) {
      expect(section.tools.some((tool) => tool.href === "/topics")).toBe(false);
    }
  });
});

describe("the former Debates rows under Videos", () => {
  it("leads with Live Debate then Flow2 then Practice then Tournaments, and is not a tool section", async () => {
    const { SIDEBAR_TOOL_SECTIONS, VIDEOS_SECTION_DEBATE_LINKS } = await import(
      "../src/components/navigation/sidebar-nav/sidebar-tool-sections"
    );
    expect(SIDEBAR_TOOL_SECTIONS.map((section) => section.id)).not.toContain("coaching");
    expect(VIDEOS_SECTION_DEBATE_LINKS[0]).toMatchObject({
      href: "/debate",
      title: "Live Debate",
    });
    expect(VIDEOS_SECTION_DEBATE_LINKS[1]).toMatchObject({
      href: "/flow2",
      title: "Flow2",
    });
    expect(VIDEOS_SECTION_DEBATE_LINKS[2]).toMatchObject({
      href: "/practice/debates",
      title: "Practice",
      aliases: [
        "/practice/challenges",
        "/practice/drills",
        "/practice/partners",
        "/practice/versus-ai",
        "/topics",
        "/practice/statistics",
        "/research/topics",
      ],
    });
    expect(VIDEOS_SECTION_DEBATE_LINKS[3]?.href).toBe("/tournament");
    const hrefs = [
      ...SIDEBAR_TOOL_SECTIONS.flatMap((entry) => entry.tools.map((tool) => tool.href)),
      ...VIDEOS_SECTION_DEBATE_LINKS.map((tool) => tool.href),
    ];
    for (const gone of ["/practice/challenges", "/practice/drills", "/practice/partners", "/practice/versus-ai"]) {
      expect(hrefs).not.toContain(gone);
    }
  });
});
