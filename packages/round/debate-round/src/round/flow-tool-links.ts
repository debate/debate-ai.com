/**
 * @fileoverview Curated list of tools that act on the round workspace's
 * currently selected flow. Each has a "Generate ... for current round" action
 * reading `state/store.ts`'s `useFlowStore` (see ArgumentTreePanel /
 * DrillSetsPanel / CoachingSessionsPanel). Used by standalone tool pages for
 * sibling cross-links (`buildCrossLinks`); the former FIAT sidebar
 * "Tools for this round" dropdown was removed.
 *
 * @module round/flow-tool-links
 */

/** One entry in the round-tool cross-link list. */
export interface FlowToolLink {
  /** In-app route this tool lives at. */
  href: string;
  /** Short label shown in the menu. */
  label: string;
  /** One-line description of what the tool does with the current flow. */
  description: string;
}

/**
 * Every tool with a "Generate ... for current round" action that reads the
 * round workspace's currently selected flow directly from `useFlowStore`,
 * in display order.
 */
export const FLOW_TOOL_LINKS: FlowToolLink[] = [
  {
    href: "/outline",
    label: "Argument Tree Outline",
    description: "Generate a filterable outline of this round's flow, grouped by heading.",
  },
  {
    // The Drills tab itself, not `/practice/drills` (a 308 to this address in
    // `apps/debate-web/next.config.mjs`). `PracticeDebates.tsx` passes this
    // same string as `currentHref` to hide the tab's own entry.
    href: "/practice/debates?section=drills",
    label: "Practice Drills",
    description: "Generate quick practice drills from this round's flowed arguments.",
  },
  {
    href: "/practice/debates?section=drills#rebuttal-redos",
    label: "Rebuttal Redos",
    description: "Judged this round? Send each debater an AI-drafted redo of their last rebuttal, with your own instructions.",
  },
  {
    href: "/research?section=ai-coach",
    label: "AI Coach Mode",
    description: "Get extension, refutation, collapse, and weighing prompts for this round.",
  },
];

/**
 * Builds the "other round tools" cross-link list for one of
 * {@link FLOW_TOOL_LINKS}'s own standalone pages — every entry except the one
 * the caller is currently on. Preserves `FLOW_TOOL_LINKS`'s display order.
 *
 * @param currentHref - The href of the page rendering the cross-link list (e.g. `"/outline"`).
 */
export function buildCrossLinks(currentHref: string): FlowToolLink[] {
  return FLOW_TOOL_LINKS.filter((link) => link.href !== currentHref);
}
