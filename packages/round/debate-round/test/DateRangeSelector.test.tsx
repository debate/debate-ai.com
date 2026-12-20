/** Render tests for the speech top bar's `DateRangeSelector` (node env, `react-dom/server` markup). */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { renderToStaticMarkup } from "react-dom/server";

import { DateRangeSelector } from "../src/layout/DateRangeSelector";

const inputValue = (html: string, label: string) =>
  html.match(new RegExp(`<input[^>]*aria-label="${label}"[^>]*>`))?.[0].match(/value="([^"]*)"/)?.[1];

describe("DateRangeSelector", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-20T12:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("defaults to the last 7 days when no range is passed", () => {
    const html = renderToStaticMarkup(<DateRangeSelector />);
    expect(inputValue(html, "From date")).toBe("2026-12-13");
    expect(inputValue(html, "To date")).toBe("2026-12-20");
  });

  it("shows the range the host passes in", () => {
    const html = renderToStaticMarkup(
      <DateRangeSelector value={{ from: "2026-11-01", to: "2026-11-30" }} />,
    );
    expect(inputValue(html, "From date")).toBe("2026-11-01");
    expect(inputValue(html, "To date")).toBe("2026-11-30");
  });
});

describe("DateRangeSelector height", () => {
  it("keeps the lookback dropdown at the top bar's h-7", () => {
    const html = renderToStaticMarkup(<DateRangeSelector />);
    expect(html).not.toContain("h-9");
    expect(html).toContain("data-[size=default]:h-7");
  });
});
