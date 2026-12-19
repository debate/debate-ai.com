/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { bodyText, cleanup, flush, mount, change } from "../../helpers/dom";
import { DocxImportReceiver } from "../../../src/docs/import/DocxImportReceiver";

const nav = vi.hoisted(() => ({ replace: vi.fn(), search: new URLSearchParams() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: nav.replace }),
  useSearchParams: () => nav.search,
}));

const docs = vi.hoisted(() => ({
  importToImportedFolder: vi.fn(),
  ensureLoaded: vi.fn(),
  documents: [] as unknown[],
}));
vi.mock("../../../src/docs/ReasonDocsProvider", () => ({ useReasonDocs: () => docs }));

const user = vi.hoisted(() => ({ name: null as string | null }));
vi.mock("../../../src/docs/use-personal-username", () => ({ usePersonalUsername: () => user.name }));

const handoff = vi.hoisted(() => ({ take: vi.fn(), fetchDocx: vi.fn() }));
vi.mock("../../../src/lib/my-files/docx-handoff", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  takeDocxFromExtension: handoff.take,
  fetchDocx: handoff.fetchDocx,
}));

const file = (name = "brief.docx") => new File(["x"], name);

function visit(query: string) {
  nav.search = new URLSearchParams(query);
}

beforeEach(() => {
  nav.replace.mockReset();
  docs.importToImportedFolder.mockReset();
  docs.ensureLoaded.mockReset();
  docs.documents = [];
  handoff.take.mockReset();
  handoff.fetchDocx.mockReset();
  user.name = null;
});
afterEach(() => {
  cleanup();
});

describe("DocxImportReceiver", () => {
  it("imports the file the extension handed over and opens it in the editor", async () => {
    visit("handoff=handoff-id-1&name=brief.docx");
    handoff.take.mockResolvedValue({ ok: true, file: file() });
    docs.importToImportedFolder.mockResolvedValue({
      created: [{ id: 7, title: "brief", parentId: 3, isFolder: false }],
      failures: [],
    });
    mount(<DocxImportReceiver />);
    expect(bodyText()).toContain("Getting brief.docx");
    await flush();
    expect(docs.ensureLoaded).toHaveBeenCalledTimes(1);
    expect(handoff.take).toHaveBeenCalledWith(expect.any(String), "handoff-id-1", "brief.docx");
    expect(handoff.fetchDocx).not.toHaveBeenCalled();
    expect(docs.importToImportedFolder).toHaveBeenCalledTimes(1);
    expect(nav.replace).toHaveBeenCalledTimes(1);
    expect(nav.replace.mock.calls[0]![0]).toBe("/reason-editor?doc=imported/brief");
  });

  it("addresses the file under the signed-in username when it is known", async () => {
    user.name = "alexgul";
    visit("handoff=handoff-id-1&name=brief.docx");
    handoff.take.mockResolvedValue({ ok: true, file: file() });
    docs.importToImportedFolder.mockResolvedValue({
      created: [{ id: 7, title: "brief", parentId: 3, isFolder: false }],
      failures: [],
    });
    mount(<DocxImportReceiver />);
    await flush();
    expect(nav.replace.mock.calls[0]![0]).toBe("/alexgul/imported/brief");
  });

  it("falls back to fetching the link when the extension has nothing", async () => {
    visit("handoff=gone-id-123&url=https%3A%2F%2Fexample.com%2Fcase.docx");
    handoff.take.mockResolvedValue({ ok: false, error: "taken already" });
    handoff.fetchDocx.mockResolvedValue({ ok: true, file: file("case.docx") });
    docs.importToImportedFolder.mockResolvedValue({
      created: [{ id: 9, title: "case", parentId: null, isFolder: false }],
      failures: [],
    });
    mount(<DocxImportReceiver />);
    await flush();
    expect(handoff.fetchDocx).toHaveBeenCalledWith("https://example.com/case.docx", "case.docx");
    expect(docs.importToImportedFolder).toHaveBeenCalledTimes(1);
    expect(nav.replace).toHaveBeenCalledTimes(1);
  });

  it("explains a failed fetch and offers the link and a file picker", async () => {
    visit("url=https%3A%2F%2Fexample.com%2Fcase.docx");
    handoff.fetchDocx.mockResolvedValue({ ok: false, error: "The file's site answered 403." });
    mount(<DocxImportReceiver />);
    await flush();
    expect(bodyText()).toContain("Couldn't open case.docx");
    expect(bodyText()).toContain("The file's site answered 403.");
    const link = document.querySelector<HTMLAnchorElement>("a[href='https://example.com/case.docx']");
    expect(link?.rel).toContain("noreferrer");
    expect(document.querySelector("input[type=file]")).not.toBeNull();
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it("says no file was given when the address names nothing", async () => {
    visit("");
    mount(<DocxImportReceiver />);
    await flush();
    expect(bodyText()).toContain("No file was given to import.");
    expect(document.querySelector("a")).toBeNull();
  });

  it("reports the extension's error when it fails and there is no link to try", async () => {
    visit("handoff=handoff-id-1");
    handoff.take.mockResolvedValue({ ok: false, error: "The Debate AI extension did not answer." });
    mount(<DocxImportReceiver />);
    await flush();
    expect(bodyText()).toContain("The Debate AI extension did not answer.");
  });

  it("shows why an import was refused", async () => {
    visit("handoff=handoff-id-1&name=brief.docx");
    handoff.take.mockResolvedValue({ ok: true, file: file() });
    docs.importToImportedFolder.mockResolvedValue({ created: [], failures: ["brief.docx is empty."] });
    mount(<DocxImportReceiver />);
    await flush();
    expect(bodyText()).toContain("brief.docx is empty.");
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it("uses a generic message when the import fails without a reason", async () => {
    visit("handoff=handoff-id-1&name=brief.docx");
    handoff.take.mockResolvedValue({ ok: true, file: file() });
    docs.importToImportedFolder.mockResolvedValue({ created: [], failures: [] });
    mount(<DocxImportReceiver />);
    await flush();
    expect(bodyText()).toContain("brief.docx could not be imported.");
  });

  it("imports a file chosen by hand after a failed fetch", async () => {
    visit("url=https%3A%2F%2Fexample.com%2Fcase.docx");
    handoff.fetchDocx.mockResolvedValue({ ok: false, error: "blocked" });
    docs.importToImportedFolder.mockResolvedValue({
      created: [{ id: 4, title: "picked", parentId: null, isFolder: false }],
      failures: [],
    });
    mount(<DocxImportReceiver />);
    await flush();
    const input = document.querySelector<HTMLInputElement>("input[type=file]")!;
    const picked = file("picked.docx");
    Object.defineProperty(input, "files", { value: [picked], configurable: true });
    change(input, "");
    input.dispatchEvent(new Event("change", { bubbles: true }));
    await flush();
    expect(docs.importToImportedFolder).toHaveBeenCalledWith([picked]);
    expect(nav.replace).toHaveBeenCalledTimes(1);
  });

  it("ignores a file picker change with no file", async () => {
    visit("");
    mount(<DocxImportReceiver />);
    await flush();
    const input = document.querySelector<HTMLInputElement>("input[type=file]")!;
    input.dispatchEvent(new Event("change", { bubbles: true }));
    await flush();
    expect(docs.importToImportedFolder).not.toHaveBeenCalled();
  });
});
