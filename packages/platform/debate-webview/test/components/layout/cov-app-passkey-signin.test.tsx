/** @vitest-environment jsdom */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  passkey: vi.fn(),
  toast: { error: vi.fn() },
}));

vi.mock("../../../src/lib/auth/client", () => ({ authClient: { signIn: { passkey: mocks.passkey } } }));
vi.mock("sonner", () => ({ toast: mocks.toast }));

import { PasskeySignIn } from "../../../src/components/layout/auth/PasskeySignIn";
import { button, cleanup, clickAsync, flush, installDomShims, mount } from "../../helpers/dom";

const win = window as unknown as { PublicKeyCredential?: unknown };
const originalLocation = window.location;

beforeAll(() => installDomShims());
beforeEach(() => {
  win.PublicKeyCredential = class {};
  vi.spyOn(console, "error").mockImplementation(() => {});
  // jsdom cannot navigate; capture the assignment instead.
  Object.defineProperty(window, "location", {
    configurable: true,
    value: { href: "http://localhost/login" },
  });
});
afterEach(() => {
  cleanup();
  delete win.PublicKeyCredential;
  Object.defineProperty(window, "location", { configurable: true, value: originalLocation });
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("PasskeySignIn", () => {
  it("renders nothing where WebAuthn is unavailable", async () => {
    delete win.PublicKeyCredential;
    mount(<PasskeySignIn callbackURL="/" />);
    await flush();
    expect(document.body.textContent).toBe("");
  });

  it("offers the button where WebAuthn exists", async () => {
    mount(<PasskeySignIn callbackURL="/" />);
    await flush();
    expect(button("Sign in with a passkey").disabled).toBe(false);
  });

  it("does a full load to the callback after a successful ceremony", async () => {
    mocks.passkey.mockResolvedValue({ data: {}, error: null });
    mount(<PasskeySignIn callbackURL="/research" />);
    await clickAsync(button("Sign in with a passkey"));
    expect(mocks.passkey).toHaveBeenCalledTimes(1);
    expect(window.location.href).toBe("/research");
  });

  it("refuses to follow an off-site callback URL", async () => {
    mocks.passkey.mockResolvedValue({ data: {}, error: null });
    mount(<PasskeySignIn callbackURL="https://evil.test/steal" />);
    await clickAsync(button("Sign in with a passkey"));
    expect(window.location.href).toBe("/");
  });

  it("shows the server's message when the ceremony fails, and re-enables the button", async () => {
    mocks.passkey.mockResolvedValue({ error: { message: "No passkey registered" } });
    mount(<PasskeySignIn callbackURL="/" />);
    await clickAsync(button("Sign in with a passkey"));
    expect(mocks.toast.error).toHaveBeenCalledWith("No passkey registered");
    expect(window.location.href).toBe("http://localhost/login");
    expect(button("Sign in with a passkey").disabled).toBe(false);
  });

  it("falls back to a generic message when the error has none", async () => {
    mocks.passkey.mockResolvedValue({ error: {} });
    mount(<PasskeySignIn callbackURL="/" />);
    await clickAsync(button("Sign in with a passkey"));
    expect(mocks.toast.error).toHaveBeenCalledWith("Could not sign in with a passkey.");
  });

  it.each(["The operation was cancelled", "AbortError", "NotAllowedError: not allowed"])(
    "stays quiet when the person closes the browser prompt (%s)",
    async (message) => {
      mocks.passkey.mockResolvedValue({ error: { message } });
      mount(<PasskeySignIn callbackURL="/" />);
      await clickAsync(button("Sign in with a passkey"));
      expect(mocks.toast.error).not.toHaveBeenCalled();
      expect(button("Sign in with a passkey").disabled).toBe(false);
    },
  );

  it("reports an unexpected rejection and recovers", async () => {
    mocks.passkey.mockRejectedValue(new Error("boom"));
    mount(<PasskeySignIn callbackURL="/" />);
    await clickAsync(button("Sign in with a passkey"));
    expect(mocks.toast.error).toHaveBeenCalledWith("Could not sign in with a passkey.");
    expect(console.error).toHaveBeenCalled();
    expect(button("Sign in with a passkey").disabled).toBe(false);
  });

  it("disables the button and says it is waiting while the ceremony runs", async () => {
    let resolve!: (value: unknown) => void;
    mocks.passkey.mockReturnValue(new Promise((r) => (resolve = r)));
    mount(<PasskeySignIn callbackURL="/" />);
    await clickAsync(button("Sign in with a passkey"));
    const waiting = button("Waiting for your passkey");
    expect(waiting.disabled).toBe(true);
    resolve({ error: { message: "cancelled" } });
    await flush();
    expect(button("Sign in with a passkey").disabled).toBe(false);
  });
});
