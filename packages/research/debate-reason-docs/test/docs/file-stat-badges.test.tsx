import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";
import { FileStatBadges } from "../../src/docs/FileStatBadges";

describe("FileStatBadges", () => {
  it("shows the quote count as a badge", () => {
    const html = renderToStaticMarkup(<FileStatBadges quoteCount={9} />);
    expect(html).toContain('aria-label="9 quotes"');
    expect(html).toContain("9");
    expect(html).not.toContain("file-block-badge");
  });

  it("hides a zero or uncounted badge", () => {
    const html = renderToStaticMarkup(<FileStatBadges quoteCount={1} />);
    expect(html).toContain('aria-label="1 quote"');
    expect(renderToStaticMarkup(<FileStatBadges quoteCount={null} />)).toBe("");
    expect(renderToStaticMarkup(<FileStatBadges quoteCount={0} />)).toBe("");
    expect(renderToStaticMarkup(<FileStatBadges quoteCount={undefined} />)).toBe("");
  });
});
