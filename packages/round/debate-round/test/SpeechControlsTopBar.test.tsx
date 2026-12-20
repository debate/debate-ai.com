/** Render test for `SpeechControlsTopBar`'s host-supplied leading slot (node env, `react-dom/server` markup). */

import { describe, expect, it } from "vite-plus/test";
import { renderToStaticMarkup } from "react-dom/server";

import { SpeechControlsTopBar } from "../src/layout/SpeechControlsTopBar";

const noop = () => {};

const render = (leadingActions?: React.ReactNode, showViewControls?: boolean) =>
  renderToStaticMarkup(
    <SpeechControlsTopBar
      speechName="1AR"
      viewMode="read"
      quoteView={false}
      onViewModeChange={noop}
      onQuoteViewToggle={noop}
      layoutMode="single"
      onToggleLayoutMode={noop}
      onOpenSpeechPanel={noop}
      micDeviceId=""
      onMicDeviceChange={noop}
      recordingEnabled={false}
      onRecordingEnabledChange={noop}
      onResetSpeechTime={noop}
      onSwitchToCrossX={noop}
      onResetPrepTimers={noop}
      hasRecording={false}
      onDeleteRecording={noop}
      showRecordingMenu={false}
      showViewControls={showViewControls}
      leadingActions={leadingActions}
    />,
  );

describe("SpeechControlsTopBar leadingActions", () => {
  it("renders the host's controls first in the bar", () => {
    const html = render(<span data-testid="sync-badge">Saved to your account</span>);
    expect(html).toContain('data-testid="sync-badge"');
    expect(html.indexOf("sync-badge")).toBeLessThan(html.indexOf("1AR speech document"));
  });

  it("renders the bar unchanged when no controls are supplied", () => {
    const html = render();
    expect(html).toContain("1AR speech document");
    expect(html).not.toContain("sync-badge");
  });
});

describe("SpeechControlsTopBar showViewControls", () => {
  it("leaves the view controls out when the round sidebar shows them", () => {
    const html = render(undefined, false);
    expect(html).not.toContain("1AR speech document");
  });

  it("omits the bar when the sidebar already holds the view and recording controls", () => {
    expect(render(undefined, false)).toBe("");
  });

  it("still renders a compact bar when the host supplies leading actions", () => {
    const html = render(<span data-testid="sync-badge">Saved</span>, false);
    expect(html).toContain("h-7");
    expect(html).toContain("px-1");
    expect(html).not.toContain("h-9");
    expect(html).toContain('data-testid="sync-badge"');
  });

  it("uses a compact height when the view controls stay in the bar", () => {
    const html = render();
    // The bar's own row; the date-range dropdown inside it keeps its px-2.
    const barClass = /^<div class="([^"]*)"/.exec(html)?.[1] ?? "";
    expect(barClass).toContain("h-7");
    expect(barClass).toContain("px-1");
    expect(barClass).not.toContain("px-2");
    // No control inside is taller than the h-7 row.
    expect(html).not.toContain("h-9");
  });
});

describe("SpeechControlsTopBar date range", () => {
  it("renders the date range selector with its default range instead of crashing", () => {
    const html = render(undefined, true);
    expect(html).toContain('aria-label="From date"');
    expect(html).toContain('aria-label="To date"');
    const today = new Date().toISOString().slice(0, 10);
    expect(html).toContain(`value="${today}"`);
  });
});
