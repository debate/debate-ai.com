import { describe, expect, it } from "vite-plus/test";
import { renderToStaticMarkup } from "react-dom/server";

import { BetaDevelopmentBadge } from "../../../src/lib/ui/features/BetaDevelopmentBadge";
import { BETA_DEVELOPMENT_HOST, isBetaDevelopmentHost } from "../../../src/lib/ui/features/beta-host";

describe("isBetaDevelopmentHost", () => {
  it("matches only the short-domain host, case-insensitively", () => {
    expect(BETA_DEVELOPMENT_HOST).toBe("d.ebate.app");
    expect(isBetaDevelopmentHost("d.ebate.app")).toBe(true);
    expect(isBetaDevelopmentHost("D.EBATE.APP")).toBe(true);
    expect(isBetaDevelopmentHost("  d.ebate.app  ")).toBe(true);
  });

  it("rejects debate-ai.com and every other host", () => {
    for (const host of [
      "debate-ai.com",
      "www.debate-ai.com",
      "www.d.ebate.app",
      "ebate.app",
      "localhost",
      "",
    ]) {
      expect(isBetaDevelopmentHost(host)).toBe(false);
    }
  });
});

describe("BetaDevelopmentBadge", () => {
  it("renders the beta pill on the short-domain host", () => {
    const html = renderToStaticMarkup(<BetaDevelopmentBadge hostname="d.ebate.app" />);
    expect(html).toContain('data-testid="beta-development-badge"');
    expect(html).toContain("beta — under development");
    // Sits under the download row — top margin, not the old eyebrow bottom margin.
    expect(html).toMatch(/class="[^"]*\bmt-4\b/);
    expect(html).not.toMatch(/class="[^"]*\bmb-5\b/);
  });

  it("renders nothing on debate-ai.com", () => {
    const html = renderToStaticMarkup(<BetaDevelopmentBadge hostname="debate-ai.com" />);
    expect(html).toBe("");
  });

  it("renders nothing during SSR when no hostname override is passed", () => {
    const html = renderToStaticMarkup(<BetaDevelopmentBadge />);
    expect(html).toBe("");
  });
});
