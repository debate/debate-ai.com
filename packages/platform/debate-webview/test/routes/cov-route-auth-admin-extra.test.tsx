/** @vitest-environment jsdom */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  session: { user: null as null | { id?: string; email?: string }, isLoading: false },
  generate: vi.fn(),
  search: new URLSearchParams(),
}));

vi.mock("next/navigation", () => ({ useSearchParams: () => mocks.search }));
vi.mock("../../src/lib/hooks/useSession", () => ({ useSession: () => mocks.session }));
vi.mock("../../src/components/admin/AdminDashboard", () => ({
  AdminDashboard: ({ isAdmin }: { isAdmin: boolean }) => <div data-dashboard={String(isAdmin)} />,
}));
vi.mock("../../src/lib/auth/client", () => ({ authClient: { oneTimeToken: { generate: mocks.generate } } }));

import AdminRoute from "../../src/routes/_client/AdminRoute";
import ExtensionCompletePage from "../../src/routes/auth/extension-complete/page";
import NativeCompletePage from "../../src/routes/auth/native-complete/page";
import QwkSearchExtensionCompletePage from "../../src/routes/auth/qwksearch-extension-complete/page";
import UnsubscribePage from "../../src/routes/unsubscribe/page";
import { bodyText, button, cleanup, clickAsync, flush, installDomShims, mockFetch, mount } from "../helpers/dom";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeAll(() => installDomShims());
beforeEach(() => {
  mocks.session = { user: null, isLoading: false };
  mocks.search = new URLSearchParams();
  vi.spyOn(console, "error").mockImplementation(() => {});
  window.history.replaceState(null, "", "/");
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("AdminRoute", () => {
  it("waits for the session before asking who the viewer is", async () => {
    mocks.session = { user: null, isLoading: true };
    const { calls } = mockFetch([]);
    mount(<AdminRoute />);
    await flush();
    expect(calls).toHaveLength(0);
    expect(bodyText()).toBe("");
  });

  it("shows the dashboard to staff", async () => {
    mockFetch([{ match: "/api/admin/me", respond: { isAdmin: true, canEditContent: true } }]);
    mount(<AdminRoute />);
    await flush();
    expect(document.querySelector("[data-dashboard]")?.getAttribute("data-dashboard")).toBe("true");
  });

  it("names the signed-in user who is not authorized", async () => {
    mocks.session = { user: { id: "u1", email: "a@b.co" }, isLoading: false };
    mockFetch([{ match: "/api/admin/me", respond: { isAdmin: false, canEditContent: false } }]);
    mount(<AdminRoute />);
    await flush();
    expect(bodyText()).toContain("a@b.co is not authorized");
  });

  it("asks anonymous visitors to sign in when the lookup is refused", async () => {
    mockFetch([{ match: "/api/admin/me", respond: { error: "no" }, status: 401 }]);
    mount(<AdminRoute />);
    await flush();
    expect(bodyText()).toContain("Sign in with an authorized account");
  });

  it("treats a failed request as no access", async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new Error("offline")) as unknown as typeof fetch;
    mount(<AdminRoute />);
    await flush();
    expect(bodyText()).toContain("Sign in with an authorized account");
  });

  it("ignores answers that arrive after unmount", async () => {
    const pending = deferred<Response>();
    globalThis.fetch = vi.fn().mockReturnValue(pending.promise) as unknown as typeof fetch;
    const view = mount(<AdminRoute />);
    view.unmount();
    pending.resolve(new Response(JSON.stringify({ isAdmin: true, canEditContent: true })));
    await flush();

    const failing = deferred<Response>();
    globalThis.fetch = vi.fn().mockReturnValue(failing.promise) as unknown as typeof fetch;
    const second = mount(<AdminRoute />);
    second.unmount();
    failing.reject(new Error("late"));
    await flush();
    expect(document.querySelector("[data-dashboard]")).toBeNull();
  });
});

describe("ExtensionCompletePage", () => {
  it("hands the token to the extension through the URL fragment", async () => {
    mocks.generate.mockResolvedValue({ data: { token: "t/1" }, error: null });
    mount(<ExtensionCompletePage />);
    expect(bodyText()).toContain("Signing you in");
    await flush();
    expect(bodyText()).toContain("You're signed in.");
    expect(window.location.hash).toContain(encodeURIComponent("t/1"));
  });

  it("reports a failed or empty token", async () => {
    mocks.generate.mockResolvedValue({ data: null, error: { message: "x" } });
    mount(<ExtensionCompletePage />);
    await flush();
    expect(bodyText()).toContain("Something went wrong");
    cleanup();
    mocks.generate.mockResolvedValue({ data: { token: "" }, error: null });
    mount(<ExtensionCompletePage />);
    await flush();
    expect(bodyText()).toContain("Something went wrong");
  });

  it("does nothing when unmounted before the token arrives", async () => {
    const pending = deferred<unknown>();
    mocks.generate.mockReturnValue(pending.promise);
    const view = mount(<ExtensionCompletePage />);
    view.unmount();
    pending.resolve({ data: { token: "late" }, error: null });
    await flush();
    expect(window.location.hash).toBe("");
  });
});

