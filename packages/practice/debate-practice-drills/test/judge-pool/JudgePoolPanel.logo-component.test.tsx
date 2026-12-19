/** @vitest-environment jsdom */
/**
 * @fileoverview A hire card whose tournament logo is an SVG component rather
 * than an image URL, and a listing naming a state the app no longer knows.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

vi.mock("../../src/judge-pool/tournament-logo-map", () => ({
  getTournamentLogo: (name: string) => (name === "Component Cup" ? (props: { className?: string }) => <svg data-logo="cup" className={props.className} /> : null),
  getTournamentBadge: (name: string) => (name === "Component Cup" ? "Cup" : null),
}));

import { JudgePoolPanel } from "../../src/judge-pool/ui/JudgePoolPanel";
import { bodyText, cleanup, flush, mockFetch, mount } from "../helpers/panel-dom";

const person = (id: string, name = id) => ({ id, name, imageUrl: null });

describe("JudgePoolPanel logo variants", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-12T12:00:00Z"));
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("renders a component logo with its badge, and falls back to the raw id for an unknown state", async () => {
    mockFetch([
      {
        match: /\/api\/judge-pool$/,
        respond: {
          viewer: person("me", "Me"),
          listing: { active: true, weekends: ["2026-10-17"], states: ["ZZ"], canTravel: false, formats: [], philosophy: "" },
          pool: [],
          hires: [
            {
              id: "h1",
              status: "pending",
              organizer: person("org", "Olivia"),
              judge: person("me", "Me"),
              tournamentName: "Component Cup",
              weekend: "2026-10-17",
              offer: "",
              message: "",
              createdAt: 1,
              updatedAt: 1,
            },
          ],
          paymentsConnected: false,
        },
      },
    ]);
    mount(<JudgePoolPanel />);
    await flush();
    const svg = document.querySelector('svg[data-logo="cup"]')!;
    expect(svg.getAttribute("class")).toBe("h-5 w-auto");
    expect(svg.parentElement!.textContent).toBe("Cup");
    expect(document.querySelector("li img")).toBeNull();
    expect(bodyText()).toContain("ZZ");
  });
});
