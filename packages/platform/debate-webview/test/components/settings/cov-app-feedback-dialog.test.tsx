/** @vitest-environment jsdom */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { act } from "react";

const mocks = vi.hoisted(() => ({ session: { user: null as null | { email?: string } } }));
vi.mock("../../../src/lib/hooks/useSession", () => ({ useSession: () => mocks.session }));

import { FeedbackDialog } from "../../../src/components/settings/FeedbackDialog";
import { MAX_FEEDBACK_LENGTH } from "../../../src/lib/feedback/feedback";
import { FEEDBACK_RECORDING_FIELD } from "../../../src/lib/feedback/screen-recording";
import { bodyText, button, change, click, cleanup, flush, installDomShims, jsonResponse, mockFetch, mount, submit } from "../../helpers/dom";

const email = () => document.querySelector<HTMLInputElement>("#feedback-email");
const message = () => document.querySelector<HTMLTextAreaElement>("#feedback-message")!;
const send = () => button("Send feedback", document.querySelector("form")!);
const form = () => document.querySelector("form")!;

class FakeRecorder {
  static instances: FakeRecorder[] = [];
  state: "inactive" | "recording" = "inactive";
  mimeType = "video/webm";
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void | Promise<void>) | null = null;
  constructor(
    public stream: MediaStream,
    public options: unknown,
  ) {
    FakeRecorder.instances.push(this);
  }
  start() {
    this.state = "recording";
  }
  stop() {
    this.state = "inactive";
    this.ondataavailable?.({ data: new Blob([new Uint8Array(64)], { type: "video/webm" }) });
    void this.onstop?.();
  }
}

function stubDisplayMedia() {
  const stop = vi.fn();
  const track = { stop, addEventListener: vi.fn() };
  const stream = {
    getTracks: () => [track],
    getVideoTracks: () => [track],
  } as unknown as MediaStream;
  const getDisplayMedia = vi.fn(async () => stream);
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getDisplayMedia },
  });
  vi.stubGlobal("MediaRecorder", FakeRecorder);
  return { getDisplayMedia, stop };
}

function render(open = true, onOpenChange = vi.fn()) {
  const view = mount(<FeedbackDialog open={open} onOpenChange={onOpenChange} />);
  return { view, onOpenChange };
}

beforeAll(() => installDomShims());
beforeEach(() => {
  mocks.session = { user: null };
  FakeRecorder.instances = [];
  window.history.replaceState({}, "", "/practice/features");
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete (navigator as { mediaDevices?: unknown }).mediaDevices;
});

