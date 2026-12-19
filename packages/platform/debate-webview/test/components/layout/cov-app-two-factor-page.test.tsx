/** @vitest-environment jsdom */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  search: new URLSearchParams(),
  verifyTotp: vi.fn(),
  verifyBackupCode: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useSearchParams: () => mocks.search }));
vi.mock("next/image", () => ({
  default: ({ alt }: { alt: string }) => <img alt={alt} />,
}));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock("../../../src/lib/auth/client", () => ({
  authClient: { twoFactor: { verifyTotp: mocks.verifyTotp, verifyBackupCode: mocks.verifyBackupCode } },
}));

import TwoFactorPage from "../../../src/components/layout/auth/TwoFactorPage";
import { bodyText, button, change, click, cleanup, flush, installDomShims, mount, submit, toggle } from "../../helpers/dom";

const originalLocation = window.location;
const input = () => document.querySelector<HTMLInputElement>("#two-factor-code")!;
const verify = () => button("Verify");

beforeAll(() => installDomShims());
beforeEach(() => {
  mocks.search = new URLSearchParams();
  mocks.verifyTotp.mockResolvedValue({ error: null });
  mocks.verifyBackupCode.mockResolvedValue({ error: null });
  Object.defineProperty(window, "location", { configurable: true, value: { href: "http://localhost/login/two-factor" } });
});
afterEach(() => {
  cleanup();
  Object.defineProperty(window, "location", { configurable: true, value: originalLocation });
  vi.clearAllMocks();
});

describe("TwoFactorPage", () => {
  it("asks for the six-digit code and keeps Verify disabled until it is complete", () => {
    mount(<TwoFactorPage />);
    expect(bodyText()).toContain("Enter the 6-digit code from your authenticator app");
    expect(verify().disabled).toBe(true);
    change(input(), "123");
    expect(verify().disabled).toBe(true);
    change(input(), "123456");
    expect(verify().disabled).toBe(false);
  });

  it("strips non-digits and caps the authenticator code at six", () => {
    mount(<TwoFactorPage />);
    change(input(), "12a3-4567890");
    expect(input().value).toBe("123456");
  });

  it("verifies the trimmed code, trusting the device by default, and goes to the callback", async () => {
    mocks.search = new URLSearchParams({ callbackURL: "/research" });
    mount(<TwoFactorPage />);
    change(input(), "123456");
    submit(document.querySelector("form")!);
    await flush();
    expect(mocks.verifyTotp).toHaveBeenCalledWith({ code: "123456", trustDevice: true });
    expect(window.location.href).toBe("/research");
  });

  it("passes the trust-device choice through", async () => {
    mount(<TwoFactorPage />);
    toggle(document.querySelector<HTMLInputElement>("input[type=checkbox]")!);
    change(input(), "654321");
    submit(document.querySelector("form")!);
    await flush();
    expect(mocks.verifyTotp).toHaveBeenCalledWith({ code: "654321", trustDevice: false });
  });

  it("sends an unsafe callback URL to the home page instead", async () => {
    mocks.search = new URLSearchParams({ callbackURL: "https://evil.test" });
    mount(<TwoFactorPage />);
    change(input(), "123456");
    submit(document.querySelector("form")!);
    await flush();
    expect(window.location.href).toBe("/");
  });

  it("explains a wrong code and does not navigate", async () => {
    mocks.verifyTotp.mockResolvedValue({ error: { code: "INVALID_CODE", message: "Invalid code" } });
    mount(<TwoFactorPage />);
    change(input(), "000000");
    submit(document.querySelector("form")!);
    await flush();
    expect(document.querySelector("[role=alert]")?.textContent).toBe("That code didn't match. Try the newest one from your app.");
    expect(window.location.href).toBe("http://localhost/login/two-factor");
    expect(verify().disabled).toBe(false);
  });

  it("tells the person to start over when the pending sign-in expired", async () => {
    mocks.verifyTotp.mockResolvedValue({ error: { message: "Two factor cookie not found" } });
    mount(<TwoFactorPage />);
    change(input(), "000000");
    submit(document.querySelector("form")!);
    await flush();
    expect(bodyText()).toContain("This sign-in timed out. Go back and sign in again.");
  });

  it("switches to backup codes: any text, no length gate, and a one-use error message", async () => {
    mount(<TwoFactorPage />);
    change(input(), "123");
    click(button("Lost your app? Use a backup code"));
    expect(bodyText()).toContain("Enter one of your backup codes");
    expect(input().value).toBe("");
    expect(verify().disabled).toBe(false);
    change(input(), " abcd-efgh ");
    mocks.verifyBackupCode.mockResolvedValue({ error: { message: "bad" } });
    submit(document.querySelector("form")!);
    await flush();
    expect(mocks.verifyBackupCode).toHaveBeenCalledWith({ code: "abcd-efgh", trustDevice: true });
    expect(mocks.verifyTotp).not.toHaveBeenCalled();
    expect(bodyText()).toContain("That backup code didn't work. Each code works only once.");
  });

  it("clears the error and code when switching back to the authenticator app", async () => {
    mocks.verifyTotp.mockResolvedValue({ error: { message: "bad" } });
    mount(<TwoFactorPage />);
    change(input(), "111111");
    submit(document.querySelector("form")!);
    await flush();
    click(button("Lost your app?"));
    click(button("Use your authenticator app instead"));
    expect(document.querySelector("[role=alert]")).toBeNull();
    expect(input().value).toBe("");
  });

  it("links back to sign-in carrying the callback", () => {
    mocks.search = new URLSearchParams({ callbackURL: "/a b?x=1" });
    mount(<TwoFactorPage />);
    const link = [...document.querySelectorAll("a")].find((a) => a.textContent === "Back to sign in")!;
    expect(link.getAttribute("href")).toBe(`/login?callbackURL=${encodeURIComponent("/a b?x=1")}`);
  });
});
