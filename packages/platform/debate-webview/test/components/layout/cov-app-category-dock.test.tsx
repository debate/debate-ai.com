/** @vitest-environment jsdom */
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  pathname: "/debate",
  push: vi.fn(),
  prefetch: vi.fn(),
  session: { user: null as null | { id: string; name?: string; email?: string; image?: string }, isAuthenticated: false, isLoading: false },
  signOut: vi.fn(),
  framed: false,
  sidebarCollapsed: false,
  railExpanded: false,
  sendYouTubeCommand: vi.fn(),
  notifications: vi.fn(),
  contacts: vi.fn(),
  idlePrefetch: vi.fn(() => () => {}),
  openPalette: vi.fn(),
  theme: {
    isDark: false,
    mode: "light",
    colorTheme: "modern-minimal",
    customThemes: [] as Array<{ id: string; name: string }>,
    toggleLightDark: vi.fn(),
    setMode: vi.fn(),
    handleThemeChange: vi.fn(),
    handleThemePreview: vi.fn(),
    handlePreviewEnd: vi.fn(),
    refreshCustomThemes: vi.fn(),
    removeCustomTheme: vi.fn(),
  },
}));

vi.mock("next/navigation", () => ({
  usePathname: () => mocks.pathname,
  useRouter: () => ({ push: mocks.push, prefetch: mocks.prefetch }),
}));
vi.mock("next/image", () => ({ default: ({ alt }: { alt: string }) => <img alt={alt} /> }));
vi.mock("../../../src/lib/hooks/useSession", () => ({ useSession: () => mocks.session }));
vi.mock("../../../src/lib/auth/use-sign-out", () => ({ useSignOut: () => mocks.signOut }));
vi.mock("../../../src/lib/layout/use-framed-document", () => ({ useIsFramedDocument: () => mocks.framed }));
vi.mock("../../../src/lib/nav/dock-idle-prefetch", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../src/lib/nav/dock-idle-prefetch")>()),
  scheduleDockIdlePrefetch: mocks.idlePrefetch,
}));
vi.mock("../../../src/components/layout/command-palette/GlobalCommandPalette", () => ({
  openGlobalCommandPalette: mocks.openPalette,
}));
vi.mock("../../../src/components/layout/MobileSidebarDrawer", () => ({
  MobileSidebarDrawer: ({ open }: { open: boolean }) => <div data-testid="drawer" data-open={String(open)} />,
}));
vi.mock("../../../src/components/layout/auth/LoginDialog", () => ({
  LoginDialog: ({ open }: { open: boolean }) => <div data-testid="login" data-open={String(open)} />,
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
vi.mock("@debate-ai/team-collaboration", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@debate-ai/team-collaboration")>()),
  useAccountNotifications: mocks.notifications,
  useContacts: mocks.contacts,
}));
vi.mock("@debate-ai/videos", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@debate-ai/videos")>()),
  sendYouTubeCommand: mocks.sendYouTubeCommand,
  useCategoryDockState: () => null,
  useSidebarCollapsed: () => mocks.sidebarCollapsed,
  useSidebarRailExpanded: () => mocks.railExpanded,
}));

import { useVideoPlayerStore } from "@debate-ai/videos";
import { CategoryDock, SettingsMenu } from "../../../src/components/layout/CategoryDock";
import { resetAdminUserCountCache } from "../../../src/lib/admin/use-admin-user-count";
import { DOCK_HIDDEN_KEY } from "../../../src/lib/nav/dock-hidden";
import { NAV_ITEMS } from "../../../src/lib/nav/dock-nav-items";
import { OPEN_OWN_SIDEBAR_EVENT } from "../../../src/lib/mobile-sidebar";
import { SIDEBAR_MENU_SECTIONS, SITE_LINKS } from "../../../src/lib/nav/dock-menu-sections";
import { DropdownMenu, DropdownMenuTrigger } from "../../../src/ui/primitives/dropdown-menu";
import { click, cleanup, flush, installDomShims, keyDown, mockFetch, mount } from "../../helpers/dom";

const staff = { method: "GET", match: "/api/admin/me", respond: { canEditContent: true, isAdmin: true } } as const;

