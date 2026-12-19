/** @vitest-environment jsdom */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  session: { isAuthenticated: false, isLoading: false },
  providers: { providers: ["google"] as string[], googleClientId: "client-123" as string | null, isLoading: false },
  pathname: "/research",
  oneTap: vi.fn(),
  createClient: vi.fn(),
}));

vi.mock("next/navigation", () => ({ usePathname: () => mocks.pathname }));
vi.mock("../../../src/lib/hooks/useSession", () => ({ useSession: () => mocks.session }));
vi.mock("../../../src/lib/hooks/useAuthProviders", () => ({ useAuthProviders: () => mocks.providers }));
vi.mock("../../../src/lib/debug-log", () => ({ debugLog: () => {} }));
vi.mock("../../../src/lib/auth/client", () => ({
  createAppAuthClient: (id: string | null) => {
    mocks.createClient(id);
    return { oneTap: mocks.oneTap };
  },
}));

import { OneTap } from "../../../src/components/layout/auth/OneTap";
import { configureHost } from "../../../src/host/config";
import { cleanup, flush, installDomShims, mount } from "../../helpers/dom";

type OneTapOptions = {
  callbackURL: string;
  fetchOptions: { onError: (ctx: { error?: { code?: string; message?: string }; response?: { status: number } }) => void };
  onPromptNotification: (n?: unknown) => void;
};
const lastOptions = () => mocks.oneTap.mock.calls.at(-1)![0] as OneTapOptions;

beforeAll(() => installDomShims());
beforeEach(() => {
  mocks.session = { isAuthenticated: false, isLoading: false };
  mocks.providers = { providers: ["google"], googleClientId: "client-123", isLoading: false };
  mocks.pathname = "/research";
  mocks.oneTap.mockResolvedValue(undefined);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  configureHost({});
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("OneTap", () => {
  it("prompts a signed-out visitor once, returning to the current page", async () => {
    mount(<OneTap />);
    await flush();
    expect(mocks.createClient).toHaveBeenCalledWith("client-123");
    expect(mocks.oneTap).toHaveBeenCalledTimes(1);
    expect(lastOptions().callbackURL).toBe("/research");
  });

  it("renders nothing visible", async () => {
    const view = mount(<OneTap />);
    await flush();
    expect(view.container.innerHTML).toBe("");
  });

  it("does nothing when the host turns One Tap off", async () => {
    configureHost({ oneTap: false });
    mount(<OneTap />);
    await flush();
    expect(mocks.oneTap).not.toHaveBeenCalled();
  });

  it.each([
    ["while the session loads", () => (mocks.session = { isAuthenticated: false, isLoading: true })],
    ["for a signed-in visitor", () => (mocks.session = { isAuthenticated: true, isLoading: false })],
    ["while providers load", () => (mocks.providers = { providers: ["google"], googleClientId: "id", isLoading: true })],
    ["without a Google provider", () => (mocks.providers = { providers: ["github"], googleClientId: "id", isLoading: false })],
    ["without a client id", () => (mocks.providers = { providers: ["google"], googleClientId: null, isLoading: false })],
  ])("does not prompt %s", async (_label, arrange) => {
    arrange();
    mount(<OneTap />);
    await flush();
    expect(mocks.oneTap).not.toHaveBeenCalled();
  });

  it("does not prompt twice for the same navigation, but prompts again on a new path", async () => {
    const view = mount(<OneTap />);
    await flush();
    view.rerender(<OneTap />);
    await flush();
    expect(mocks.oneTap).toHaveBeenCalledTimes(1);

    mocks.pathname = "/videos";
    view.rerender(<OneTap />);
    await flush();
    expect(mocks.oneTap).toHaveBeenCalledTimes(2);
    expect(lastOptions().callbackURL).toBe("/videos");
  });

  it("stops prompting for the page load once Google settles on a non-retryable outcome", async () => {
    const view = mount(<OneTap />);
    await flush();
    lastOptions().onPromptNotification({ isDismissedMoment: () => true, getDismissedReason: () => "credential_returned" });
    mocks.pathname = "/videos";
    view.rerender(<OneTap />);
    await flush();
    expect(mocks.oneTap).toHaveBeenCalledTimes(1);
  });

  it("keeps prompting on later pages after a retryable dismissal", async () => {
    const view = mount(<OneTap />);
    await flush();
    lastOptions().onPromptNotification({ isDismissedMoment: () => true, getDismissedReason: () => "flow_restarted" });
    mocks.pathname = "/videos";
    view.rerender(<OneTap />);
    await flush();
    expect(mocks.oneTap).toHaveBeenCalledTimes(2);
  });

  it("treats an empty FedCM notification as final", async () => {
    const view = mount(<OneTap />);
    await flush();
    lastOptions().onPromptNotification(undefined);
    mocks.pathname = "/next";
    view.rerender(<OneTap />);
    await flush();
    expect(mocks.oneTap).toHaveBeenCalledTimes(1);
  });

  it("logs a server rejection and stops prompting", async () => {
    const view = mount(<OneTap />);
    await flush();
    lastOptions().fetchOptions.onError({ error: { code: "BAD", message: "no" }, response: { status: 401 } });
    expect(console.error).toHaveBeenCalledWith("[one-tap] sign-in rejected by the server:", {
      status: 401,
      code: "BAD",
      message: "no",
    });
    mocks.pathname = "/next";
    view.rerender(<OneTap />);
    await flush();
    expect(mocks.oneTap).toHaveBeenCalledTimes(1);
  });

  it("copes with a rejection that carries no response or error", async () => {
    mount(<OneTap />);
    await flush();
    lastOptions().fetchOptions.onError({});
    expect(console.error).toHaveBeenCalledWith("[one-tap] sign-in rejected by the server:", {
      status: undefined,
      code: undefined,
      message: undefined,
    });
  });

  it("reports an unexpected failure and retries on the next navigation", async () => {
    mocks.oneTap.mockRejectedValueOnce(new Error("misconfigured"));
    const view = mount(<OneTap />);
    await flush();
    expect(console.error).toHaveBeenCalledWith("[one-tap] prompt failed:", expect.any(Error));
    mocks.pathname = "/other";
    view.rerender(<OneTap />);
    await flush();
    expect(mocks.oneTap).toHaveBeenCalledTimes(2);
  });

  it("keeps benign browser rejections off the error console", async () => {
    const abort = new Error("aborted");
    abort.name = "AbortError";
    mocks.oneTap.mockRejectedValueOnce(abort);
    mount(<OneTap />);
    await flush();
    expect(console.error).not.toHaveBeenCalled();
  });

  it("does not start a second prompt while one is still in flight", async () => {
    mocks.oneTap.mockReturnValueOnce(new Promise(() => {}));
    const view = mount(<OneTap />);
    await flush();
    mocks.pathname = "/other";
    view.rerender(<OneTap />);
    await flush();
    expect(mocks.oneTap).toHaveBeenCalledTimes(1);
  });
});
