/** @vitest-environment jsdom */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { ReferenceCardLines, describeReference } from "../components/guides/reference-card-header";
import type { ReferenceItem } from "../components/guides/references-panel-items";

const EISENBERG =
  'Eisenberg, Melvin A. “The Role of Fault in Contract Law.” <em>Michigan Law Review</em> 107, no. 8 (2009): 1413–94. <a href="https://repository.law.umich.edu/cgi/viewcontent.cgi?article=1316&amp;context=mlr">repository.law.umich.edu/cgi/viewcontent.cgi?article=1316&amp;context=mlr</a>.';
const BLEIKER =
  'Bleiker, Roland, and Amy Kay. “Representing HIV/AIDS in Africa: Pluralist Photography and Local Empowerment.” <em>International Studies Quarterly</em> 51, no. 1 (2007): 139–63. <a href="https://doi.org/10.1111/j.1468-2478.2007.00443.x">https://doi.org/10.1111/j.1468-2478.2007.00443.x</a>.';

function item(citation: string, qualification: string, authors: string, year: string): ReferenceItem {
  return {
    href: "/journal/synergy-slayer-critiques/references#ref-x",
    number: "1",
    citation,
    card: `<div class="debate-card"><p>A summary.</p>${qualification ? `<p><em>${qualification}</em></p>` : ""}</div>`,
    spoken: "",
    authors,
    year,
    label: `${authors} (${year})`,
    links: [],
    paragraph: null,
  };
}

let root: Root | null = null;
let container: HTMLElement | null = null;

afterEach(async () => {
  await act(async () => root?.unmount());
  container?.remove();
  root = container = null;
});

async function lines(entry: ReferenceItem) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root!.render(<ReferenceCardLines item={entry} display={describeReference(entry)} />));
  return {
    byline: container.querySelector("[data-reference-byline]")!.textContent,
    label: container.querySelector("[data-reference-byline] > strong")?.textContent ?? null,
    extra: [...container.querySelectorAll("[data-reference-qualification]")].map((node) => node.textContent),
    citation: container.querySelector("[data-reference-citation]")!,
  };
}

describe("ReferenceCardLines", () => {
  it("puts the qualification on one line and the citation on the next", async () => {
    const result = await lines(item(EISENBERG, "Professor of Law, University of California, Berkeley", "Eisenberg", "2009"));
    expect(result.byline).toBe("Eisenberg 9 — Professor of Law, University of California, Berkeley.");
    expect(result.extra).toEqual([]);
    expect(result.citation.textContent).toMatch(/^Eisenberg, Melvin A\./);
    expect(result.citation.querySelector("a")!.getAttribute("href")).toBe(
      "https://repository.law.umich.edu/cgi/viewcontent.cgi?article=1316&context=mlr",
    );
    const siblings = [...container!.children];
    expect(result.citation.previousElementSibling).toBe(container!.querySelector("[data-reference-byline]"));
    expect(siblings).toHaveLength(3);
  });

  it("shows the author and year in bold, then an em dash, then the qualification", async () => {
    const result = await lines(item(EISENBERG, "Professor of Law, University of California, Berkeley", "Eisenberg", "2012"));
    expect(result.label).toBe("Eisenberg 12");
    expect(result.byline).toBe("Eisenberg 12 — Professor of Law, University of California, Berkeley.");
    const byline = container!.querySelector("[data-reference-byline]")!;
    expect(byline.textContent!.startsWith(`${result.label} \u2014 `)).toBe(true);
  });

  it("shows only the bold label, with no dash, when the entry has no qualification", async () => {
    const result = await lines(item(EISENBERG, "", "Eisenberg", "2001"));
    expect(result.label).toBe("Eisenberg 1");
    expect(result.byline).toBe("Eisenberg 1");
    expect(result.byline).not.toContain("—");
    expect(result.extra).toEqual([]);
  });

  it("gives each of two authors their own qualification line, before the citation", async () => {
    const result = await lines(
      item(BLEIKER, "Roland Bleiker — Professor of International Relations, University of Queensland; Amy Kay — co-author, University of Queensland", "Bleiker & Kay", "2007"),
    );
    expect(result.byline).toBe("Bleiker & Kay 7 — Professor of International Relations, University of Queensland.");
    expect(result.extra).toEqual(["University of Queensland."]);
    expect(result.citation.previousElementSibling!.hasAttribute("data-reference-qualification")).toBe(true);
    expect(result.citation.textContent).toMatch(/^Bleiker, Roland, and Amy Kay\./);
  });

  it("lists each qualification when the card does not name the two authors", async () => {
    const result = await lines(
      item(BLEIKER, "Professor of Political Science, Duke University; Senior Lecturer, University of Queensland", "Bleiker & Kay", "2007"),
    );
    expect(result.byline).toBe("Bleiker & Kay 7 — Professor of Political Science, Duke University.");
    expect(result.extra).toEqual(["Senior Lecturer, University of Queensland."]);
  });
});
