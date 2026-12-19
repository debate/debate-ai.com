/** @vitest-environment jsdom */
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  pathname: "/tools",
  push: vi.fn(),
  isMobile: false,
  session: { user: null as null | Record<string, any>, isAuthenticated: false, isLoading: false },
  signOut: vi.fn(),
  accounts: null as null | Array<{ userId: string }>,
  refresh: vi.fn(),
  deviceAccountsEnabled: vi.fn(),
  switcher: { current: null as null | Record<string, any> },
  openReferralDialog: vi.fn(),
  feed: {
    notifications: [] as Array<{ id: number; title: string; body?: string; link?: string; readAt?: string | null }>,
    unreadCount: 0,
    markRead: vi.fn(),
    markAllRead: vi.fn(),
  },
  notificationsArgs: vi.fn(),
  theme: {
    mounted: true,
    mode: "dark",
    colorTheme: "ocean",
    customThemes: [] as Array<{ id: string; name: string }>,
    setMode: vi.fn(),
    handleThemeChange: vi.fn(),
    handleThemePreview: vi.fn(),
    handlePreviewEnd: vi.fn(),
    refreshCustomThemes: vi.fn(),
    removeCustomTheme: vi.fn(),
  },
  login: [] as Array<Record<string, any>>,
}));

vi.mock("next/navigation", () => ({
  usePathname: () => mocks.pathname,
  useRouter: () => ({ push: mocks.push }),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("../../../src/ui/hooks/use-mobile", () => ({ useIsMobile: () => mocks.isMobile }));
vi.mock("../../../src/lib/hooks/useSession", () => ({ useSession: () => mocks.session }));
vi.mock("../../../src/lib/auth/use-sign-out", () => ({ useSignOut: () => mocks.signOut }));
vi.mock("../../../src/components/layout/auth/LoginDialog", () => ({
  LoginDialog: (props: Record<string, any>) => {
    mocks.login.push(props);
    return <div data-testid={props.addAccount ? "add-account" : "login"} data-open={String(props.open)} />;
  },
}));
vi.mock("../../../src/components/layout/app-sidebar/account-switcher", () => ({
  useDeviceAccounts: (enabled: boolean) => {
    mocks.deviceAccountsEnabled(enabled);
    return { accounts: mocks.accounts, refresh: mocks.refresh };
  },
  AccountSwitcherSubmenu: (props: Record<string, any>) => {
    mocks.switcher.current = props;
    return <div data-testid="switcher" />;
  },
}));
vi.mock("../../../src/components/theme/ThemeDropdown", () => ({
  themeNames: ["modern-minimal", "ocean"],
  themeColors: { "modern-minimal": { primary: "#111", secondary: "#eee" }, ocean: { primary: "#036", secondary: "#9cf" } },
  formatThemeName: (name: string) => name.toUpperCase(),
  swatchesForTheme: () => ({ primary: "#111", secondary: "#eee" }),
  useThemeState: () => mocks.theme,
}));
vi.mock("../../../src/components/theme/CustomThemeMenuSection", () => ({
  useCustomThemeEditor: () => ({ openCreate: vi.fn(), openEdit: vi.fn(), dialog: null }),
  CustomThemeRowActions: ({ theme }: { theme: { name: string } }) => <span>{theme.name}</span>,
  CreateCustomThemeItemContent: () => <span>Custom theme…</span>,
}));
vi.mock("../../../src/lib/referrals/referral-dialog", () => ({
  openReferralDialog: () => mocks.openReferralDialog(),
}));
vi.mock("@debate-ai/team-collaboration", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@debate-ai/team-collaboration")>()),
  useAccountNotifications: (enabled: boolean, options: unknown) => {
    mocks.notificationsArgs(enabled, options);
    return mocks.feed;
  },
}));

import { NavUser } from "../../../src/components/layout/app-sidebar/nav-user";
import { SIDEBAR_MENU_SECTIONS, SITE_LINKS } from "../../../src/lib/nav/dock-menu-sections";
import { bodyText, button, click, cleanup, flush, installDomShims, keyDown, mount } from "../../helpers/dom";

const user = { id: "u1", name: "Ada Lovelace", email: "ada@example.com", image: null as string | null };
const trigger = () => document.querySelector<HTMLButtonElement>("button[aria-haspopup=menu]")!;
const items = () => [...document.querySelectorAll<HTMLElement>("[role=menuitem]")];
const item = (text: string | RegExp) =>
  items().find((el) => (typeof text === "string" ? el.textContent?.trim() === text : text.test(el.textContent ?? "")));
function selectItem(text: string | RegExp) {
  const el = item(text);
  if (!el) throw new Error(`No menu item ${String(text)}`);
  click(el);
}
async function openMenu() {
  act(() => {
    trigger().dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, cancelable: true, button: 0 }));
  });
  await flush();
}
async function openSub(label: string | RegExp) {
  keyDown(item(label)!, "ArrowRight");
  await flush();
}

