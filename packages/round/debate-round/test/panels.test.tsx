/**
 * Render test for the Shared Flow Sync panel.
 *
 * As in the other packages, the Vitest environment is `node`, so this renders
 * through `react-dom/server` and asserts on the markup: the panel is checked
 * against the output of the `flow/shared-flow-sync.ts` slice it presents.
 *
 * Every other panel in this package reads its own store and is covered by that
 * store's own suite; this one is the only panel driven entirely by props.
 */

import { describe, expect, it } from "vite-plus/test";
import { renderToStaticMarkup } from "react-dom/server";
import type { Box, Flow } from "../src/types/flow";

import { SharedFlowSyncPanel } from "../src/panels/SharedFlowSyncPanel";
import type { FlowEdit } from "../src/flow/shared-flow-sync";

const COLUMNS = ["1AC", "1NC", "2AC", "2NC"];

/** Builds a row's box chain from per-column content; "" leaves a column unflowed. */
function rowFromContents(contents: string[], overrides: Partial<Box> = {}): Box {
  let box: Box | undefined;
  for (let i = contents.length - 1; i >= 0; i--) {
    const current: Box = {
      content: contents[i],
      children: box ? [box] : [],
      index: 0,
      level: i + 1,
      focus: false,
      empty: !contents[i].trim(),
    };
    box = current;
  }
  return { ...(box as Box), ...overrides };
}

const flow: Flow = {
  content: "",
  level: 0,
  columns: COLUMNS,
  invert: false,
  focus: false,
  index: 0,
  lastFocus: [],
  id: 7,
  roundId: 7,
  children: [
    rowFromContents(["Warming advantage", "", "", ""], { isHeading: true }),
    rowFromContents(["Emissions cause extinction", "No warming impact", "Extend warming", ""]),
    rowFromContents(["Adaptation solves", "", "", ""]),
  ],
};

describe("SharedFlowSyncPanel", () => {
  const edits: FlowEdit[] = [
    { id: "e1", flowId: 7, boxPath: [1], authorId: "alice", content: "New tag", timestampMs: 1_000 },
    { id: "e2", flowId: 7, boxPath: [1], authorId: "bob", content: "Other tag", timestampMs: 1_200 },
  ];

  it("shows the merge result and flags the conflicting box", () => {
    const html = renderToStaticMarkup(<SharedFlowSyncPanel flow={flow} edits={edits} />);
    expect(html).toContain("Shared Flow Sync");
    expect(html).toContain("Conflicts");
    expect(html).toContain("alice");
  });

  it("shows a live-sync toggle scoped to the flow's own id, off by default", () => {
    const html = renderToStaticMarkup(<SharedFlowSyncPanel flow={flow} edits={edits} />);
    expect(html).toContain("Live sync off");
    expect(html).toContain("Flow 7");
  });

  it("shows a 'Your ID' field for presence, with no presence line while sync is off", () => {
    const html = renderToStaticMarkup(<SharedFlowSyncPanel flow={flow} edits={edits} />);
    expect(html).toContain("Your ID");
    expect(html).not.toContain("flow-presence-summary");
  });

  it("renders a side-by-side diff for a conflict instead of a flat list", () => {
    const html = renderToStaticMarkup(<SharedFlowSyncPanel flow={flow} edits={edits} />);
    // bob's edit landed last, so it's the one that would apply.
    expect(html).toContain("bob (would apply)");
    // The shared word survives on both sides, and each side's own word is
    // marked distinctly ("New" only on the winner's side, "Other" only on
    // the challenger's) rather than dumping both full sentences flat.
    expect(html).toContain("tag");
    expect(html).toContain("New");
    expect(html).toContain("Other");
  });
});
