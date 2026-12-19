/** @vitest-environment jsdom */
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { TopicStarterFileUpload } from "../../../src/components/admin/topic-starters/TopicStarterFileUpload";
import {
  TOPIC_FORMATS,
  findTopicByCode,
  topicOrDefault,
  topicsForFormat,
} from "@debate-ai/reason-docs/lib/reason-docs/topic-codes";
import {
  bodyText,
  button,
  change,
  cleanup,
  clickAsync,
  flush,
  installDomShims,
  jsonResponse,
  mockFetch,
  mount,
  toggle,
} from "../../helpers/dom";

const API = "/api/admin/topic-starters";

const selectEl = (label: string) => document.querySelector(`select[aria-label='${label}']`) as HTMLSelectElement;
const fileInput = () => document.querySelector("input[type=file]") as HTMLInputElement;
const status = () => document.querySelector("[role=status]");

function chooseFile(file: File | null) {
  const input = fileInput();
  Object.defineProperty(input, "files", { configurable: true, value: file ? [file] : [] });
  act(() => {
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

const docx = (name = "starter.docx", body = "PK") => new File([body], name, { type: "application/zip" });

function postedForm(calls: { method: string; body: unknown }[]) {
  return calls.find((c) => c.method === "POST")!.body as FormData;
}

beforeAll(installDomShims);
beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("TopicStarterFileUpload form", () => {
  it("defaults to the default topic and its format, and lists that format's topics grouped by year", () => {
    mount(<TopicStarterFileUpload />);
    const def = topicOrDefault(null)!;
    expect(selectEl("Format").value).toBe(def.format);
    expect(selectEl("Topic").value).toBe(def.code);
    expect(selectEl("Topic").options.length).toBe(topicsForFormat(def.format).length);
    expect(selectEl("Format").options.length).toBe(TOPIC_FORMATS.length);
    expect(document.querySelectorAll("optgroup").length).toBeGreaterThan(0);
    expect(bodyText()).toContain(`Files imported here appear in the tree for`);
    expect(bodyText()).toContain(def.name);
    expect(button("Upload files").disabled).toBe(true);
  });

  it("switching format keeps the same year when the new format has it, else the newest topic", () => {
    mount(<TopicStarterFileUpload />);
    const current = findTopicByCode(selectEl("Topic").value)!;
    const sameYear = topicsForFormat("ld").find((t) => t.year === current.year);
    change(selectEl("Format"), "ld");
    expect(selectEl("Format").value).toBe("ld");
    const next = findTopicByCode(selectEl("Topic").value)!;
    expect(next.format).toBe("ld");
    expect(next.code).toBe((sameYear ?? topicsForFormat("ld")[0]).code);
    // Only the new format's topics are listed.
    expect([...selectEl("Topic").options].every((o) => findTopicByCode(o.value)!.format === "ld")).toBe(true);

    const other = topicsForFormat("ld").find((t) => t.code !== next.code)!;
    change(selectEl("Topic"), other.code);
    expect(selectEl("Topic").value).toBe(other.code);
    expect(bodyText()).toContain(other.name);
  });

  it("enables Upload once a file is chosen and disables it again when cleared", () => {
    mount(<TopicStarterFileUpload />);
    chooseFile(docx());
    expect(button("Upload files").disabled).toBe(false);
    chooseFile(null);
    expect(button("Upload files").disabled).toBe(true);
  });
});

describe("TopicStarterFileUpload upload", () => {
  it("posts the file, publish flag and topic as multipart form data, then reports and resets", async () => {
    const onImported = vi.fn();
    const { calls } = mockFetch([
      { method: "POST", match: API, respond: { imported: 3, found: 3, failures: [], importId: "imp_9" } },
    ]);
    mount(<TopicStarterFileUpload onImported={onImported} />);
    chooseFile(docx("neg.docx"));
    const code = selectEl("Topic").value;
    await clickAsync(button("Upload files"));

    const form = postedForm(calls);
    expect(form).toBeInstanceOf(FormData);
    expect((form.get("file") as File).name).toBe("neg.docx");
    expect(form.get("published")).toBe("true");
    expect(form.get("topicCode")).toBe(code);

    const out = status()!;
    expect(out.textContent).toContain("3 files converted to .cmir and added to Topic Starters under");
    expect(out.textContent).toContain(findTopicByCode(code)!.name);
    expect(out.textContent).toContain("Stored as .cmir and published to Debate Editor.");
    expect(out.textContent).toContain("imp_9");
    expect(out.className).toContain("green");
    expect(onImported).toHaveBeenCalledTimes(1);
    expect(button("Upload files").disabled).toBe(true);
  });

  it("singularises one file and sends published=false when sharing is off", async () => {
    const { calls } = mockFetch([{ method: "POST", match: API, respond: { imported: 1, found: 1, failures: [] } }]);
    mount(<TopicStarterFileUpload />);
    toggle(document.querySelector("input[type=checkbox]") as HTMLInputElement);
    chooseFile(docx());
    await clickAsync(button("Upload files"));
    expect(postedForm(calls).get("published")).toBe("false");
    expect(status()!.textContent).toContain("1 file converted");
    expect(status()!.textContent).not.toContain("1 files");
    expect(status()!.textContent).not.toContain("Import ");
  });

  it("prefers the server's own summary", async () => {
    mockFetch([{ method: "POST", match: API, respond: { summary: "Imported everything.", imported: 2, found: 2, failures: [] } }]);
    mount(<TopicStarterFileUpload />);
    chooseFile(docx());
    await clickAsync(button("Upload files"));
    expect(status()!.textContent).toContain("Imported everything.");
  });

  it("shows a partial result with each skipped file and its reason", async () => {
    const onImported = vi.fn();
    mockFetch([
      {
        method: "POST",
        match: API,
        respond: {
          imported: 1,
          found: 2,
          failures: [{ path: "folder/bad.docx", code: "corrupt", reason: "Not a Word document" }],
        },
      },
    ]);
    mount(<TopicStarterFileUpload onImported={onImported} />);
    chooseFile(docx());
    await clickAsync(button("Upload files"));
    const out = status()!;
    expect(out.className).toContain("amber");
    expect(out.textContent).toContain("2 files found in the upload — the ones below were skipped");
    expect(out.textContent).toContain("folder/bad.docx");
    expect(out.textContent).toContain("Not a Word document");
    expect(console.warn).toHaveBeenCalled();
    expect(onImported).toHaveBeenCalled();
  });

  it("says '1 file found' for a single-file partial result", async () => {
    mockFetch([
      { method: "POST", match: API, respond: { imported: 0, found: 1, failures: [{ path: "a.docx", code: "x", reason: "bad" }] } },
    ]);
    mount(<TopicStarterFileUpload />);
    chooseFile(docx());
    await clickAsync(button("Upload files"));
    expect(status()!.textContent).toContain("1 file found in the upload");
  });

  it("rejects an empty file client-side without calling the server", async () => {
    const { calls } = mockFetch([]);
    mount(<TopicStarterFileUpload />);
    chooseFile(docx("empty.docx", ""));
    await clickAsync(button("Upload files"));
    expect(calls).toHaveLength(0);
    expect(status()!.textContent).toContain('"empty.docx" is empty (0 bytes).');
    expect(status()!.className).toContain("destructive");
  });

  it("shows a server error with its cause code, import id and failures; keeps the file selected", async () => {
    const onImported = vi.fn();
    mockFetch([
      {
        method: "POST",
        match: API,
        respond: { error: "Could not convert", code: "zip_corrupt", importId: "imp_1", failures: [{ path: "z.docx", code: "c", reason: "broken" }] },
        status: 422,
      },
    ]);
    mount(<TopicStarterFileUpload onImported={onImported} />);
    chooseFile(docx());
    await clickAsync(button("Upload files"));
    const out = status()!;
    expect(out.textContent).toContain("Could not convert");
    expect(out.textContent).toContain("Cause: zip_corrupt");
    expect(out.textContent).toContain("imp_1");
    expect(out.textContent).toContain("broken");
    expect(onImported).not.toHaveBeenCalled();
    expect(button("Upload files").disabled).toBe(false);
  });

  it("falls back to the HTTP status when the error response has no message", async () => {
    mockFetch([{ method: "POST", match: API, respond: {}, status: 413 }]);
    mount(<TopicStarterFileUpload />);
    chooseFile(docx());
    await clickAsync(button("Upload files"));
    expect(status()!.textContent).toContain("Upload failed (HTTP 413).");
  });

  it("explains a non-JSON error page instead of crashing", async () => {
    mockFetch([
      {
        method: "POST",
        match: API,
        respond: new Response("<html><body><h1>Bad   Gateway</h1></body></html>", { status: 502, statusText: "Bad Gateway" }),
      },
    ]);
    mount(<TopicStarterFileUpload />);
    chooseFile(docx());
    await clickAsync(button("Upload files"));
    expect(status()!.textContent).toContain("The server returned 502 Bad Gateway instead of a result: Bad Gateway");
    expect(status()!.textContent).not.toContain("<h1>");
  });

  it("treats an empty error body as no message", async () => {
    mockFetch([{ method: "POST", match: API, respond: new Response("", { status: 504, statusText: "" }) }]);
    mount(<TopicStarterFileUpload />);
    chooseFile(docx());
    await clickAsync(button("Upload files"));
    // An empty body parses as {} so the generic HTTP message is used.
    expect(status()!.textContent).toContain("Upload failed (HTTP 504).");
  });

  it("reports a request that never reached the server", async () => {
    globalThis.fetch = vi.fn(async () => {
      throw new Error("Failed to fetch");
    }) as unknown as typeof fetch;
    mount(<TopicStarterFileUpload />);
    chooseFile(docx());
    await clickAsync(button("Upload files"));
    expect(status()!.textContent).toContain("The upload never reached the server: Failed to fetch.");
    expect(button("Upload files").disabled).toBe(false);
  });

  it("shows Importing… and blocks re-submission while uploading", async () => {
    let release!: (r: Response) => void;
    const fn = vi.fn(() => new Promise<Response>((resolve) => (release = resolve)));
    globalThis.fetch = fn as unknown as typeof fetch;
    mount(<TopicStarterFileUpload />);
    chooseFile(docx());
    await clickAsync(button("Upload files"));
    expect(button("Importing…").disabled).toBe(true);
    await act(async () => release(jsonResponse({ imported: 1, found: 1, failures: [] })));
    await flush();
    expect(fn).toHaveBeenCalledTimes(1);
    expect(bodyText()).toContain("1 file converted");
  });

  it("clears a previous outcome when another file is picked", async () => {
    mockFetch([{ method: "POST", match: API, respond: { error: "nope" }, status: 400 }]);
    mount(<TopicStarterFileUpload />);
    chooseFile(docx());
    await clickAsync(button("Upload files"));
    expect(status()).not.toBeNull();
    chooseFile(docx("again.docx"));
    expect(status()).toBeNull();
  });
});
