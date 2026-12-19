/** @vitest-environment jsdom */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  search: new URLSearchParams(),
  replace: vi.fn(),
  verify: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mocks.replace }),
  useSearchParams: () => mocks.search,
}));
vi.mock("../../src/lib/auth/client", () => ({ authClient: { oneTimeToken: { verify: mocks.verify } } }));

import NativeCallbackPage from "../../src/routes/auth/native-callback/page";
import { bodyText, cleanup, flush, installDomShims, mount } from "../helpers/dom";

beforeAll(() => installDomShims());
beforeEach(() => {
  mocks.search = new URLSearchParams();
  mocks.verify.mockResolvedValue({ error: null });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("native sign-in callback page", () => {
  it("verifies the one-time token and sends the user home", async () => {
    mocks.search = new URLSearchParams({ token: "abc123" });
    mount(<NativeCallbackPage />);
    expect(bodyText()).toContain("Finishing sign-in…");
    await flush();
    expect(mocks.verify).toHaveBeenCalledWith({ token: "abc123" });
    expect(mocks.replace).toHaveBeenCalledWith("/");
  });

  it("explains an invalid link straight away when no token is present", async () => {
    mount(<NativeCallbackPage />);
    await flush();
    expect(bodyText()).toContain("This sign-in link is no longer valid.");
    expect(mocks.verify).not.toHaveBeenCalled();
    expect(mocks.replace).not.toHaveBeenCalled();
  });

  it("treats an empty token the same as a missing one", async () => {
    mocks.search = new URLSearchParams({ token: "" });
    mount(<NativeCallbackPage />);
    await flush();
    expect(bodyText()).toContain("no longer valid");
    expect(mocks.verify).not.toHaveBeenCalled();
  });

  it("reports an expired or rejected token and stays on the page", async () => {
    mocks.search = new URLSearchParams({ token: "stale" });
    mocks.verify.mockResolvedValue({ error: { message: "expired" } });
    mount(<NativeCallbackPage />);
    await flush();
    expect(bodyText()).toContain("This sign-in link is no longer valid.");
    expect(bodyText()).toContain("Continue in your browser");
    expect(console.error).toHaveBeenCalled();
    expect(mocks.replace).not.toHaveBeenCalled();
  });

  it("does nothing with a verification that finishes after unmount", async () => {
    mocks.search = new URLSearchParams({ token: "late" });
    let finish!: (value: unknown) => void;
    mocks.verify.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const view = mount(<NativeCallbackPage />);
    await flush(1);
    view.unmount();
    finish({ error: null });
    await flush();
    expect(mocks.replace).not.toHaveBeenCalled();
  });
});
