/** @vitest-environment jsdom */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("../../../src/lib/hooks/useSession", () => ({ useSession: () => ({ user: null }) }));

import { ResearchHub, RESEARCH_WORKSPACE_SECTIONS } from "../../../src/components/research/ResearchHub";
import { cleanup, installDomShims, mount } from "../../helpers/dom";

beforeAll(() => installDomShims());
beforeEach(() => {
  localStorage.clear();
  window.history.replaceState({}, "", "/research");
});
afterEach(() => cleanup());

// Regression: ResearchHub referenced RESEARCH_SECTIONS / PREP_SECTIONS without
// importing them after the Prep Workspace merge, so /research threw
// "ReferenceError: RESEARCH_SECTIONS is not defined" on load. This renders the
// real section tables and panel components (no per-panel stubs) for every tab.
describe("Research Workspace renders without ReferenceErrors", () => {
  it("renders with the real tab tables and no explicit section", () => {
    expect(() => mount(<ResearchHub />)).not.toThrow();
    expect(document.querySelectorAll("[role=tab]")).toHaveLength(RESEARCH_WORKSPACE_SECTIONS.length);
  });

  it.each(["notes", "stats"])("renders the first tab when storage remembers the removed '%s' tab", (id) => {
    localStorage.setItem("researchHubSection", id);
    expect(() => mount(<ResearchHub />)).not.toThrow();
    const selected = document.querySelector("[role=tab][aria-selected=true]");
    expect(selected?.textContent).toContain(RESEARCH_WORKSPACE_SECTIONS[0].label);
  });

  it.each(RESEARCH_WORKSPACE_SECTIONS.map((s) => [s.id, s.label] as const))("renders the %s tab (%s)", (id, label) => {
    expect(() => mount(<ResearchHub initialSection={id} />)).not.toThrow();
    const selected = document.querySelector("[role=tab][aria-selected=true]");
    expect(selected?.textContent).toContain(label);
  });
});
