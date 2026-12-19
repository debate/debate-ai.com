// @vitest-environment jsdom
/**
 * @fileoverview The watch toolbar's "Embed HTML…" dialog.
 */

import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { GetEmbedCodeDialog } from "../src/components/videos/watch/GetEmbedCodeDialog";

let root: Root | null = null;
let host: HTMLDivElement | null = null;

async function mount(node: ReactNode) {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(node);
  });
  return host;
}

afterEach(async () => {
  if (root) {
    await act(async () => {
      root!.unmount();
    });
  }
  root = null;
  host?.remove();
  host = null;
  vi.restoreAllMocks();
});

describe("GetEmbedCodeDialog", () => {
  it("shows the iframe snippet and copies it", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });

    const src = "https://debate-ai.com/videos/watch/round-abc?embed=1";
    await mount(
      createElement(GetEmbedCodeDialog, {
        open: true,
        onOpenChange: () => {},
        embedSrc: src,
        title: "Round 3",
      }),
    );

    const textarea = document.querySelector("textarea");
    expect(textarea).toBeTruthy();
    expect(textarea!.value).toContain(src);
    expect(textarea!.value).toContain('title="Round 3"');
    expect(textarea!.value).toContain('height="100%"');
    expect(textarea!.value).toContain("min-height:100vh");
    expect(document.body.textContent).toContain("Embed this video");

    const copy = document.querySelector('button[aria-label="Copy embed code"]') as HTMLButtonElement;
    await act(async () => {
      copy.click();
    });
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining(src));
  });
});
