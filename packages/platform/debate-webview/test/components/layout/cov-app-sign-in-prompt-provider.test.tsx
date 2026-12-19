/** @vitest-environment jsdom */
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  session: { isAuthenticated: false },
  dialog: { current: null as null | Record<string, any> },
}));

vi.mock("../../../src/lib/hooks/useSession", () => ({ useSession: () => mocks.session }));
vi.mock("../../../src/components/layout/auth/LoginDialog", () => ({
  LoginDialog: (props: Record<string, any>) => {
    mocks.dialog.current = props;
    return (
      <div data-testid="dialog">
        {props.title}|{props.description}|{props.returnTo ?? "-"}
      </div>
    );
  },
}));

import { promptSignIn, resetSignInPrompts } from "@debate-ai/research-evidence/src/account-sync/sign-in-prompt";
import { SignInPromptProvider } from "../../../src/components/layout/auth/SignInPromptProvider";
import { isSignInPromptOptedOut, setSignInPromptOptedOut } from "../../../src/lib/sign-in-prompt-preference";
import { wasSignInPromptShownRecently } from "../../../src/lib/sign-in-prompt-cooldown";
import { cleanup, installDomShims, mount } from "../../helpers/dom";

const dialogText = () => document.querySelector("[data-testid=dialog]")?.textContent ?? null;
const raise = (feature = "video favorites", returnTo?: string) =>
  act(() => promptSignIn({ feature, message: `Keep your ${feature}.`, returnTo }));

beforeAll(() => installDomShims());
beforeEach(() => {
  localStorage.clear();
  mocks.session = { isAuthenticated: false };
  mocks.dialog.current = null;
});
afterEach(() => {
  cleanup();
  resetSignInPrompts();
});

describe("SignInPromptProvider", () => {
  it("renders nothing until a tool raises a prompt", () => {
    mount(<SignInPromptProvider />);
    expect(dialogText()).toBeNull();
  });

  it("shows the prompt's feature, message and return path to a guest", () => {
    mount(<SignInPromptProvider />);
    raise("video favorites", "/videos");
    expect(dialogText()).toBe("Sign in to save your video favorites|Keep your video favorites.|/videos");
    expect(mocks.dialog.current?.secondaryAction.label).toBe("Don't ask me again");
  });

  it("records the show so the same feature is not re-prompted within the cooldown", () => {
    mount(<SignInPromptProvider />);
    raise("card scores");
    expect(wasSignInPromptShownRecently("card scores")).toBe(true);
    act(() => mocks.dialog.current!.onOpenChange(false));
    expect(dialogText()).toBeNull();
    raise("card scores");
    expect(dialogText()).toBeNull();
    raise("drill sets");
    expect(dialogText()).toContain("drill sets");
  });

  it("ignores the dialog reporting that it opened", () => {
    mount(<SignInPromptProvider />);
    raise();
    act(() => mocks.dialog.current!.onOpenChange(true));
    expect(dialogText()).not.toBeNull();
  });

  it("stays quiet for a guest who opted out", () => {
    setSignInPromptOptedOut(true);
    mount(<SignInPromptProvider />);
    raise();
    expect(dialogText()).toBeNull();
    expect(wasSignInPromptShownRecently("video favorites")).toBe(false);
  });

  it("'Don't ask me again' saves the opt-out and closes the dialog", () => {
    mount(<SignInPromptProvider />);
    raise();
    act(() => mocks.dialog.current!.secondaryAction.onClick());
    expect(isSignInPromptOptedOut()).toBe(true);
    expect(dialogText()).toBeNull();
  });

  it("does not prompt a visitor who is already signed in", () => {
    mocks.session = { isAuthenticated: true };
    mount(<SignInPromptProvider />);
    raise();
    expect(dialogText()).toBeNull();
  });

  it("drops an open prompt once a session lands", () => {
    const view = mount(<SignInPromptProvider />);
    raise();
    expect(dialogText()).not.toBeNull();
    mocks.session = { isAuthenticated: true };
    view.rerender(<SignInPromptProvider />);
    expect(dialogText()).toBeNull();
  });

  it("stops listening after unmount", () => {
    const view = mount(<SignInPromptProvider />);
    view.unmount();
    raise();
    expect(wasSignInPromptShownRecently("video favorites")).toBe(false);
  });
});
