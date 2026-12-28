/** @vitest-environment jsdom */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({ search: new URLSearchParams() }));

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/research",
  useSearchParams: () => mocks.search,
  useRouter: () => ({ replace: vi.fn() }),
}));
vi.mock("../../../src/lib/hooks/useSession", () => ({ useSession: () => ({ user: null }) }));

import { ResearchHub, RESEARCH_WORKSPACE_SECTIONS } from "../../../src/components/research/ResearchHub";
import { cleanup, installDomShims, mount } from "../../helpers/dom";

beforeAll(() => installDomShims());
beforeEach(() => {
  localStorage.clear();
  mocks.search = new URLSearchParams();
  window.history.replaceState({}, "", "/research");
});
afterEach(() => cleanup());

// Regression: ResearchHub referenced RESEARCH_SECTIONS / PREP_SECTIONS without
// importing them after the Prep Workspace merge, so /research threw
// "ReferenceError: RESEARCH_SECTIONS is not defined" on load. This renders the
// real section tables and panel components (no per-panel stubs) for every section.
describe("Research Workspace renders without ReferenceErrors", () => {
  it("renders with the real section tables and no explicit section", () => {
    expect(() => mount(<ResearchHub />)).not.toThrow();
    // Section nav is the sidebar list (mobile in-page + AppSidebarShell on desktop).
    expect(document.querySelectorAll("[role=tab]")).toHaveLength(0);
    expect(document.querySelector("[data-teamwork-sidebar]")).toBeTruthy();
    expect(document.body.textContent).toContain(RESEARCH_WORKSPACE_SECTIONS[0].label);
    // Intro chrome is gone — description lived only on HubSectionIntro.
    expect(document.body.textContent).not.toContain(RESEARCH_WORKSPACE_SECTIONS[0].description);
  });

  it.each(["notes", "stats", "practice"])("renders the first section when storage remembers the removed '%s' section", (id) => {
    localStorage.setItem("researchHubSection", id);
    expect(() => mount(<ResearchHub />)).not.toThrow();
    expect(document.body.textContent).toContain(RESEARCH_WORKSPACE_SECTIONS[0].label);
    expect(document.body.textContent).not.toContain(RESEARCH_WORKSPACE_SECTIONS[0].description);
  });

  it.each(RESEARCH_WORKSPACE_SECTIONS.map((s) => [s.id, s.label] as const))("renders the %s section (%s)", (id, label) => {
    mocks.search = new URLSearchParams({ section: id });
    expect(() => mount(<ResearchHub initialSection={id} />)).not.toThrow();
    expect(document.body.textContent).toContain(label);
    expect(document.querySelector(`[data-teamwork-section="${id}"]`)?.getAttribute("aria-current")).toBe("page");
  });
});