describe("NativeCompletePage", () => {
  it("opens the app's deep link once the token exists", async () => {
    mocks.generate.mockResolvedValue({ data: { token: "abc" }, error: null });
    mount(<NativeCompletePage />);
    expect(bodyText()).toContain("Signing you in");
    await flush();
    expect(bodyText()).toContain("Return to the app");
  });

  it("reports a failed or empty token", async () => {
    mocks.generate.mockResolvedValue({ data: { token: undefined }, error: null });
    mount(<NativeCompletePage />);
    await flush();
    expect(bodyText()).toContain("Something went wrong");
    cleanup();
    mocks.generate.mockResolvedValue({ data: null, error: { message: "boom" } });
    mount(<NativeCompletePage />);
    await flush();
    expect(bodyText()).toContain("Something went wrong");
  });

  it("does nothing when unmounted before the token arrives", async () => {
    const pending = deferred<unknown>();
    mocks.generate.mockReturnValue(pending.promise);
    const view = mount(<NativeCompletePage />);
    view.unmount();
    pending.resolve({ data: { token: "late" }, error: null });
    await flush();
    expect(bodyText()).toBe("");
  });
});

describe("QwkSearchExtensionCompletePage", () => {
  it("shows progress, or the cancelled notice for a denied consent", async () => {
    mount(<QwkSearchExtensionCompletePage />);
    await flush();
    expect(bodyText()).toContain("Finishing QwkSearch sign-in");
    cleanup();
    window.history.replaceState(null, "", "/?error=access_denied");
    mount(<QwkSearchExtensionCompletePage />);
    await flush();
    expect(bodyText()).toContain("QwkSearch sign-in was cancelled.");
  });
});

describe("UnsubscribePage late responses", () => {
  it("ignores lookups that settle after unmount", async () => {
    mocks.search = new URLSearchParams({ t: "tok" });
    const pending = deferred<Response>();
    globalThis.fetch = vi.fn().mockReturnValue(pending.promise) as unknown as typeof fetch;
    const view = mount(<UnsubscribePage />);
    view.unmount();
    pending.resolve(new Response(JSON.stringify({ email: "a@b.co" })));
    await flush();

    const failing = deferred<Response>();
    globalThis.fetch = vi.fn().mockReturnValue(failing.promise) as unknown as typeof fetch;
    const second = mount(<UnsubscribePage />);
    second.unmount();
    failing.reject(new Error("late"));
    await flush();
    expect(document.body.textContent).toBe("");
  });

  it("falls back to generic messages when the API gives no error text or no body", async () => {
    mocks.search = new URLSearchParams({ t: "tok" });
    globalThis.fetch = vi.fn().mockResolvedValue(new Response("not json", { status: 500 })) as unknown as typeof fetch;
    mount(<UnsubscribePage />);
    await flush();
    expect(bodyText()).toContain("invalid or expired");
    cleanup();

    mockFetch([
      { method: "GET", match: "/api/emails/unsubscribe", respond: { email: "a@b.co", unsubscribed: false } },
      { method: "POST", match: "/api/emails/unsubscribe", respond: "oops", status: 500 },
    ]);
    mount(<UnsubscribePage />);
    await flush();
    await clickAsync(button("Unsubscribe from all emails"));
    expect(bodyText()).toContain("Could not unsubscribe.");
  });

  it("keeps the looked-up email when the confirmation omits it", async () => {
    mocks.search = new URLSearchParams({ t: "tok" });
    mockFetch([
      { method: "GET", match: "/api/emails/unsubscribe", respond: { email: "a@b.co", unsubscribed: false } },
      { method: "POST", match: "/api/emails/unsubscribe", respond: {} },
    ]);
    mount(<UnsubscribePage />);
    await flush();
    await clickAsync(button("Unsubscribe from all emails"));
    expect(bodyText()).toContain("a@b.co");
  });

  it("handles a lookup answer with no body fields", async () => {
    mocks.search = new URLSearchParams({ t: "tok" });
    mockFetch([{ match: "/api/emails/unsubscribe", respond: {} }]);
    mount(<UnsubscribePage />);
    await flush();
    expect(bodyText().length).toBeGreaterThan(0);
  });
});