function navLinks(scope: ParentNode = document) {
  return [...scope.querySelectorAll<HTMLAnchorElement>("a[href]")].filter((a) => NAV_ITEMS.some((i) => i.href === a.getAttribute("href")));
}
function linkFor(href: string, index = 0) {
  return navLinks().filter((a) => a.getAttribute("href") === href)[index];
}
function press(el: Element, init: MouseEventInit) {
  const event = new MouseEvent("click", { bubbles: true, cancelable: true, ...init });
  let reactPrevented = false;
  // React's handler has run by the time the event bubbles to the document;
  // cancel here so jsdom does not try to navigate.
  const observe = (e: Event) => {
    reactPrevented = e.defaultPrevented;
    e.preventDefault();
  };
  document.addEventListener("click", observe, { once: true });
  act(() => {
    el.dispatchEvent(event);
  });
  return { defaultPrevented: reactPrevented };
}
const fixedBars = () => [...document.querySelectorAll<HTMLElement>("[data-app-chrome]")];

beforeAll(() => installDomShims());
beforeEach(() => {
  mocks.pathname = "/debate";
  mocks.session = { user: null, isAuthenticated: false, isLoading: false };
  mocks.framed = false;
  mocks.sidebarCollapsed = false;
  mocks.railExpanded = false;
  mocks.theme.isDark = false;
  mocks.theme.mode = "light";
  localStorage.clear();
  resetAdminUserCountCache();
  useVideoPlayerStore.setState({ activeVideoId: null, isPlaying: false });
  mockFetch([{ match: "/api/admin/me", respond: { canEditContent: false, isAdmin: false } }]);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("CategoryDock navigation", () => {
  it("renders every nav destination in both the desktop and the mobile dock, marking the current page", () => {
    mocks.pathname = "/videos";
    mount(<CategoryDock />);
    for (const item of NAV_ITEMS) expect(navLinks().filter((a) => a.getAttribute("href") === item.href)).toHaveLength(2);
    const current = navLinks().filter((a) => a.getAttribute("aria-current") === "page");
    expect(current.map((a) => a.getAttribute("href"))).toEqual(["/videos", "/videos"]);
    expect(linkFor("/debate").getAttribute("aria-label")).toBe(NAV_ITEMS.find((i) => i.href === "/debate")!.label);
  });

  it("routes a plain click through the router instead of a page load", () => {
    mount(<CategoryDock />);
    const event = press(linkFor("/research/cards"), { button: 0 });
    expect(event.defaultPrevented).toBe(true);
    expect(mocks.push).toHaveBeenCalledWith("/research/cards");
  });

  it.each([
    ["ctrl", { ctrlKey: true }],
    ["meta", { metaKey: true }],
    ["shift", { shiftKey: true }],
    ["alt", { altKey: true }],
    ["middle button", { button: 1 }],
  ])("leaves a %s click to the browser", (_name, init) => {
    mount(<CategoryDock />);
    const event = press(linkFor("/research/cards"), init);
    expect(event.defaultPrevented).toBe(false);
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it("warms a destination on hover and on focus", () => {
    mount(<CategoryDock />);
    act(() => {
      linkFor("/debate").dispatchEvent(new MouseEvent("mouseover", { bubbles: true, relatedTarget: document.body }));
    });
    expect(mocks.prefetch).toHaveBeenCalledWith("/debate");
    act(() => linkFor("/research/docs").focus());
    expect(mocks.prefetch).toHaveBeenCalledWith("/research/docs");
  });

  it("schedules idle prefetch once, for every destination but the current one", () => {
    mocks.pathname = "/videos";
    const view = mount(<CategoryDock />);
    view.rerender(<CategoryDock />);
    expect(mocks.idlePrefetch).toHaveBeenCalledTimes(1);
    const [prefetch, targets] = mocks.idlePrefetch.mock.calls[0] as unknown as [(href: string) => void, string[]];
    expect(targets).not.toContain("/videos");
    expect(targets).toContain("/debate");
    prefetch("/debate");
    expect(mocks.prefetch).toHaveBeenCalledWith("/debate");
  });

  it("cancels the idle prefetch on unmount", () => {
    const cancel = vi.fn();
    mocks.idlePrefetch.mockReturnValueOnce(cancel);
    mount(<CategoryDock />).unmount();
    expect(cancel).toHaveBeenCalled();
  });

  it("jumps to the nth destination with Alt+<n>, and ignores other chords and out-of-range numbers", () => {
    mount(<CategoryDock />);
    const press = (key: string, init: KeyboardEventInit = {}) => {
      const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
      act(() => {
        window.dispatchEvent(event);
      });
      return event;
    };
    expect(press("2", { altKey: true }).defaultPrevented).toBe(true);
    expect(mocks.push).toHaveBeenLastCalledWith(NAV_ITEMS[1].href);
    press("1", { altKey: true });
    expect(mocks.push).toHaveBeenLastCalledWith(NAV_ITEMS[0].href);
    mocks.push.mockClear();
    press("2");
    press("2", { altKey: true, ctrlKey: true });
    press("2", { altKey: true, metaKey: true });
    press("2", { altKey: true, shiftKey: true });
    press("0", { altKey: true });
    press(String(NAV_ITEMS.length + 1), { altKey: true });
    press("x", { altKey: true });
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it("stops listening for shortcuts after unmount", () => {
    mount(<CategoryDock />).unmount();
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "1", altKey: true }));
    });
    expect(mocks.push).not.toHaveBeenCalled();
  });
});

describe("CategoryDock layout", () => {
  it("draws nothing in a framed document", () => {
    mocks.framed = true;
    const view = mount(<CategoryDock />);
    expect(view.container.innerHTML).toBe("");
    expect(mocks.idlePrefetch).not.toHaveBeenCalled();
  });

  it("hides the floating desktop dock on routes whose sidebar hosts its own", () => {
    mocks.pathname = "/doc";
    mount(<CategoryDock />);
    expect(fixedBars()[0].className).toMatch(/\bhidden\b/);
    expect(fixedBars()[0].className).not.toContain("md:block");
  });

  it("hides the floating dock while the icon rail is up; shows it only when the rail is expanded and the sidebar is hidden", () => {
    mocks.pathname = "/videos";
    const view = mount(<CategoryDock />);
    expect(fixedBars()[0].className).not.toContain("md:block");
    mocks.sidebarCollapsed = true;
    view.rerender(<CategoryDock />);
    // Rail still visible (default half-collapsed) — dock stays suppressed.
    expect(fixedBars()[0].className).not.toContain("md:block");
    mocks.railExpanded = true;
    view.rerender(<CategoryDock />);
    expect(fixedBars()[0].className).toContain("md:block");
  });

  it("shows the floating dock on a layout-owning route once the icon rail is expanded away", () => {
    mocks.pathname = "/debate";
    mocks.railExpanded = true;
    mount(<CategoryDock />);
    expect(fixedBars()[0].className).toContain("md:block");
    expect(fixedBars()[0].className).toContain("left-2");
  });

  it("keeps the floating dock hidden on a layout-owning route while the icon rail is showing", () => {
    mocks.pathname = "/debate";
    mocks.railExpanded = false;
    mount(<CategoryDock />);
    expect(fixedBars()[0].className).toMatch(/\bhidden\b/);
    expect(fixedBars()[0].className).not.toContain("md:block");
  });

  it("never floats over the editor, whether or not its icon rail is collapsed", () => {
    mocks.pathname = "/reason-editor";
    mocks.sidebarCollapsed = true;
    const view = mount(<CategoryDock />);
    expect(fixedBars()[0].className).toMatch(/\bhidden\b/);
    expect(fixedBars()[0].className).not.toContain("md:block");
    mocks.railExpanded = true;
    view.rerender(<CategoryDock />);
    expect(fixedBars()[0].className).toMatch(/\bhidden\b/);
    expect(fixedBars()[0].className).not.toContain("md:block");
  });

  it("renders just a sticky, column-bound dock when embedded, with one set of links", () => {
    const view = mount(<CategoryDock embedded />);
    expect(fixedBars()).toHaveLength(1);
    expect(fixedBars()[0].className).toContain("sticky");
    expect(navLinks()).toHaveLength(NAV_ITEMS.length);
    expect(view.container.querySelector("[data-testid=drawer]")).toBeNull();
  });

  it("runs the account polls only for the app shell's own dock while signed in", () => {
    mocks.session = { user: { id: "u1" }, isAuthenticated: true, isLoading: false };
    const shell = mount(<CategoryDock />);
    expect(mocks.notifications).toHaveBeenLastCalledWith(true);
    expect(mocks.contacts).toHaveBeenLastCalledWith(true);
    shell.unmount();
    mount(<CategoryDock embedded />);
    expect(mocks.notifications).toHaveBeenLastCalledWith(false);
    expect(mocks.contacts).toHaveBeenLastCalledWith(false);
  });
});

describe("CategoryDock mobile controls", () => {
  const sidebarButton = () => document.querySelector<HTMLElement>("[aria-label=Sidebar]")!;
  const drawerOpen = () => document.querySelector("[data-testid=drawer]")!.getAttribute("data-open");

  it("toggles the sidebar drawer from the first mobile button", () => {
    mocks.pathname = "/tools";
    mount(<CategoryDock />);
    expect(drawerOpen()).toBe("false");
    click(sidebarButton());
    expect(drawerOpen()).toBe("true");
    expect(sidebarButton().getAttribute("aria-expanded")).toBe("true");
    click(sidebarButton());
    expect(drawerOpen()).toBe("false");
  });

  it("asks a view that draws its own sidebar to open it, instead of using the drawer", () => {
    mocks.pathname = "/debate";
    mount(<CategoryDock />);
    const heard = vi.fn();
    window.addEventListener(OPEN_OWN_SIDEBAR_EVENT, heard);
    click(sidebarButton());
    window.removeEventListener(OPEN_OWN_SIDEBAR_EVENT, heard);
    expect(heard).toHaveBeenCalledTimes(1);
    expect(drawerOpen()).toBe("false");
  });

  it("adds a play/pause indicator while a video is active", () => {
    useVideoPlayerStore.setState({ activeVideoId: "abc", isPlaying: false });
    mount(<CategoryDock />);
    const indicator = () => document.querySelector<HTMLElement>("[aria-label=Play],[aria-label=Pause]")!;
    expect(indicator().getAttribute("aria-label")).toBe("Play");
    click(indicator());
    expect(mocks.sendYouTubeCommand).toHaveBeenLastCalledWith("playVideo");
    expect(indicator().getAttribute("aria-label")).toBe("Pause");
    click(indicator());
    expect(mocks.sendYouTubeCommand).toHaveBeenLastCalledWith("pauseVideo");
    expect(indicator().getAttribute("aria-label")).toBe("Play");
  });

  it("has no play/pause indicator without an active video", () => {
    mount(<CategoryDock />);
    expect(document.querySelector("[aria-label=Play],[aria-label=Pause]")).toBeNull();
  });

  it("renders the login dialog closed until sign-in is chosen", () => {
    mount(<CategoryDock />);
    expect(document.querySelector("[data-testid=login]")!.getAttribute("data-open")).toBe("false");
  });
});

describe("CategoryDock hidden state", () => {
  beforeEach(() => localStorage.setItem(DOCK_HIDDEN_KEY, "1"));

  it("collapses every dock to a 'Show dock' tab", () => {
    mount(<CategoryDock />);
    const tabs = [...document.querySelectorAll<HTMLElement>("[aria-label='Show dock']")];
    expect(tabs).toHaveLength(2);
    expect(document.querySelectorAll("[data-dock-hidden]")).toHaveLength(2);
  });

  it("tap-to-peek toggles the revealed dock and a navigation folds it away again", () => {
    const view = mount(<CategoryDock />);
    const tab = () => document.querySelector<HTMLElement>("[aria-label='Show dock']")!;
    const wrapper = () => document.querySelector<HTMLElement>("[data-dock-hidden]")!;
    expect(wrapper().dataset.peek).toBe("false");
    click(tab());
    expect(wrapper().dataset.peek).toBe("true");
    expect(tab().getAttribute("aria-expanded")).toBe("true");
    mocks.pathname = "/research/cards";
    view.rerender(<CategoryDock />);
    expect(wrapper().dataset.peek).toBe("false");
  });

  it("puts the tab on the top edge for the sidebar dock and the bottom edge for the mobile bar", () => {
    mount(<CategoryDock />);
    const wrappers = [...document.querySelectorAll<HTMLElement>("[data-dock-hidden]")];
    expect(wrappers[0].className).toContain("justify-start");
    expect(wrappers[1].className).toContain("justify-center");
  });
});

function openMenu(side: "top" | "bottom" = "bottom", onSignIn = vi.fn()) {
  mount(
    <DropdownMenu open>
      <DropdownMenuTrigger>menu</DropdownMenuTrigger>
      <SettingsMenu side={side} onSignIn={onSignIn} />
    </DropdownMenu>,
  );
  return onSignIn;
}
const item = (text: string | RegExp) =>
  [...document.querySelectorAll<HTMLElement>("[role=menuitem]")].find((el) =>
    typeof text === "string" ? el.textContent?.trim() === text : text.test(el.textContent ?? ""),
  );
function selectItem(text: string | RegExp) {
  const el = item(text);
  if (!el) throw new Error(`No menu item ${String(text)}`);
  click(el);
}
function openSub(label: string) {
  const trigger = [...document.querySelectorAll<HTMLElement>("[role=menuitem]")].find((el) => el.textContent?.trim() === label)!;
  keyDown(trigger, "ArrowRight");
}

describe("SettingsMenu", () => {
  it("opens the search palette, showing the chord for the platform", () => {
    openMenu();
    expect(item(/^Search/)!.textContent).toContain("Ctrl K");
    selectItem(/^Search/);
    expect(mocks.openPalette).toHaveBeenCalledTimes(1);
  });

  it("links to the settings page for the current route", () => {
    mocks.pathname = "/doc";
    openMenu();
    selectItem("Settings");
    expect(mocks.push).toHaveBeenCalledWith("/settings?category=research-account");
  });

  it("offers each sidebar section's links under Navigation through the router", () => {
    openMenu();
    const section = SIDEBAR_MENU_SECTIONS[0];
    openSub("Navigation");
    openSub(section.title);
    selectItem(section.links[0].title);
    expect(mocks.push).toHaveBeenCalledWith(section.links[0].href);
  });

  it.each(["top", "bottom"] as const)(
    "exposes Navigation (Debate, Research, Learn, Site Links) when the dock menu opens from the %s",
    (side) => {
      openMenu(side);
      expect(item("Navigation")).toBeTruthy();
      for (const section of SIDEBAR_MENU_SECTIONS) {
        expect(item(section.title)).toBeUndefined();
      }
      openSub("Navigation");
      for (const section of SIDEBAR_MENU_SECTIONS) {
        expect(item(section.title)).toBeTruthy();
      }
      expect(item("Site Links")).toBeTruthy();
    },
  );

  it("shows an Admin row only to staff and routes it to /admin", async () => {
    mocks.session = { user: { id: "u1" }, isAuthenticated: true, isLoading: false };
    mockFetch([staff, { match: "/api/admin/overview", respond: { stats: { users: 3 }, recentUsers: [] } }]);
    openMenu();
    await flush();
    selectItem(/^Admin/);
    expect(mocks.push).toHaveBeenCalledWith("/admin");
  });

  it("omits the Admin row when the staff check fails", async () => {
    mocks.session = { user: { id: "u1" }, isAuthenticated: true, isLoading: false };
    mockFetch([{ match: "/api/admin/me", respond: { error: "no" }, status: 500 }]);
    openMenu();
    await flush();
    expect(item(/^Admin/)).toBeUndefined();
  });

  it("omits the Admin row when the staff request throws", async () => {
    mocks.session = { user: { id: "u1" }, isAuthenticated: true, isLoading: false };
    globalThis.fetch = vi.fn().mockRejectedValue(new Error("offline")) as unknown as typeof fetch;
    openMenu();
    await flush();
    expect(item(/^Admin/)).toBeUndefined();
  });

  it("does not ask who is staff while signed out", () => {
    const { fn } = mockFetch([]);
    openMenu();
    expect(fn).not.toHaveBeenCalled();
  });

  it("hides and shows the dock, remembering the choice", () => {
    openMenu();
    selectItem("Hide Dock");
    expect(localStorage.getItem(DOCK_HIDDEN_KEY)).toBe("1");
    expect(item("Show Dock")).toBeTruthy();
    selectItem("Show Dock");
    expect(localStorage.getItem(DOCK_HIDDEN_KEY)).toBeNull();
    expect(item("Hide Dock")).toBeTruthy();
  });

  it("drives the theme from the Themes submenu", () => {
    openMenu();
    openSub("Themes");
    expect(document.body.textContent).toContain("Current: MODERN-MINIMAL");
    selectItem("Light Mode");
    expect(mocks.theme.toggleLightDark).toHaveBeenCalled();
    selectItem("Dark");
    expect(mocks.theme.setMode).toHaveBeenLastCalledWith("dark");
    selectItem("System");
    expect(mocks.theme.setMode).toHaveBeenLastCalledWith("system");
    selectItem(/^Light(✓)?$/);
    expect(mocks.theme.setMode).toHaveBeenLastCalledWith("light");
    const ocean = item("OCEAN")!;
    act(() => {
      ocean.dispatchEvent(new MouseEvent("mouseover", { bubbles: true, relatedTarget: document.body }));
    });
    click(ocean);
    expect(mocks.theme.handleThemeChange).toHaveBeenCalledWith("ocean");
  });

  it("labels the appearance toggle for the current mode", () => {
    mocks.theme.isDark = true;
    mocks.theme.mode = "dark";
    openMenu();
    openSub("Themes");
    expect(item("Dark Mode")).toBeTruthy();
  });

  it("opens external site links in a new tab and in-app ones through the router", () => {
    openMenu();
    openSub("Navigation");
    openSub("Site Links");
    const external = SITE_LINKS.find((l) => l.url.startsWith("http"))!;
    const anchor = [...document.querySelectorAll("a")].find((a) => a.getAttribute("href") === external.url)!;
    expect(anchor.getAttribute("target")).toBe("_blank");
    expect(anchor.getAttribute("rel")).toBe("noopener noreferrer");
    const internal = SITE_LINKS.find((l) => !l.url.startsWith("http") && !l.hardNavigate);
    if (internal) {
      selectItem(internal.text);
      expect(mocks.push).toHaveBeenCalledWith(internal.url);
    }
    const hard = SITE_LINKS.find((l) => !l.url.startsWith("http") && l.hardNavigate);
    if (hard) {
      const link = [...document.querySelectorAll("a")].find((a) => a.getAttribute("href") === hard.url)!;
      expect(link.getAttribute("target")).toBe("_self");
    }
  });

  it("shows a placeholder while the session loads", () => {
    mocks.session = { user: null, isAuthenticated: false, isLoading: true };
    openMenu();
    expect(document.body.textContent).toContain("Checking session…");
    expect(item("Sign In")).toBeUndefined();
  });

  it("opens sign-in on the next tick for a guest, so the menu can close first", () => {
    vi.useFakeTimers();
    try {
      const onSignIn = openMenu();
      selectItem("Sign In");
      expect(onSignIn).not.toHaveBeenCalled();
      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(onSignIn).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows who is signed in and signs out", async () => {
    mocks.session = { user: { id: "u1", name: "Ada Lovelace", email: "ada@example.com" }, isAuthenticated: true, isLoading: false };
    openMenu();
    await flush();
    const name = document.querySelector<HTMLElement>("p[title]")!;
    expect(name.title).toBe("ada@example.com");
    expect(name.textContent).toBeTruthy();
    selectItem("Sign Out");
    expect(mocks.signOut).toHaveBeenCalledTimes(1);
  });

  it("still offers Sign Out when the account has no name or email", async () => {
    mocks.session = { user: { id: "u1" }, isAuthenticated: true, isLoading: false };
    openMenu();
    await flush();
    expect(document.body.textContent).toContain("Sign Out");
  });
});
