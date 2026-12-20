/** @vitest-environment jsdom */
import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";
import { renderToStaticMarkup } from "react-dom/server";

import { FileTree } from "../../src/docs/file-manager/FileTree";
import type { ReasonDocument } from "../../src/docs/types";
import { allByText, cleanup, click, installDomShims, mount } from "../helpers/dom";

beforeAll(installDomShims);
afterEach(cleanup);

const noop = () => {};

describe("FileTree", () => {
  it("shows a badged sample file tree under the empty-state message when there are no documents", () => {
    const html = renderToStaticMarkup(
      <FileTree
        documents={[]}
        activeId={null}
        onSelect={noop}
        onAdd={noop}
        onRename={noop}
        onDelete={noop}
        onMove={noop}
      />,
    );

    expect(html).toContain("No documents yet.");
    expect(html).toContain("Sample");
    expect(html).toContain("Sample Case");
    expect(html).toContain("small-caps");
    expect(html).not.toContain("lucide-folder");
    expect(html).not.toContain("lucide-file-text");
  });

  it("does not show sample rows once a real document exists", () => {
    const documents: ReasonDocument[] = [
      { id: 1, title: "My Case", content: "", format: "html", parentId: null, isFolder: false, updatedAt: 0 },
    ];

    const html = renderToStaticMarkup(
      <FileTree
        documents={documents}
        activeId={null}
        onSelect={noop}
        onAdd={noop}
        onRename={noop}
        onDelete={noop}
        onMove={noop}
      />,
    );

    expect(html).toContain("My Case");
    expect(html).not.toContain("No documents yet.");
    expect(html).not.toContain("Sample Case");
    expect(html).not.toContain(">Sample<");
  });
});

describe("FileTree appearance", () => {
  const documents: ReasonDocument[] = [
    { id: 1, title: "Aff", content: "", format: "html", parentId: null, isFolder: true, updatedAt: 0 },
    { id: 2, title: "Aff Case", content: "", format: "html", parentId: 1, isFolder: true, updatedAt: 0 },
    { id: 3, title: "1AC Plan", content: "", format: "html", parentId: 2, isFolder: false, updatedAt: 0 },
  ];

  const props = {
    documents,
    activeId: null as number | null,
    onSelect: noop,
    onAdd: noop,
    onRename: noop,
    onDelete: noop,
    onMove: noop,
  };

  it("drops folder and file icons, keeps chevrons, and nests with a guide", () => {
    mount(<FileTree {...props} />);
    const tree = document.querySelector("[data-testid=file-tree]")!;
    expect(tree.querySelector("svg.lucide-folder")).toBeNull();
    expect(tree.querySelector("svg.lucide-folder-open")).toBeNull();
    expect(tree.querySelector("svg.lucide-file-text")).toBeNull();
    expect(tree.querySelector("svg.lucide-chevron-down")).not.toBeNull();
    expect(tree.querySelectorAll("[data-testid=tree-indent-guide]")).toHaveLength(2);

    const aff = allByText("Aff", "span.flex-1")[0];
    const nested = allByText("Aff Case", "span.flex-1")[0];
    const file = allByText("1AC Plan", "span.flex-1")[0];
    expect(aff.className).toContain("font-bold");
    expect(aff.className).toContain("small-caps");
    expect(aff.className).toContain("text-[15px]");
    expect(nested.className).toContain("text-[13px]");
    expect(file.className).toContain("font-normal");
    expect(file.className).not.toContain("small-caps");
    expect((nested.parentElement as HTMLElement).style.paddingLeft).toBe("16px");
  });

  it("hides a folder's guide when the folder is collapsed", () => {
    mount(<FileTree {...props} />);
    click(allByText("Aff", "span.flex-1")[0].parentElement!);
    expect(document.querySelectorAll("[data-testid=tree-indent-guide]")).toHaveLength(0);
  });
});
