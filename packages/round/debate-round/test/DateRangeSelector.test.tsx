/** Render tests for `DateRangeSelector` (node env, `react-dom/server` markup). */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { renderToStaticMarkup } from "react-dom/server";

import { DateRangeSelector } from "../src/layout/DateRangeSelector";

const dateInputValue = (html: string, label: string) =>
  html.match(new RegExp(`<input[^>]*aria-label="${label}"[^>]*>`))?.[0].match(/value="([^"]*)"/)?.[1];

describe("DateRangeSelector", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-20T12:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("defaults to the last 7 days when no value is given", () => {
    const html = renderToStaticMarkup(<DateRangeSelector />);
    expect(dateInputValue(html, "From date")).toBe("2026-12-13");
    expect(dateInputValue(html, "To date")).toBe("2026-12-20");
  });

  it("defaults when the host passes an explicit undefined value", () => {
    const html = renderToStaticMarkup(<DateRangeSelector value={undefined} />);
    expect(dateInputValue(html, "From date")).toBe("2026-12-13");
  });

  it("shows the host's range when one is given", () => {
    const html = renderToStaticMarkup(
      <DateRangeSelector value={{ from: "2026-11-01", to: "2026-11-30" }} />,
    );
    expect(dateInputValue(html, "From date")).toBe("2026-11-01");
    expect(dateInputValue(html, "To date")).toBe("2026-11-30");
  });
});
