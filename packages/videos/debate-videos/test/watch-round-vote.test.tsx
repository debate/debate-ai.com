// @vitest-environment jsdom
/**
 * @fileoverview The judging panel's vote form: tally for anyone, sign-in to
 * cast, and the signed-in viewer's own ballot.
 */
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createElement, act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { WatchRoundVote } from "../src/components/videos/watch/WatchRoundVote";

let container: HTMLDivElement;
let root: Root;

function mount() {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => {
    root.render(createElement(WatchRoundVote, { videoId: "vid1", affTeam: "Harker LL", negTeam: "Gunn AB" }));
  });
}

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe("WatchRoundVote", () => {
  it("shows the tally and a sign-in link when signed out", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ aff: 2, neg: 1, signedIn: false, myVote: null }), { status: 200 })),
    );
    mount();
    await act(async () => {
      await Promise.resolve();
    });
    expect(container.querySelector('[data-testid="watch-round-vote-tally"]')?.textContent).toContain("2 Aff");
    expect(container.querySelector('[data-testid="watch-round-vote-tally"]')?.textContent).toContain("1 Neg");
    expect(container.querySelector("a")?.getAttribute("href")).toBe("/login");
    expect(container.querySelector("form")).toBeNull();
  });

  it("lets a signed-in viewer cast Aff or Neg with a reason", async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      if (init?.method === "PUT") {
        return new Response(
          JSON.stringify({ aff: 1, neg: 0, signedIn: true, myVote: { side: "aff", reason: "Dropped the DA." } }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ aff: 0, neg: 0, signedIn: true, myVote: null }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
    mount();
    await act(async () => {
      await Promise.resolve();
    });
    const aff = Array.from(container.querySelectorAll("button")).find((button) => button.textContent?.includes("Aff"));
    await act(async () => {
      aff!.click();
    });
    const reason = container.querySelector("textarea")!;
    await act(async () => {
      reason.value = "Dropped the DA.";
      reason.dispatchEvent(new Event("input", { bubbles: true }));
    });
    // React 19 listens to the native input event via onChange; set through the
    // property tracker the testing stack uses.
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
      setter?.call(reason, "Dropped the DA.");
      reason.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      container.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/videos/votes",
      expect.objectContaining({ method: "PUT" }),
    );
    expect(container.querySelector('[data-testid="watch-round-vote-mine"]')?.textContent).toContain("You voted");
  });
});
