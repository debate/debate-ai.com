/** @vitest-environment jsdom */
/**
 * @fileoverview Editing from the sidebar's file note: the button opens the
 * details dialog, a save refreshes the note, and read-only files hide it.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const hoisted = vi.hoisted(() => ({
  fetchFileMetadata: vi.fn(),
  saveFileMetadata: vi.fn(),
  createPublisher: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock("@debate-ai/file-market/client", () => hoisted);

import type { FileMetadataResponse } from "@debate-ai/file-market";
import { FileMetadataNote } from "../../src/docs/metadata/FileMetadataNote";
import { bodyText, button, change, click, cleanup, flush, installDomShims, mount } from "../helpers/dom";

beforeAll(installDomShims);
beforeEach(() => {
  for (const fn of Object.values(hoisted)) fn.mockReset();
});
afterEach(cleanup);

const response = (overrides: Partial<FileMetadataResponse["metadata"]> = {}, canEdit = true): FileMetadataResponse => ({
  metadata: { author: "Ana", publisherId: null, researchGroup: "", students: [], years: "", publishedOn: "", summary: "", ...overrides },
  publisher: null,
  ownPublishers: [],
  canEdit,
});

describe("FileMetadataNote editing", () => {
  it("opens the details dialog and shows the saved details afterwards", async () => {
    hoisted.fetchFileMetadata.mockResolvedValue(response());
    hoisted.saveFileMetadata.mockResolvedValue(response({ author: "Ben", researchGroup: "Lab", students: ["X", "Y"] }));
    mount(<FileMetadataNote documentId={3} title="Aff" />);
    await flush();
    expect(bodyText()).toContain("By Ana");

    click(button("Edit details"));
    await flush();
    expect(bodyText()).toContain("Details of “Aff”");
    change(document.querySelector("input[placeholder='Who wrote it']")!, "Ben");
    click(button("Save"));
    await flush();

    expect(hoisted.saveFileMetadata).toHaveBeenCalledWith(3, expect.objectContaining({ author: "Ben" }));
    expect(bodyText()).toContain("By Ben");
    expect(bodyText()).toContain("Lab: X, Y");
    expect(bodyText()).not.toContain("Details of");
  });

  it("closes the dialog without saving from Cancel", async () => {
    hoisted.fetchFileMetadata.mockResolvedValue(response());
    mount(<FileMetadataNote documentId={3} title="Aff" />);
    await flush();
    click(button("Edit details"));
    await flush();
    click(button("Cancel"));
    await flush();
    expect(bodyText()).not.toContain("Details of");
    expect(hoisted.saveFileMetadata).not.toHaveBeenCalled();
  });

  it("hides the edit button when the file cannot be edited", async () => {
    hoisted.fetchFileMetadata.mockResolvedValue(response({}, false));
    mount(<FileMetadataNote documentId={3} title="Aff" />);
    await flush();
    expect(bodyText()).not.toContain("Edit details");
  });

  it("shows only the research group when there are no students, and ignores a late response after the file changed", async () => {
    hoisted.fetchFileMetadata.mockResolvedValueOnce(response({ researchGroup: "Solo Lab" }));
    const view = mount(<FileMetadataNote documentId={3} title="Aff" />);
    await flush();
    expect(bodyText()).toContain("Solo Lab");
    expect(bodyText()).not.toContain("Solo Lab:");

    let resolveLate!: (value: FileMetadataResponse) => void;
    hoisted.fetchFileMetadata.mockReturnValueOnce(new Promise<FileMetadataResponse>((r) => (resolveLate = r)));
    view.rerender(<FileMetadataNote documentId={4} title="Aff 2" />);
    hoisted.fetchFileMetadata.mockResolvedValueOnce(response({ author: "Cy" }));
    view.rerender(<FileMetadataNote documentId={5} title="Aff 3" />);
    await flush();
    resolveLate(response({ author: "Stale" }));
    await flush();
    expect(bodyText()).toContain("By Cy");
    expect(bodyText()).not.toContain("Stale");
  });
});
