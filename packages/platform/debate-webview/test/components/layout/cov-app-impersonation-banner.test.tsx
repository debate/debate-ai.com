/** @vitest-environment jsdom */
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  data: null as unknown,
  stop: vi.fn(),
}));

vi.mock("../../../src/lib/auth/client", () => ({ authClient: { useSession: () => ({ data: mocks.data }) } }));
vi.mock("../../../src/lib/auth/impersonation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../src/lib/auth/impersonation")>()),
  stopImpersonating: mocks.stop,
}));

import { ImpersonationBanner } from "../../../src/components/layout/auth/ImpersonationBanner";
import { bodyText, button, cleanup, clickAsync, flush, installDomShims, mount } from "../../helpers/dom";

beforeAll(() => installDomShims());
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const impersonating = (user: Record<string, unknown>) => ({ session: { impersonatedBy: "admin-1" }, user });

describe("ImpersonationBanner", () => {
  it("is absent for an ordinary session", () => {
    mocks.data = { session: {}, user: { email: "a@b.c" } };
    mount(<ImpersonationBanner />);
    expect(document.body.textContent).toBe("");
  });

  it("is absent with no session at all", () => {
    mocks.data = null;
    mount(<ImpersonationBanner />);
    expect(document.querySelector("[data-impersonation-banner]")).toBeNull();
  });

  it("names the impersonated account by email, falling back to name and a generic label", () => {
    mocks.data = impersonating({ email: "student@school.edu", name: "Student" });
    const view = mount(<ImpersonationBanner />);
    expect(bodyText()).toContain("Signed in as student@school.edu (impersonating)");
    mocks.data = impersonating({ name: "Student" });
    view.rerender(<ImpersonationBanner />);
    expect(bodyText()).toContain("Signed in as Student");
    mocks.data = impersonating({});
    view.rerender(<ImpersonationBanner />);
    expect(bodyText()).toContain("Signed in as another user");
  });

  it("returns to the admin account when asked", async () => {
    mocks.data = impersonating({ email: "s@x.y" });
    let resolve!: () => void;
    mocks.stop.mockReturnValue(new Promise<void>((r) => (resolve = r)));
    mount(<ImpersonationBanner />);
    await clickAsync(button("Return to admin"));
    expect(mocks.stop).toHaveBeenCalledTimes(1);
    expect(button("Returning").disabled).toBe(true);
    resolve();
    await flush();
  });

  it("shows the failure and lets the admin retry", async () => {
    mocks.data = impersonating({ email: "s@x.y" });
    mocks.stop.mockRejectedValueOnce(new Error("Failed to stop impersonating"));
    mount(<ImpersonationBanner />);
    await clickAsync(button("Return to admin"));
    expect(bodyText()).toContain("Failed to stop impersonating");
    expect(button("Return to admin").disabled).toBe(false);
  });
});
