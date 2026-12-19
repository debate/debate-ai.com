/** @vitest-environment jsdom */
/**
 * @fileoverview "Edit details" dialog: loading a file's publication details,
 * validating the inline "new publisher" form and saving through the market client.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const hoisted = vi.hoisted(() => ({
  fetchFileMetadata: vi.fn(),
  saveFileMetadata: vi.fn(),
  createPublisher: vi.fn(),
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}));

vi.mock("sonner", () => ({ toast: hoisted.toast }));
vi.mock("@debate-ai/file-market/client", () => ({
  fetchFileMetadata: hoisted.fetchFileMetadata,
  saveFileMetadata: hoisted.saveFileMetadata,
  createPublisher: hoisted.createPublisher,
}));

import type { FileMetadataResponse } from "@debate-ai/file-market";
import { FileMetadataDialog } from "../../src/docs/metadata/FileMetadataDialog";
import { bodyText, button, change, click, cleanup, flush, installDomShims, mount } from "../helpers/dom";

beforeAll(installDomShims);
beforeEach(() => {
  hoisted.fetchFileMetadata.mockReset();
  hoisted.saveFileMetadata.mockReset();
  hoisted.createPublisher.mockReset();
  hoisted.toast.success.mockReset();
  hoisted.toast.error.mockReset();
});
afterEach(cleanup);

const response: FileMetadataResponse = {
  metadata: {
    author: "Ana Ruiz",
    publisherId: "p1",
    researchGroup: "Westwood HS",
    students: ["Ana Ruiz", "Ben Lee"],
    years: "2025–2026",
    publishedOn: "2026-03-14",
    summary: "Space aff",
  },
  publisher: { id: "p1", slug: "westwood-lab", name: "Westwood Lab", priceCents: 500 },
  ownPublishers: [
    { id: "p1", slug: "westwood-lab", name: "Westwood Lab", priceCents: 500 },
    { id: "p2", slug: "free-lab", name: "Free Lab", priceCents: 0 },
  ],
  canEdit: true,
};

const q = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T>(selector)!;

describe("FileMetadataDialog", () => {
  it("does not fetch while closed", async () => {
    mount(<FileMetadataDialog documentId={null} onClose={() => {}} />);
    await flush();
    expect(hoisted.fetchFileMetadata).not.toHaveBeenCalled();
    expect(bodyText()).toBe("");
  });

  it("loads the details into the form and saves trimmed edits", async () => {
    hoisted.fetchFileMetadata.mockResolvedValue(response);
    const saved = { ...response, canEdit: true };
    hoisted.saveFileMetadata.mockResolvedValue(saved);
    const onClose = vi.fn();
    const onSaved = vi.fn();
    mount(<FileMetadataDialog documentId={9} title="Space aff" onClose={onClose} onSaved={onSaved} />);
    await flush();

    expect(hoisted.fetchFileMetadata).toHaveBeenCalledWith(9);
    expect(bodyText()).toContain("Details of “Space aff”");
    expect(q<HTMLSelectElement>("select[aria-label=Publisher]").value).toBe("p1");
    expect(q<HTMLSelectElement>("select[aria-label=Publisher]").textContent).toContain("Free Lab (Free)");
    expect(q<HTMLTextAreaElement>("textarea[aria-label=Students]").value).toBe("Ana Ruiz\nBen Lee");

    change(q("input[placeholder='Who wrote it']"), "  Ana R.  ");
    change(q("textarea[aria-label=Students]"), "Ana, Ben\nCy");
    change(q("textarea[aria-label=Summary]"), "  New summary ");
    change(q("select[aria-label=Publisher]"), "");
    click(button("Save"));
    await flush();

    expect(hoisted.createPublisher).not.toHaveBeenCalled();
    expect(hoisted.saveFileMetadata).toHaveBeenCalledWith(9, {
      author: "Ana R.",
      publisherId: null,
      researchGroup: "Westwood HS",
      students: ["Ana", "Ben", "Cy"],
      years: "2025–2026",
      publishedOn: "2026-03-14",
      summary: "New summary",
    });
    expect(hoisted.toast.success).toHaveBeenCalledWith("Saved this file's details.");
    expect(onSaved).toHaveBeenCalledWith(saved);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("shows the load error and keeps saving disabled", async () => {
    hoisted.fetchFileMetadata.mockRejectedValue(new Error("Not your file"));
    mount(<FileMetadataDialog documentId={9} onClose={() => {}} />);
    await flush();
    expect(bodyText()).toContain("Not your file");
    expect(bodyText()).toContain("Details of “Untitled”");
    expect(button("Save").disabled).toBe(true);
  });

  it("falls back to a generic load error for non-Error rejections", async () => {
    hoisted.fetchFileMetadata.mockRejectedValue("boom");
    mount(<FileMetadataDialog documentId={9} onClose={() => {}} />);
    await flush();
    expect(bodyText()).toContain("Could not load this file's details.");
  });

  it("ignores a response that arrives after the dialog closed", async () => {
    let resolve!: (value: FileMetadataResponse) => void;
    hoisted.fetchFileMetadata.mockReturnValue(new Promise<FileMetadataResponse>((r) => (resolve = r)));
    const view = mount(<FileMetadataDialog documentId={9} onClose={() => {}} />);
    view.rerender(<FileMetadataDialog documentId={null} onClose={() => {}} />);
    resolve(response);
    await flush();
    expect(document.querySelector("select")).toBeNull();
  });

  it("creates a new publisher before saving the file under it", async () => {
    hoisted.fetchFileMetadata.mockResolvedValue({
      ...response,
      metadata: { ...response.metadata, publisherId: null },
    });
    hoisted.createPublisher.mockResolvedValue({ id: "p9", slug: "new-lab", name: "New Lab", priceCents: 250 });
    hoisted.saveFileMetadata.mockResolvedValue(response);
    const onClose = vi.fn();
    mount(<FileMetadataDialog documentId={4} onClose={onClose} />);
    await flush();
    expect(q<HTMLSelectElement>("select[aria-label=Publisher]").value).toBe("");

    change(q("select[aria-label=Publisher]"), "__new__");
    expect(button("Create publisher and save").disabled).toBe(true);

    change(q("input[placeholder='e.g. Westwood Research Lab']"), "  New Lab ");
    change(q("input[aria-label='Monthly subscription price in US dollars']"), "abc");
    expect(button("Create publisher and save").disabled).toBe(true);
    expect(q("input[aria-label='Monthly subscription price in US dollars']").getAttribute("aria-invalid")).toBe("true");

    change(q("input[aria-label='Monthly subscription price in US dollars']"), "2.50");
    expect(button("Create publisher and save").disabled).toBe(false);
    click(button("Create publisher and save"));
    await flush();

    expect(hoisted.createPublisher).toHaveBeenCalledWith({
      name: "New Lab",
      description: "",
      researchGroup: "Westwood HS",
      students: ["Ana Ruiz", "Ben Lee"],
      years: "2025–2026",
      website: "",
      priceCents: 250,
    });
    expect(hoisted.saveFileMetadata).toHaveBeenCalledWith(4, expect.objectContaining({ publisherId: "p9" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("reports a failed save and stays open", async () => {
    hoisted.fetchFileMetadata.mockResolvedValue(response);
    hoisted.saveFileMetadata.mockRejectedValueOnce(new Error("Too long")).mockRejectedValueOnce("x");
    const onClose = vi.fn();
    mount(<FileMetadataDialog documentId={4} onClose={onClose} />);
    await flush();
    click(button("Save"));
    await flush();
    expect(hoisted.toast.error).toHaveBeenLastCalledWith("Too long");
    click(button("Save"));
    await flush();
    expect(hoisted.toast.error).toHaveBeenLastCalledWith("Could not save this file's details.");
    expect(onClose).not.toHaveBeenCalled();
    expect(button("Save").disabled).toBe(false);
  });

  it("closes from Cancel", async () => {
    hoisted.fetchFileMetadata.mockResolvedValue(response);
    const onClose = vi.fn();
    mount(<FileMetadataDialog documentId={4} onClose={onClose} />);
    await flush();
    click(button("Cancel"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
