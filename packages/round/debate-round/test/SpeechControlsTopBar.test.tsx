/** Render test for `SpeechControlsTopBar`'s host-supplied leading slot (node env, `react-dom/server` markup). */

import { describe, expect, it } from "vite-plus/test";
import { renderToStaticMarkup } from "react-dom/server";

import { SpeechControlsTopBar } from "../src/layout/SpeechControlsTopBar";

const noop = () => {};

/** The class list of the bar's root `<div>`. */
const barClass = (html: string) => html.match(/^<div class="([^"]*)"/)?.[1] ?? "";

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
    expect(html).toContain("h-7");
    expect(html).toContain("px-1");
    expect(html).not.toContain("h-9");
    // The bar's own padding; the date selector's dropdown has its own px-2.
    expect(barClass(html)).not.toContain("px-2");
  });
});

describe("SpeechControlsTopBar date range", () => {
  it("renders the date selector with its default range before the viewer picks dates", () => {
    const html = render();
    expect(html).toContain('aria-label="From date"');
    expect(html).toContain('aria-label="To date"');
    expect(html).toMatch(/aria-label="From date"[^>]*value="\d{4}-\d{2}-\d{2}"|value="\d{4}-\d{2}-\d{2}"[^>]*aria-label="From date"/);
  });

  it("keeps the bar compact: h-7 root with px-1", () => {
    const cls = barClass(render());
    expect(cls).toContain("h-7");
    expect(cls).toContain("px-1");
  });
});
