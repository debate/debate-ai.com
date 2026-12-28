/** @vitest-environment jsdom */
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

vi.mock("next/navigation", () => ({
  usePathname: () => "/videos",
  useRouter: () => ({ push: vi.fn(), prefetch: vi.fn() }),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("../../../src/lib/hooks/useSession", () => ({
  useSession: () => ({ user: { id: "u1", name: "Ada", email: "ada@example.com" }, isAuthenticated: true, isLoading: false }),
}));
vi.mock("../../../src/lib/auth/use-sign-out", () => ({ useSignOut: () => vi.fn() }));
vi.mock("../../../src/components/layout/command-palette/GlobalCommandPalette", () => ({
  openGlobalCommandPalette: vi.fn(),
}));
vi.mock("../../../src/components/layout/app-sidebar/account-switcher", () => ({
  useDeviceAccounts: () => ({ accounts: [{ userId: "u1" }], refresh: vi.fn() }),
  AccountSwitcherSubmenu: () => null,
}));
vi.mock("@debate-ai/team-collaboration", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@debate-ai/team-collaboration")>()),
  useAccountNotifications: () => ({ notifications: [], unreadCount: 0, markRead: vi.fn(), markAllRead: vi.fn() }),
}));

import { SettingsMenu } from "../../../src/components/layout/CategoryDock";
import { NavUser } from "../../../src/components/layout/app-sidebar/nav-user";
import { resetAdminUserCountCache } from "../../../src/lib/admin/use-admin-user-count";
import { DropdownMenu, DropdownMenuTrigger } from "../../../src/ui/primitives/dropdown-menu";
import { cleanup, flush, installDomShims, mockFetch, mount, type Route } from "../../helpers/dom";

beforeAll(() => installDomShims());
beforeEach(() => resetAdminUserCountCache());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function openMenu() {
  mount(
    <DropdownMenu open>
      <DropdownMenuTrigger>menu</DropdownMenuTrigger>
      <SettingsMenu side="bottom" onSignIn={() => {}} />
    </DropdownMenu>,
  );
}

const adminItem = () =>
  [...document.querySelectorAll<HTMLElement>("[role='menuitem']")].find((el) => el.textContent?.startsWith("Admin"));

const adminMe: Route = {
  method: "GET",
  match: "/api/admin/me",
  respond: { role: "admin", isAdmin: true, isModerator: false, canEditContent: true },
};
const overview = (users: number): Route => ({
  method: "GET",
  match: "/api/admin/overview",
  respond: { stats: { users, files: 2, publishedVideos: 3, stagedVideos: 4 }, recentUsers: [] },
});

describe("user menu Admin row", () => {
  it("shows the total user count as a badge next to Admin for an admin", async () => {
    const { calls } = mockFetch([adminMe, overview(1249)]);
    openMenu();
    await flush();

    const item = adminItem()!;
    expect(item).toBeTruthy();
    expect(item.textContent).toBe("Admin1,249");
    expect(item.querySelector("[data-testid='user-count-badge']")?.textContent).toBe("1,249");
    expect(calls.filter((c) => c.url.includes("/api/admin/overview"))).toHaveLength(1);
  });

  it("shows no badge, and asks for no count, for a moderator", async () => {
    const { calls } = mockFetch([
      { method: "GET", match: "/api/admin/me", respond: { role: "moderator", isAdmin: false, isModerator: true, canEditContent: true } },
      overview(49),
    ]);
    openMenu();
    await flush();

    expect(adminItem()?.textContent).toBe("Admin");
    expect(calls.some((c) => c.url.includes("/api/admin/overview"))).toBe(false);
  });

  it("shows no Admin row at all for a regular user", async () => {
    mockFetch([{ method: "GET", match: "/api/admin/me", respond: { role: null, isAdmin: false, isModerator: false, canEditContent: false } }, overview(49)]);
    openMenu();
    await flush();

    expect(adminItem()).toBeUndefined();
  });

  it("leaves the Admin row without a badge when the count request fails", async () => {
    mockFetch([adminMe, { method: "GET", match: "/api/admin/overview", respond: { error: "boom" }, status: 500 }]);
    openMenu();
    await flush();

    expect(adminItem()?.textContent).toBe("Admin");
    expect(document.querySelector("[data-testid='user-count-badge']")).toBeNull();
  });

  it("leaves the Admin row without a badge when the count request throws", async () => {
    mockFetch([adminMe]);
    const base = globalThis.fetch;
    globalThis.fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
      String(input).includes("/api/admin/overview") ? Promise.reject(new Error("offline")) : base(input, init),
    ) as unknown as typeof fetch;
    openMenu();
    await flush();

    expect(adminItem()?.textContent).toBe("Admin");
  });
});

async function openNavUserMenu(compact = false) {
  mount(<NavUser compact={compact} />);
  await flush();
  const trigger = document.querySelector<HTMLButtonElement>("button[aria-haspopup='menu']")!;
  act(() => {
    trigger.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, cancelable: true, button: 0 }));
  });
  await flush();
}

describe("sidebar NavUser menu Admin row", () => {
  it.each([false, true])("shows the Admin row with total user count badge for an admin (compact=%s)", async (compact) => {
    const { calls } = mockFetch([adminMe, overview(1249)]);
    await openNavUserMenu(compact);

    const item = adminItem()!;
    expect(item).toBeTruthy();
    expect(item.getAttribute("href")).toBe("/admin");
    expect(item.textContent).toBe("Admin1,249");
    expect(item.querySelector("[data-testid='user-count-badge']")?.textContent).toBe("1,249");
    expect(calls.filter((c) => c.url.includes("/api/admin/overview"))).toHaveLength(1);
  });

  it("shows Admin without a badge, and skips /api/admin/overview, for a moderator", async () => {
    const { calls } = mockFetch([
      { method: "GET", match: "/api/admin/me", respond: { role: "moderator", isAdmin: false, isModerator: true, canEditContent: true } },
      overview(49),
    ]);
    await openNavUserMenu();

    expect(adminItem()?.textContent).toBe("Admin");
    expect(document.querySelector("[data-testid='user-count-badge']")).toBeNull();
    expect(calls.some((c) => c.url.includes("/api/admin/overview"))).toBe(false);
  });

  it("shows no Admin row for a regular user", async () => {
    mockFetch([
      { method: "GET", match: "/api/admin/me", respond: { role: null, isAdmin: false, isModerator: false, canEditContent: false } },
      overview(49),
    ]);
    await openNavUserMenu();

    expect(adminItem()).toBeUndefined();
  });

  it("leaves the Admin row without a badge when the count request fails", async () => {
    mockFetch([adminMe, { method: "GET", match: "/api/admin/overview", respond: { error: "boom" }, status: 500 }]);
    await openNavUserMenu();

    expect(adminItem()?.textContent).toBe("Admin");
    expect(document.querySelector("[data-testid='user-count-badge']")).toBeNull();
  });

  it("deduplicates concurrent /api/admin/me and /api/admin/overview calls across dock and sidebar menus", async () => {
    const { calls } = mockFetch([adminMe, overview(812)]);
    mount(
      <>
        <DropdownMenu open>
          <DropdownMenuTrigger>dock</DropdownMenuTrigger>
          <SettingsMenu side="bottom" onSignIn={() => {}} />
        </DropdownMenu>
        <NavUser />
      </>,
    );
    await flush();

    expect(calls.filter((c) => c.url.includes("/api/admin/me"))).toHaveLength(1);
    expect(calls.filter((c) => c.url.includes("/api/admin/overview"))).toHaveLength(1);
  });
});
