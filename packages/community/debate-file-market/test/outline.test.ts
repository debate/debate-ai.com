import { describe, expect, it } from "vite-plus/test";
import {
  MAX_HEADING_LENGTH,
  isImpactFileTitle,
  outlineFromHtml,
  previewOutlineForFile,
  sanitizeOutline,
  shortenImpactPreviewCite,
} from "../src/outline";

describe("outlineFromHtml", () => {
  it("keeps pocket, hat, block and tag headings and drops the cards", () => {
    const html = `
      <h1>Aff</h1>
      <h2 class="hat">Case</h2>
      <h3>Contention 1 &amp; <em>Harms</em></h3>
      <h4>Warming causes extinction</h4>
      <p class="cite">Smith 24, professor</p>
      <p>Card body that a buyer pays for <mark>highlighted</mark></p>
      <h5>not part of the outline</h5>`;
    expect(outlineFromHtml(html)).toEqual([
      { level: 1, text: "Aff" },
      { level: 2, text: "Case" },
      { level: 3, text: "Contention 1 & Harms" },
      { level: 4, text: "Warming causes extinction" },
    ]);
  });

  it("skips empty headings and decodes numeric entities", () => {
    expect(outlineFromHtml("<h1> </h1><h2>A&#39;s &#x2014; B</h2>")).toEqual([{ level: 2, text: "A's — B" }]);
  });

  it("caps a heading's length", () => {
    const [entry] = outlineFromHtml(`<h4>${"x".repeat(500)}</h4>`);
    expect(entry.text).toHaveLength(MAX_HEADING_LENGTH);
  });
});

describe("impact file cite preview", () => {
  const ratner = "Ratner 84 – Professor of Law, USC (Leonard, 12 Hofstra L. Rev. 723, AG)";

  it("names impact files from the title", () => {
    expect(isImpactFileTitle("impact Util Good preseason.docx")).toBe(true);
    expect(isImpactFileTitle("Impacts — warming")).toBe(true);
    expect(isImpactFileTitle("Cap K")).toBe(false);
    expect(isImpactFileTitle("impaction notes")).toBe(false);
  });

  it("keeps only the short cite on a cite line", () => {
    expect(shortenImpactPreviewCite(ratner)).toBe("Ratner 84");
    expect(shortenImpactPreviewCite("Smith & Jones 19 (Smith, 2019)")).toBe("Smith & Jones 19");
    expect(shortenImpactPreviewCite("Smith et al. 21 (Smith, 2021)")).toBe("Smith et al. 21");
    expect(shortenImpactPreviewCite("Ratner 84")).toBe("Ratner 84");
    expect(shortenImpactPreviewCite("Warming causes extinction")).toBe("Warming causes extinction");
    expect(shortenImpactPreviewCite("Util (see card 3)")).toBe("Util (see card 3)");
  });

  it("shortens cite lines only on impact files", () => {
    const outline = [
      { level: 1 as const, text: "Util" },
      { level: 4 as const, text: ratner },
    ];
    expect(previewOutlineForFile(outline, "impact Util Good preseason.docx")).toEqual([
      { level: 1, text: "Util" },
      { level: 4, text: "Ratner 84" },
    ]);
    expect(previewOutlineForFile(outline, "Cap K")).toEqual(outline);
  });
});

describe("sanitizeOutline", () => {
  it("rejects anything but an array", () => {
    expect(sanitizeOutline("nope")).toBeNull();
    expect(sanitizeOutline({ level: 1, text: "x" })).toBeNull();
  });

  it("drops malformed entries and trims the rest", () => {
    expect(
      sanitizeOutline([{ level: 1, text: "  Pocket  " }, { level: 5, text: "deep" }, { level: 2 }, null, { level: 4, text: "Tag" }]),
    ).toEqual([
      { level: 1, text: "Pocket" },
      { level: 4, text: "Tag" },
    ]);
  });
});
