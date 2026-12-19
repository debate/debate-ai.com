// @vitest-environment jsdom
/**
 * @fileoverview The video card's report and hide dialogs: which reports can be
 * submitted, what correction a "wrong category" report sends, how API errors
 * surface, and that hiding only files an issue when the reader wrote one.
 * The Radix select is replaced by plain buttons, since its popper needs a real
 * browser's pointer events and layout.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createContext, createElement, useContext, type ReactNode } from "react";

const saveVideoReport = vi.hoisted(() => vi.fn());
vi.mock("../src/state/videoLibrary", () => ({ saveVideoReport }));

const SelectContext = createContext<(value: string) => void>(() => {});
vi.mock("../src/ui/primitives/select", () => ({
  Select: ({ value, onValueChange, children }: { value: string; onValueChange: (v: string) => void; children: ReactNode }) =>
    createElement(SelectContext.Provider, { value: onValueChange }, createElement("div", { "data-select": "", "data-value": value }, children)),
  SelectTrigger: ({ children, ...props }: { children: ReactNode }) => createElement("span", props, children),
  SelectValue: () => null,
  SelectContent: ({ children }: { children: ReactNode }) => createElement("div", null, children),
  SelectItem: ({ value, children }: { value: string; children: ReactNode }) => {
    const onValueChange = useContext(SelectContext);
    return createElement("button", { type: "button", "data-item": value, onClick: () => onValueChange(value) }, children);
  },
}));

const { ReportDialog, HideConfirmDialog } = await import("../src/components/videos/card/VideoCardDialogs");
const { mount, flush, click, type } = await import("./helpers/mount");

const select = (label: string) =>
  document.querySelector(`[aria-label="${label}"]`)!.closest("[data-select]") as HTMLElement;
const pick = (label: string, value: string) => click(select(label).querySelector(`[data-item="${value}"]`)!);
const button = (text: string) =>
  Array.from(document.querySelectorAll("button")).find((b) => b.textContent?.trim() === text) as HTMLButtonElement;
const textarea = () => document.querySelector("textarea") as HTMLTextAreaElement;
const sentBody = (call = 0) => JSON.parse(fetchMock.mock.calls[call][1].body as string);

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  saveVideoReport.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("ReportDialog", () => {
  const setup = async (onOpenChange = vi.fn()) => {
    const mounted = await mount(createElement(ReportDialog, { open: true, onOpenChange, videoId: "abc", title: "Finals" }));
    return { mounted, onOpenChange };
  };

  it("names the video and starts as a wrong-category report that cannot be sent empty", async () => {
    await setup();
    expect(document.body.textContent).toContain("Finals");
    expect(select("Reason").getAttribute("data-value")).toBe("miscategorized");
    expect(button("Submit").disabled).toBe(true);
    expect(textarea().placeholder).toBe("Anything else worth knowing (optional)");
  });

  it("sends a round correction: format and level, without a lecture category", async () => {
    fetchMock.mockResolvedValue({ ok: true });
    await setup();
    await pick("Correct format", "3");
    expect(button("Submit").disabled).toBe(false);
    await pick("Correct level", "high-school");
    await type(textarea(), "  This is LD  ");
    await click(button("Submit"));

    expect(fetchMock).toHaveBeenCalledWith("/api/video-issues", expect.objectContaining({ method: "POST" }));
    expect(sentBody()).toEqual({
      videoId: "abc",
      title: "Finals",
      kind: "miscategorized",
      issue: "This is LD",
      suggestedStyle: 3,
      suggestedRoundLevel: "high-school",
      suggestedCategory: null,
    });
    expect(saveVideoReport).toHaveBeenCalledWith({ videoId: "abc", title: "Finals", report: "  This is LD  " });
    expect(document.body.textContent).toContain("Thanks — report submitted.");
  });

  it("sends only a lecture category when the video is a lecture, and clears picks when the shape changes", async () => {
    fetchMock.mockResolvedValue({ ok: true });
    await setup();
    await pick("Correct format", "1");
    await pick("Round or lecture", "lecture");
    expect(document.querySelector('[aria-label="Correct format"]')).toBeNull();
    expect(button("Submit").disabled).toBe(true);

    const first = select("Correct lecture category").querySelector("[data-item]")!;
    const category = first.getAttribute("data-item")!;
    await click(first);
    await click(button("Submit"));

    expect(sentBody()).toMatchObject({
      kind: "miscategorized",
      issue: "",
      suggestedStyle: null,
      suggestedRoundLevel: null,
      suggestedCategory: category,
    });
  });

  it("needs words for any other reason, and sends no correction fields", async () => {
    fetchMock.mockResolvedValue({ ok: true });
    await setup();
    await pick("Reason", "unavailable");
    expect(document.querySelector('[aria-label="Round or lecture"]')).toBeNull();
    expect(textarea().placeholder).toBe("Describe the issue...");
    expect(button("Submit").disabled).toBe(true);

    await type(textarea(), "   ");
    expect(button("Submit").disabled).toBe(true);
    await type(textarea(), "Private video");
    await click(button("Submit"));

    expect(sentBody()).toEqual({ videoId: "abc", title: "Finals", kind: "unavailable", issue: "Private video" });
  });

  it("closes and resets itself shortly after a successful report", async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValue({ ok: true });
    const { onOpenChange } = await setup();
    await pick("Reason", "other");
    await type(textarea(), "Hello");
    await click(button("Submit"));
    expect(onOpenChange).not.toHaveBeenCalled();

    await flush(() => vi.advanceTimersByTimeAsync(1500));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(document.body.textContent).not.toContain("Thanks — report submitted.");
    expect(textarea().value).toBe("");
  });

  it("shows the API's error and keeps the form open when the report is rejected", async () => {
    fetchMock.mockResolvedValue({ ok: false, json: async () => ({ error: "Too many reports" }) });
    const { onOpenChange } = await setup();
    await pick("Reason", "quality");
    await type(textarea(), "Bad audio");
    await click(button("Submit"));

    expect(document.body.textContent).toContain("Too many reports");
    expect(document.body.textContent).not.toContain("Thanks");
    expect(button("Submit").disabled).toBe(false);
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("falls back to a generic error when the response has no readable body", async () => {
    fetchMock.mockResolvedValue({ ok: false, json: async () => { throw new Error("not json"); } });
    await setup();
    await pick("Reason", "metadata");
    await type(textarea(), "Wrong teams");
    await click(button("Submit"));
    expect(document.body.textContent).toContain("Could not send that report");
  });

  it("shows a network failure's message", async () => {
    fetchMock.mockRejectedValue(new Error("offline"));
    await setup();
    await pick("Reason", "other");
    await type(textarea(), "x");
    await click(button("Submit"));
    expect(document.body.textContent).toContain("offline");
  });

  it("Cancel closes without sending anything", async () => {
    const { onOpenChange } = await setup();
    await click(button("Cancel"));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("HideConfirmDialog", () => {
  const setup = async () => {
    const onConfirm = vi.fn();
    const onOpenChange = vi.fn();
    await mount(createElement(HideConfirmDialog, { open: true, onOpenChange, onConfirm, videoId: "abc", title: "Finals" }));
    return { onConfirm, onOpenChange };
  };

  it("hides without filing an issue when nothing was written", async () => {
    const { onConfirm, onOpenChange } = await setup();
    await click(button("Hide"));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("files the typed reason as an 'other' issue, then hides", async () => {
    fetchMock.mockResolvedValue({ ok: true });
    const { onConfirm } = await setup();
    await type(textarea(), "  Broken link ");
    await click(button("Hide"));
    expect(sentBody()).toEqual({ videoId: "abc", title: "Finals", kind: "other", issue: "Broken link" });
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("still hides when filing the issue fails", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    fetchMock.mockRejectedValue(new Error("offline"));
    const { onConfirm } = await setup();
    await type(textarea(), "Broken link");
    await click(button("Hide"));
    expect(error).toHaveBeenCalled();
    expect(onConfirm).toHaveBeenCalledTimes(1);
    error.mockRestore();
  });

  it("Cancel leaves the video visible", async () => {
    const { onConfirm, onOpenChange } = await setup();
    await click(button("Cancel"));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
