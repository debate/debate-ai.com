// @vitest-environment jsdom
/**
 * @fileoverview Clicking a watch-page tournament name offers View tournament
 * bracket, which loads the matched tournament's elimination rounds.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";
import { createElement, act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { TournamentBracketControl } from "../src/components/videos/watch/TournamentBracketControl";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

let container: HTMLDivElement;
let root: Root;

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

function mount(node: React.ReactNode) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(node));
}

describe("TournamentBracketControl", () => {
  it("opens a menu with View tournament bracket and loads the rounds", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            status: "matched",
            message: "Matched",
            match: { tournamentName: "Shirley", url: "https://collegedebateresults.vercel.app/tournaments/2014", source: "college" },
            bracket: {
              tournamentName: "Shirley",
              url: "https://collegedebateresults.vercel.app/tournaments/2014",
              rounds: [{ label: "Finals", debates: [{ aff: "Michigan BS", neg: "Emory GY", decision: "NEG 3-2", winnerSide: "neg" }] }],
            },
          }),
          { status: 200 },
        ),
      ),
    );
    const onSearch = vi.fn();
    mount(
      createElement(TournamentBracketControl, {
        videoId: "vid1",
        tournament: "Shirley",
        searchName: "Shirley",
        onSearch,
        children: "Shirley",
      }),
    );
    act(() => {
      container.querySelector<HTMLButtonElement>('[data-testid="tournament-name-button"]')!.click();
    });
    const view = document.querySelector<HTMLButtonElement>('[data-testid="view-tournament-bracket"]');
    expect(view?.textContent).toBe("View tournament bracket");
    await act(async () => {
      view!.click();
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(document.body.textContent).toContain("Michigan BS");
    expect(document.body.textContent).toContain("Emory GY");
    expect(onSearch).not.toHaveBeenCalled();
  });
});
