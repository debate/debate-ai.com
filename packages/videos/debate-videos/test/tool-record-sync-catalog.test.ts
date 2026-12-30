/**
 * @fileoverview Pins that every tool the account sync claims to cover is a
 * tool the sidebar actually links to.
 *
 * `debate-search-evidence`'s `TOOL_RECORD_COLLECTIONS` carries an `href` and a
 * `label` per collection purely so `/settings`' "Tool data" list can name the
 * tool and link to it. Nothing else reads those, so a route renamed in
 * `sidebar-tool-sections.ts` would leave that list pointing at a 404 with no
 * other symptom. This package is where the two meet: it owns the sidebar's
 * tool catalog and depends on `debate-search-evidence`.
 */

import { describe, it, expect } from "vite-plus/test";
import { TOOL_RECORD_COLLECTIONS } from "@debate-ai/research-evidence/src/account-sync/toolRecordCollections";
import {
  APP_DOCK_LINKS,
  VIDEOS_SECTION_DEBATE_LINKS,
  LEARNING_LINKS,
  SIDEBAR_TOOL_SECTIONS,
} from "../src/components/navigation/sidebar-nav/sidebar-tool-sections";

/**
 * Every destination this sidebar links to: the Tools tree's sections, plus the
 * five app-dock icons above them.
 *
 * The dock belongs in here because the video library lives there rather than
 * in the Tools tree — `/videos` is how a user reaches their favourites and
 * their hidden list, so a `/settings` row pointing at it is a working link,
 * which is the whole property this file exists to protect.
 */
const SIDEBAR_HREFS = new Set([
  ...SIDEBAR_TOOL_SECTIONS.flatMap((section) => section.tools.map((tool) => tool.href)),
  // Practice vs AI has no row of its own: it is an alias of the Practice
  // debates row, reached from that page's header link.
  "/practice/versus-ai",
  ...APP_DOCK_LINKS.map((link) => link.href),
  // The Debates tree's own rows.
  ...VIDEOS_SECTION_DEBATE_LINKS.map((link) => link.href),
  // The Learning section's pinned rows, plus `/docs`. The sidebar no longer
  // lists an Introduction row, but that page is still where the toolbar's
  // Flow chart keeps `pageFlowCharts`.
  "/docs",
  ...LEARNING_LINKS.map((link) => link.href),
  // Taken out of the Practice tree on purpose, but still routed pages that
  // show their saved work, so a synced row pointing at one is still a
  // working link.
  "/summaries",
  "/outline",
  "/annotations",
  // The Debate Editor, likewise: a real route with synced data of its
  // own, reached from the dock rather than from a section row now.
  "/reason-editor",
  // Response-Outcome Charts, taken out of every menu but still routed: its
  // saved vulnerability reports open there.
  "/coaching/outcomes",
  // AI Judge Decision, likewise: out of the Practice tree but still routed,
  // and its saved decisions open there.
  "/practice/judge-decision",
  // Research Progress and the Leaderboard, likewise: out of the sidebar trees
  // and now tabs of the Research hub, but their own pages are still routed and
  // open their saved records.
  "/coaching/progress",
  "/coaching/leaderboard",
  // Flow2, likewise: out of the Debates tree but still routed, reached from
  // the flow page's ebb Flow tools menu, and its saved rounds open there.
  "/flow2",
  // Settings itself (reached from the command palette and the account menu,
  // not a Tools row): the sound-effect level (`soundEffectLevel`) is a
  // setting, not a tool, and its picker lives on that page.
  "/settings",
]);

/**
 * The route an `href` opens, without its query. A tool mounted as a Teamwork
 * tab links to `/research?section=<tab>`; the sidebar reaches the hub, and
 * `debate-webview`'s `tool-record-tab-links.test.ts` pins the tab itself.
 */
const routeOf = (href: string): string => href.split("?")[0];

describe("synced tool collections", () => {
  it("points every collection at a destination the sidebar links to", () => {
    for (const collection of TOOL_RECORD_COLLECTIONS) {
      expect(SIDEBAR_HREFS, `${collection.key} → ${collection.href}`).toContain(routeOf(collection.href));
    }
  });

  it("covers the Practice section's saved-work tools", () => {
    const synced = new Set(TOOL_RECORD_COLLECTIONS.map((collection) => routeOf(collection.href)));

    for (const href of [
      // The Practice Round Simulator's records: its page merged into Practice vs AI.
      "/practice/versus-ai",
      // Briefings, opponent and judge profiles and prep notes: now tabs of the Research Workspace page.
      "/research",
      "/practice/judge-decision",
      "/summaries",
      "/outline",
      "/annotations",
    ]) {
      expect(synced, href).toContain(href);
    }
  });

  it("covers the Coaching section's saved-work tools", () => {
    const synced = new Set(TOOL_RECORD_COLLECTIONS.map((collection) => collection.href));

    for (const href of ["/research"]) {
      expect(synced, href).toContain(href);
    }
  });
});
