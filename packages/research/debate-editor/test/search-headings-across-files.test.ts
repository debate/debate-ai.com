/**
 * Cross-file heading search (Cardmirror #115) — pure ranking + File menu wiring.
 */

import { describe, expect, it } from "vite-plus/test";
import {
  filterHeadingObjects,
  searchHeadingsAcrossFiles,
  type FileObject,
  type HeadingCorpusFile,
} from "../src/editor/file-search.js";
import { RIBBON_GROUPS } from "../src/editor/ribbon-groups.js";
import { commandLabelFor, RIBBON_COMMAND_ALIASES } from "../src/editor/ribbon-commands.js";
import { MENU_BAR_CATEGORIES } from "../src/react/menu-bar-categories.js";

function heading(kind: FileObject["kind"], label: string, from: number): FileObject {
  return { kind, label, detail: "", from, to: from + 10 };
}

describe("filterHeadingObjects", () => {
  it("keeps heading kinds and drops cites and blank labels", () => {
    const objects: FileObject[] = [
      heading("block", "Warming Bad", 1),
      heading("cite", "Smith 23", 2),
      heading("tag", "   ", 3),
      heading("hat", "Politics DA", 4),
    ];
    expect(filterHeadingObjects(objects).map((o) => o.label)).toEqual(["Warming Bad", "Politics DA"]);
  });
});

describe("searchHeadingsAcrossFiles", () => {
  const corpus: HeadingCorpusFile[] = [
    {
      fileKey: "/a/Warming DA.cmir",
      fileLabel: "Warming DA",
      objects: [heading("block", "Warming Bad", 1), heading("tag", "Smith says X", 20)],
    },
    {
      fileKey: "/b/Politics.cmir",
      fileLabel: "Politics",
      objects: [heading("block", "Politics Link", 1), heading("hat", "Warming Turns", 15)],
    },
  ];

  it("matches headings across every file, not just titles", () => {
    const hits = searchHeadingsAcrossFiles(corpus, "warming");
    const labels = hits.map((h) => `${h.fileLabel}:${h.object.label}`);
    // Heading-label hits outrank file-name-only hits; both files contribute.
    expect(labels).toContain("Warming DA:Warming Bad");
    expect(labels).toContain("Politics:Warming Turns");
    // "Smith says X" in Warming DA also matches via the file name secondary.
    expect(labels).toContain("Warming DA:Smith says X");
    expect(labels.indexOf("Warming DA:Warming Bad")).toBeLessThan(
      labels.indexOf("Warming DA:Smith says X"),
    );
  });

  it("can prefer a hit via the file name as secondary", () => {
    const hits = searchHeadingsAcrossFiles(corpus, "politics link");
    expect(hits[0]?.object.label).toBe("Politics Link");
    expect(hits[0]?.fileLabel).toBe("Politics");
  });

  it("empty query browses every heading", () => {
    const hits = searchHeadingsAcrossFiles(corpus, "");
    expect(hits).toHaveLength(4);
  });

  it("ignores cite-only rows even when present in the corpus", () => {
    const withCite: HeadingCorpusFile[] = [
      {
        fileKey: "x",
        fileLabel: "X",
        objects: [heading("cite", "Smith 23", 1), heading("block", "Uniqueness", 2)],
      },
    ];
    expect(searchHeadingsAcrossFiles(withCite, "smith")).toEqual([]);
    expect(searchHeadingsAcrossFiles(withCite, "unique")[0]?.object.label).toBe("Uniqueness");
  });
});

describe("File menu wiring", () => {
  it("lists Search Headings in All Files under the File ribbon group", () => {
    const file = RIBBON_GROUPS.find((g) => g.title === "File");
    expect(file?.commands).toContain("searchHeadingsAcrossFiles");
    expect(commandLabelFor("searchHeadingsAcrossFiles")).toBe("Search Headings in All Files");
  });

  it("keeps the File group on the File menu bar category", () => {
    const fileMenu = MENU_BAR_CATEGORIES.find((c) => c.title === "File");
    expect(fileMenu?.groupTitles).toContain("File");
  });

  it("is discoverable by heading-search aliases in the command palette", () => {
    const aliases = RIBBON_COMMAND_ALIASES.searchHeadingsAcrossFiles ?? [];
    expect(aliases.some((a) => /heading/i.test(a))).toBe(true);
  });
});