beforeAll(() => installDomShims());
beforeEach(() => {
  mocks.pathname = "/tools";
  mocks.isMobile = false;
  mocks.session = { user: { ...user }, isAuthenticated: true, isLoading: false };
  mocks.accounts = null;
  mocks.feed.notifications = [];
  mocks.feed.unreadCount = 0;
  mocks.theme.mounted = true;
  mocks.theme.mode = "dark";
  mocks.login.length = 0;
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("NavUser — session states", () => {
  it("shows a disabled placeholder while the session loads", async () => {
    mocks.session = { user: null, isAuthenticated: false, isLoading: true };
    mount(<NavUser />);
    expect(bodyText()).toBe("Checking session…");
    expect(document.querySelector("button")!.disabled).toBe(true);
  });

  it("offers Sign in to a guest, opening the dialog in place", async () => {
    mocks.session = { user: null, isAuthenticated: false, isLoading: false };
    mount(<NavUser />);
    expect(document.querySelector("[data-testid=login]")!.getAttribute("data-open")).toBe("false");
    click(button("Sign in"));
    expect(document.querySelector("[data-testid=login]")!.getAttribute("data-open")).toBe("true");
  });

  it("treats an authenticated session without a user as signed out", async () => {
    mocks.session = { user: null, isAuthenticated: true, isLoading: false };
    mount(<NavUser />);
    expect(bodyText()).toContain("Sign in");
  });

  it("gives a guest the site links in a small menu, external ones in a new tab", async () => {
    mocks.session = { user: null, isAuthenticated: false, isLoading: false };
    mocks.isMobile = true;
    mount(<NavUser />);
    keyDown(document.querySelector("[aria-label='Site links']")!, "Enter");
    const external = SITE_LINKS.find((l) => l.url.startsWith("http"))!;
    const anchor = [...document.querySelectorAll("a")].find((a) => a.getAttribute("href") === external.url)!;
    expect(anchor.getAttribute("target")).toBe("_blank");
    expect(anchor.getAttribute("rel")).toBe("noopener noreferrer");
    const internal = SITE_LINKS.find((l) => !l.url.startsWith("http") && !l.hardNavigate);
    if (internal) {
      selectItem(internal.text);
      expect(mocks.push).toHaveBeenCalledWith(internal.url);
    }
  });
});

describe("NavUser — signed-in menu", () => {
  it("shows the display name (never the address) on the row", async () => {
    mount(<NavUser />);
    expect(trigger().textContent).toContain("Ada");
    expect(trigger().textContent).not.toContain("ada@example.com");
  });

  it("uses the avatar initial from the account label", async () => {
    mocks.session = { user: { id: "u2", email: "zed@example.com" }, isAuthenticated: true, isLoading: false };
    mount(<NavUser />);
    expect(document.body.textContent).toMatch(/Z/i);
  });

  it("polls notifications quietly (no toasts) and loads device accounts only while the menu is open", async () => {
    mount(<NavUser />);
    expect(mocks.notificationsArgs).toHaveBeenLastCalledWith(true, { toastOnArrival: false });
    expect(mocks.deviceAccountsEnabled).toHaveBeenLastCalledWith(false);
    await openMenu();
    expect(mocks.deviceAccountsEnabled).toHaveBeenLastCalledWith(true);
  });

  it("badges the unread count, capped at 9+, with a screen-reader summary", async () => {
    mocks.feed.unreadCount = 4;
    const view = mount(<NavUser />);
    expect(trigger().textContent).toContain("4");
    expect(trigger().querySelector(".sr-only")!.textContent).toBe("4 unread notifications");
    mocks.feed.unreadCount = 25;
    view.rerender(<NavUser />);
    expect(trigger().textContent).toContain("9+");
  });

  it("shows the account header with the email, and links Settings for the current route", async () => {
    mocks.pathname = "/doc";
    mount(<NavUser />);
    await openMenu();
    expect(bodyText()).toContain("ada@example.com");
    const settings = [...document.querySelectorAll("a")].find((a) => a.textContent === "Settings")!;
    expect(settings.getAttribute("href")).toBe("/settings?category=research-account");
  });

  it("labels the referral entry Referral Earn $5 and opens the referral dialog", async () => {
    mount(<NavUser />);
    await openMenu();
    expect(item("Referral Earn $5")).toBeTruthy();
    expect(item(/Refer friends/)).toBeUndefined();
    selectItem("Referral Earn $5");
    expect(mocks.openReferralDialog).toHaveBeenCalledTimes(1);
  });

  it("omits the email line when the account has none", async () => {
    mocks.session = { user: { id: "u3", name: "Grace" }, isAuthenticated: true, isLoading: false };
    mount(<NavUser />);
    await openMenu();
    expect(bodyText()).not.toContain("@");
  });

  it("signs out, saying 'Sign out' for one account and 'all accounts' for several", async () => {
    mount(<NavUser />);
    await openMenu();
    expect(item("Sign out")).toBeTruthy();
    selectItem("Sign out");
    expect(mocks.signOut).toHaveBeenCalledTimes(1);
  });

  it("says 'Sign out of all accounts' when several are signed in on the device", async () => {
    mocks.accounts = [{ userId: "u1" }, { userId: "u2" }];
    mount(<NavUser />);
    await openMenu();
    expect(item("Sign out of all accounts")).toBeTruthy();
  });

  it("wires the account switcher: refresh after a change and a separate add-account dialog", async () => {
    mount(<NavUser />);
    await openMenu();
    const props = mocks.switcher.current!;
    expect(props.currentUserId).toBe("u1");
    act(() => props.onChanged());
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
    expect(document.querySelector("[data-testid=add-account]")!.getAttribute("data-open")).toBe("false");
    act(() => props.onAddAccount());
    expect(document.querySelector("[data-testid=add-account]")!.getAttribute("data-open")).toBe("true");
  });
});

describe("NavUser — notifications submenu", () => {
  const note = (id: number, extra: Record<string, unknown> = {}) => ({ id, title: `Note ${id}`, readAt: null, ...extra });

  it("says everyone is caught up when nothing is unread", async () => {
    mocks.feed.notifications = [note(1, { readAt: "2024-01-01" })];
    mount(<NavUser />);
    await openMenu();
    await openSub(/^Notifications/);
    expect(bodyText()).toContain("You're all caught up.");
    expect(item(/Clear all/)).toBeUndefined();
    expect([...document.querySelectorAll("a")].some((a) => a.getAttribute("href") === "/notifications")).toBe(true);
  });

  it("lists unread items only, opening one marks it read and follows its link", async () => {
    mocks.feed.notifications = [note(1, { link: "/inbox/1", body: "Details" }), note(2, { readAt: "x" }), note(3)];
    mount(<NavUser />);
    await openMenu();
    await openSub(/^Notifications/);
    expect(bodyText()).toContain("Note 1");
    expect(bodyText()).toContain("Details");
    expect(bodyText()).not.toContain("Note 2");
    selectItem(/Note 1/);
    expect(mocks.feed.markRead).toHaveBeenCalledWith(1);
    expect(mocks.push).toHaveBeenCalledWith("/inbox/1");
  });

  it("does not navigate for a notification without a link", async () => {
    mocks.feed.notifications = [note(3)];
    mount(<NavUser />);
    await openMenu();
    await openSub(/^Notifications/);
    selectItem(/Note 3/);
    expect(mocks.feed.markRead).toHaveBeenCalledWith(3);
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it("clears a single notification from its X without opening it", async () => {
    mocks.feed.notifications = [note(1, { link: "/inbox/1" })];
    mount(<NavUser />);
    await openMenu();
    await openSub(/^Notifications/);
    click(document.querySelector("[aria-label='Clear notification']")!);
    expect(mocks.feed.markRead).toHaveBeenCalledWith(1);
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it("clears everything at once", async () => {
    mocks.feed.notifications = [note(1), note(2)];
    mount(<NavUser />);
    await openMenu();
    await openSub(/^Notifications/);
    selectItem(/Clear all/);
    expect(mocks.feed.markAllRead).toHaveBeenCalledTimes(1);
  });
});

describe("NavUser — theme submenu", () => {
  it("marks the current mode and colour theme, and changes them", async () => {
    mount(<NavUser />);
    await openMenu();
    await openSub("Theme");
    expect(item(/^Dark/)!.querySelector("svg:last-child")).toBeTruthy();
    expect(item(/^Light/)!.querySelectorAll("svg")).toHaveLength(1);
    selectItem(/^Light/);
    expect(mocks.theme.setMode).toHaveBeenLastCalledWith("light");
    selectItem(/^System/);
    expect(mocks.theme.setMode).toHaveBeenLastCalledWith("system");
    const modern = item("MODERN-MINIMAL")!;
    click(modern);
    expect(mocks.theme.handleThemeChange).toHaveBeenCalledWith("modern-minimal");
  });

  it("previews a colour theme on hover and restores it when the pointer leaves", async () => {
    mount(<NavUser />);
    await openMenu();
    await openSub("Theme");
    const modern = item(/MODERN-MINIMAL/)!;
    act(() => {
      modern.dispatchEvent(new MouseEvent("mouseover", { bubbles: true, relatedTarget: document.body }));
    });
    expect(mocks.theme.handleThemePreview).toHaveBeenCalledWith("modern-minimal");
    act(() => {
      modern.dispatchEvent(new MouseEvent("mouseout", { bubbles: true, relatedTarget: document.body }));
    });
    expect(mocks.theme.handlePreviewEnd).toHaveBeenCalled();
  });

  it("shows no mode check before the theme state has mounted", async () => {
    mocks.theme.mounted = false;
    mount(<NavUser />);
    await openMenu();
    await openSub("Theme");
    expect(item(/^Dark/)!.querySelectorAll("svg")).toHaveLength(1);
  });
});

describe("NavUser — Navigation submenu", () => {
  it("lists Debate, Research, Learn and Site Links under Navigation", async () => {
    mount(<NavUser />);
    await openMenu();
    await openSub("Navigation");
    for (const section of SIDEBAR_MENU_SECTIONS) {
      expect(item(section.title)).toBeTruthy();
    }
    expect(item("Site Links")).toBeTruthy();
  });

  it("routes a sidebar destination through the router", async () => {
    mount(<NavUser />);
    await openMenu();
    await openSub("Navigation");
    const section = SIDEBAR_MENU_SECTIONS[0];
    await openSub(section.title);
    selectItem(section.links[0].title);
    expect(mocks.push).toHaveBeenCalledWith(section.links[0].href);
  });

  it("routes in-app site links through the router and opens outside ones in a new tab", async () => {
    mount(<NavUser />);
    await openMenu();
    await openSub("Navigation");
    await openSub("Site Links");
    const external = SITE_LINKS.find((l) => l.url.startsWith("http"))!;
    const anchor = [...document.querySelectorAll("a")].find((a) => a.getAttribute("href") === external.url)!;
    expect(anchor.getAttribute("target")).toBe("_blank");
    const hard = SITE_LINKS.find((l) => !l.url.startsWith("http") && l.hardNavigate);
    if (hard) {
      const link = [...document.querySelectorAll("a")].find((a) => a.getAttribute("href") === hard.url)!;
      expect(link.getAttribute("target")).toBe("_self");
      expect(link.getAttribute("rel")).toBeNull();
    }
    const internal = SITE_LINKS.find((l) => !l.url.startsWith("http") && !l.hardNavigate);
    if (internal) {
      selectItem(internal.text);
      expect(mocks.push).toHaveBeenCalledWith(internal.url);
    }
  });
});

describe("NavUser — compact", () => {
  it("shows only the avatar as the trigger, labelled with the account's name", async () => {
    mount(<NavUser compact />)
    expect(trigger().textContent).not.toContain("Ada")
    expect(trigger().getAttribute("aria-label")).toBe("Account menu, Ada Lovelace")
    expect(trigger().className).toContain("size-10")
  })

  it("opens the same account menu as the full row", async () => {
    mount(<NavUser compact />)
    await openMenu()
    expect(bodyText()).toContain("ada@example.com")
    expect(item("Settings")).toBeDefined()
    expect(item("Sign out")).toBeDefined()
  })

  it("is an icon-only Sign in button for a guest, opening the dialog in place", async () => {
    mocks.session = { user: null, isAuthenticated: false, isLoading: false }
    mount(<NavUser compact />)
    click(document.querySelector("button[aria-label='Sign in']")!)
    expect(document.querySelector("[data-testid=login]")!.getAttribute("data-open")).toBe("true")
  })

  it("keeps a disabled placeholder while the session loads", async () => {
    mocks.session = { user: null, isAuthenticated: false, isLoading: true }
    mount(<NavUser compact />)
    expect(document.querySelector("button")!.disabled).toBe(true)
  })
})