describe("FeedbackDialog", () => {
  it("renders nothing while closed", () => {
    render(false);
    expect(document.body.textContent).toBe("");
  });

  it("starts with Send disabled until there is a valid email and a message", () => {
    render();
    expect(send().disabled).toBe(true);
    change(email()!, "not-an-email");
    change(message(), "hello");
    expect(send().disabled).toBe(true);
    change(email()!, "me@example.com");
    expect(send().disabled).toBe(false);
    change(message(), "   ");
    expect(send().disabled).toBe(true);
  });

  it("hides the email field for a signed-in reader and enables Send from the message alone", () => {
    mocks.session = { user: { email: "ada@example.com" } };
    render();
    expect(email()).toBeNull();
    expect(send().disabled).toBe(true);
    change(message(), "hello");
    expect(send().disabled).toBe(false);
  });

  it("caps the message at the server's maximum length", () => {
    render();
    expect(message().maxLength).toBe(MAX_FEEDBACK_LENGTH);
  });

  it("posts the trimmed email, the message as written, the selected type and the current page, then thanks the sender", async () => {
    const { calls } = mockFetch([{ method: "POST", match: "/api/feedback", respond: { ok: true } }]);
    render();
    expect(bodyText()).toContain("Ideas, bugs, anything. Write as much as you like — we'll reply by email if needed.");
    expect(bodyText()).toContain("Customer Support");
    expect(bodyText()).toContain("Tech Error");
    click(button("Tech Error"));
    change(email()!, "  me@example.com ");
    change(message(), "  love it\nmore  ");
    submit(form());
    await flush();
    expect(calls).toHaveLength(1);
    expect(calls[0].body).toEqual({
      email: "me@example.com",
      message: "  love it\nmore  ",
      type: "tech_error",
      page: "/practice/features",
    });
    expect((calls[0].init!.headers as Record<string, string>)["Content-Type"]).toBe("application/json");
    expect(calls[0].init!.credentials).toBe("include");
    expect(bodyText()).toContain("Thanks for the feedback");
    expect(bodyText()).toContain("You can send more in an hour.");
  });

  it("omits email from the body when the reader is signed in", async () => {
    mocks.session = { user: { email: "ada@example.com" } };
    const { calls } = mockFetch([{ method: "POST", match: "/api/feedback", respond: { ok: true } }]);
    render();
    change(message(), "signed in note");
    submit(form());
    await flush();
    expect(calls[0].body).toEqual({
      message: "signed in note",
      type: "feedback",
      page: "/practice/features",
    });
  });

  it("shows 'Sending…' and ignores a second submit while the request is out", async () => {
    let finish!: (r: Response) => void;
    const { fn } = mockFetch([{ match: "/api/feedback", respond: () => new Promise<Response>((r) => (finish = r)) }]);
    render();
    change(email()!, "me@example.com");
    change(message(), "hi");
    submit(form());
    await flush(1);
    expect(button("Sending…").disabled).toBe(true);
    submit(form());
    expect(fn).toHaveBeenCalledTimes(1);
    finish(jsonResponse({ ok: true }));
    await flush();
    expect(bodyText()).toContain("Thanks for the feedback");
  });

  it("does not submit an invalid form", async () => {
    const { fn } = mockFetch([]);
    render();
    change(email()!, "bad");
    change(message(), "hi");
    submit(form());
    await flush();
    expect(fn).not.toHaveBeenCalled();
  });

  it("surfaces the server's error (such as the hourly limit) and keeps the draft for another try", async () => {
    mockFetch([{ match: "/api/feedback", respond: { error: "Please wait 59 minutes." }, status: 429 }]);
    render();
    change(email()!, "me@example.com");
    change(message(), "draft text");
    submit(form());
    await flush();
    expect(document.querySelector("[role=alert]")!.textContent).toBe("Please wait 59 minutes.");
    expect(message().value).toBe("draft text");
    expect(send().disabled).toBe(false);
  });

  it("uses a generic message when the server gives no reason or a non-JSON body", async () => {
    mockFetch([{ match: "/api/feedback", respond: () => new Response("oops", { status: 500 }) }]);
    render();
    change(email()!, "me@example.com");
    change(message(), "x");
    submit(form());
    await flush();
    expect(document.querySelector("[role=alert]")!.textContent).toBe("Could not send your feedback. Please try again.");
  });

  it("reports a network failure", async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new Error("Failed to fetch")) as unknown as typeof fetch;
    render();
    change(email()!, "me@example.com");
    change(message(), "x");
    submit(form());
    await flush();
    expect(document.querySelector("[role=alert]")!.textContent).toBe("Failed to fetch");
  });

  it("closes from Cancel and from the thank-you's Close button", async () => {
    mockFetch([{ match: "/api/feedback", respond: { ok: true } }]);
    const { onOpenChange } = render();
    click(button("Cancel"));
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    change(email()!, "me@example.com");
    change(message(), "x");
    submit(form());
    await flush();
    click(button("Close", document.querySelector("[role=dialog]")!));
    expect(onOpenChange).toHaveBeenCalledTimes(2);
  });

  it("opens with a fresh form after a successful send, but keeps the guest email", async () => {
    mockFetch([{ match: "/api/feedback", respond: { ok: true } }]);
    const { view, onOpenChange } = render();
    change(email()!, "me@example.com");
    change(message(), "first");
    submit(form());
    await flush();
    view.rerender(<FeedbackDialog open={false} onOpenChange={onOpenChange} />);
    view.rerender(<FeedbackDialog open onOpenChange={onOpenChange} />);
    await flush();
    expect(bodyText()).toContain("Send feedback");
    expect(message().value).toBe("");
    expect(email()!.value).toBe("me@example.com");
  });

  it("clears a previous error when reopened", async () => {
    mockFetch([{ match: "/api/feedback", respond: { error: "nope" }, status: 400 }]);
    const { view, onOpenChange } = render();
    change(email()!, "me@example.com");
    change(message(), "x");
    submit(form());
    await flush();
    expect(document.querySelector("[role=alert]")).toBeTruthy();
    view.rerender(<FeedbackDialog open={false} onOpenChange={onOpenChange} />);
    view.rerender(<FeedbackDialog open onOpenChange={onOpenChange} />);
    await flush();
    expect(document.querySelector("[role=alert]")).toBeNull();
  });

  it("offers Record screen for guests and signed-in readers", () => {
    stubDisplayMedia();
    render();
    expect(button("Record screen")).toBeTruthy();
    cleanup();
    mocks.session = { user: { email: "ada@example.com" } };
    stubDisplayMedia();
    render();
    expect(button("Record screen")).toBeTruthy();
  });

  it("records, shows ready state, discards, and posts multipart with the blob", async () => {
    stubDisplayMedia();
    const { calls } = mockFetch([{ method: "POST", match: "/api/feedback", respond: { ok: true, recordingStored: true } }]);
    render();
    change(email()!, "me@example.com");
    change(message(), "bug with UI");
    await act(async () => {
      click(button("Record screen"));
    });
    await flush();
    expect(bodyText()).toMatch(/Recording/);
    expect(send().disabled).toBe(true);
    await act(async () => {
      click(button("Stop recording"));
    });
    await flush();
    expect(bodyText()).toMatch(/Recording ready/);
    expect(button("Discard")).toBeTruthy();

    submit(form());
    await flush();
    expect(calls).toHaveLength(1);
    expect(calls[0].body).toBeInstanceOf(FormData);
    const formData = calls[0].body as FormData;
    expect(formData.get("message")).toBe("bug with UI");
    expect(formData.get("email")).toBe("me@example.com");
    expect(formData.get("type")).toBe("feedback");
    expect(formData.get("page")).toBe("/practice/features");
    const file = formData.get(FEEDBACK_RECORDING_FIELD);
    expect(file).toBeInstanceOf(Blob);
    expect((file as Blob).size).toBeGreaterThan(0);
    expect(calls[0].init!.headers).toBeUndefined();
    expect(bodyText()).toContain("Thanks for the feedback");
  });

  it("lets the sender discard a ready recording and fall back to JSON", async () => {
    stubDisplayMedia();
    const { calls } = mockFetch([{ method: "POST", match: "/api/feedback", respond: { ok: true } }]);
    render();
    change(email()!, "me@example.com");
    change(message(), "text only now");
    await act(async () => {
      click(button("Record screen"));
    });
    await flush();
    await act(async () => {
      click(button("Stop recording"));
    });
    await flush();
    click(button("Discard"));
    expect(bodyText()).not.toMatch(/Recording ready/);
    submit(form());
    await flush();
    expect(calls[0].body).toEqual({
      email: "me@example.com",
      message: "text only now",
      type: "feedback",
      page: "/practice/features",
    });
  });
});
