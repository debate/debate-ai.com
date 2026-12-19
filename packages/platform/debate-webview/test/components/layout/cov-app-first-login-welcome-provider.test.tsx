/** @vitest-environment jsdom */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  session: { user: null as null | { name?: string | null; isAnonymous?: boolean | null }, isAuthenticated: true, isLoading: false },
  welcome: {
    fetchFirstLoginWelcomeDismissed: vi.fn(),
    markFirstLoginWelcomeShown: vi.fn(),
    markFirstLoginWelcomeSynced: vi.fn(),
    saveFirstLoginWelcomeDismissed: vi.fn(),
    wasFirstLoginWelcomeShown: vi.fn(),
    wasFirstLoginWelcomeSynced: vi.fn(),
  },
}));

vi.mock("../../../src/lib/hooks/useSession", () => ({ useSession: () => mocks.session }));
vi.mock("../../../src/lib/first-login-welcome", () => mocks.welcome);
vi.mock("../../../src/components/layout/auth/FirstLoginWelcomeDialog", () => ({
  FirstLoginWelcomeDialog: ({ name, onOpenChange }: { name: string | null; onOpenChange: (o: boolean) => void }) => (
    <button data-testid="welcome" onClick={() => onOpenChange(false)}>
      welcome {String(name)}
    </button>
  ),
}));

import { FirstLoginWelcomeProvider } from "../../../src/components/layout/auth/FirstLoginWelcomeProvider";
import { click, cleanup, flush, installDomShims, mount } from "../../helpers/dom";

const dialog = () => document.querySelector<HTMLElement>("[data-testid=welcome]");
const w = mocks.welcome;

beforeAll(() => installDomShims());
beforeEach(() => {
  mocks.session = { user: { name: "Ada" }, isAuthenticated: true, isLoading: false };
  w.wasFirstLoginWelcomeShown.mockReturnValue(false);
  w.wasFirstLoginWelcomeSynced.mockReturnValue(false);
  w.fetchFirstLoginWelcomeDismissed.mockResolvedValue(false);
  w.saveFirstLoginWelcomeDismissed.mockResolvedValue(true);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("FirstLoginWelcomeProvider", () => {
  it("welcomes an account that has not dismissed it, and records that it was shown straight away", async () => {
    mount(<FirstLoginWelcomeProvider />);
    await flush();
    expect(dialog()?.textContent).toBe("welcome Ada");
    expect(w.markFirstLoginWelcomeShown).toHaveBeenCalled();
    expect(w.markFirstLoginWelcomeSynced).toHaveBeenCalled();
    expect(w.saveFirstLoginWelcomeDismissed).toHaveBeenCalledTimes(1);
  });

  it("passes a null name when the account has none", async () => {
    mocks.session = { user: null, isAuthenticated: true, isLoading: false };
    mount(<FirstLoginWelcomeProvider />);
    await flush();
    expect(dialog()?.textContent).toBe("welcome null");
  });

  it("closes when the dialog is dismissed", async () => {
    mount(<FirstLoginWelcomeProvider />);
    await flush();
    click(dialog()!);
    expect(dialog()).toBeNull();
  });

  it("stays quiet but remembers when the account already dismissed it", async () => {
    w.fetchFirstLoginWelcomeDismissed.mockResolvedValue(true);
    mount(<FirstLoginWelcomeProvider />);
    await flush();
    expect(dialog()).toBeNull();
    expect(w.markFirstLoginWelcomeShown).toHaveBeenCalled();
    expect(w.saveFirstLoginWelcomeDismissed).not.toHaveBeenCalled();
  });

  it("stays quiet when the account's answer is unknown", async () => {
    w.fetchFirstLoginWelcomeDismissed.mockResolvedValue(null);
    mount(<FirstLoginWelcomeProvider />);
    await flush();
    expect(dialog()).toBeNull();
    expect(w.markFirstLoginWelcomeShown).not.toHaveBeenCalled();
  });

  it("does not ask the account when this browser already showed it", async () => {
    w.wasFirstLoginWelcomeShown.mockReturnValue(true);
    w.wasFirstLoginWelcomeSynced.mockReturnValue(true);
    mount(<FirstLoginWelcomeProvider />);
    await flush();
    expect(w.fetchFirstLoginWelcomeDismissed).not.toHaveBeenCalled();
    expect(w.saveFirstLoginWelcomeDismissed).not.toHaveBeenCalled();
    expect(dialog()).toBeNull();
  });

  it("back-fills the account once for a browser that showed it before the flag moved", async () => {
    w.wasFirstLoginWelcomeShown.mockReturnValue(true);
    mount(<FirstLoginWelcomeProvider />);
    await flush();
    expect(w.saveFirstLoginWelcomeDismissed).toHaveBeenCalledTimes(1);
    expect(w.markFirstLoginWelcomeSynced).toHaveBeenCalledTimes(1);
  });

  it("does not mark synced when the back-fill write is refused", async () => {
    w.wasFirstLoginWelcomeShown.mockReturnValue(true);
    w.saveFirstLoginWelcomeDismissed.mockResolvedValue(false);
    mount(<FirstLoginWelcomeProvider />);
    await flush();
    expect(w.markFirstLoginWelcomeSynced).not.toHaveBeenCalled();
  });

  it.each([
    ["while the session loads", { user: { name: "A" }, isAuthenticated: true, isLoading: true }],
    ["signed out", { user: null, isAuthenticated: false, isLoading: false }],
    ["a guest (anonymous) session", { user: { name: "Guest", isAnonymous: true }, isAuthenticated: true, isLoading: false }],
  ])("does nothing %s", async (_label, session) => {
    mocks.session = session;
    mount(<FirstLoginWelcomeProvider />);
    await flush();
    expect(w.wasFirstLoginWelcomeShown).not.toHaveBeenCalled();
    expect(w.fetchFirstLoginWelcomeDismissed).not.toHaveBeenCalled();
    expect(dialog()).toBeNull();
  });

  it("checks once per mount even when the session refetches a new user object", async () => {
    const view = mount(<FirstLoginWelcomeProvider />);
    await flush();
    mocks.session = { user: { name: "Ada" }, isAuthenticated: true, isLoading: false };
    view.rerender(<FirstLoginWelcomeProvider />);
    await flush();
    expect(w.fetchFirstLoginWelcomeDismissed).toHaveBeenCalledTimes(1);
  });
});
