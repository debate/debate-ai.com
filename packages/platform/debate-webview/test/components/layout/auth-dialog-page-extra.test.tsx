/** @vitest-environment jsdom */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test"

const state = vi.hoisted(() => ({
  session: { isAuthenticated: false, user: null as { id: string } | null },
  pathname: "/tools" as string | null,
  search: new URLSearchParams(),
  closeOnNew: vi.fn(),
}))

vi.mock("next/navigation", () => ({
  usePathname: () => state.pathname,
  useSearchParams: () => state.search,
}))
vi.mock("next/image", () => ({
  default: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} />,
}))
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children?: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
vi.mock("../../../src/lib/hooks/useSession", () => ({ useSession: () => state.session }))
vi.mock("../../../src/lib/auth/use-close-on-new-account", () => ({ useCloseOnNewAccount: state.closeOnNew }))
vi.mock("../../../src/components/layout/auth/LoginForm", () => ({
  LoginForm: ({ callbackURL }: { callbackURL: string }) => <div data-testid="login-form">{callbackURL}</div>,
}))

import { LoginDialog } from "../../../src/components/layout/auth/LoginDialog"
import LoginPage from "../../../src/components/layout/auth/LoginPage"
import { bodyText, button, cleanup, click, flush, installDomShims, mount } from "../../helpers/dom"

beforeAll(installDomShims)
beforeEach(() => {
  state.session = { isAuthenticated: false, user: null }
  state.pathname = "/tools"
  state.search = new URLSearchParams()
  state.closeOnNew.mockClear()
})
afterEach(cleanup)

describe("LoginDialog", () => {
  it("shows the default sign-in copy and returns to the current page", async () => {
    mount(<LoginDialog open onOpenChange={() => {}} />)
    await flush()
    expect(bodyText()).toContain("Sign in to")
    expect(bodyText()).toContain("Save your rounds, flows and research across devices.")
    expect(document.querySelector('[data-testid="login-form"]')?.textContent).toBe("/tools")
  })

  it("prefers an explicit return target and falls back to / without a pathname", async () => {
    state.pathname = null
    mount(<LoginDialog open onOpenChange={() => {}} returnTo="/rounds" />)
    await flush()
    expect(document.querySelector('[data-testid="login-form"]')?.textContent).toBe("/rounds")
    cleanup()
    mount(<LoginDialog open onOpenChange={() => {}} />)
    await flush()
    expect(document.querySelector('[data-testid="login-form"]')?.textContent).toBe("/")
  })

  it("uses a custom title and description", async () => {
    mount(<LoginDialog open onOpenChange={() => {}} title="Keep your flow" description="Sign in to save." />)
    await flush()
    expect(bodyText()).toContain("Keep your flow")
    expect(bodyText()).toContain("Sign in to save.")
  })

  it("explains add-account mode and stays open for a signed-in user", async () => {
    state.session = { isAuthenticated: true, user: { id: "u1" } }
    const onOpenChange = vi.fn()
    mount(<LoginDialog open onOpenChange={onOpenChange} addAccount />)
    await flush()
    expect(bodyText()).toContain("Add another account")
    expect(bodyText()).toContain("switch back from the account menu")
    expect(onOpenChange).not.toHaveBeenCalled()
    expect(state.closeOnNew).toHaveBeenCalledWith(expect.objectContaining({ enabled: true, open: true, userId: "u1" }))
  })

  it("passes a null user id to the new-account watcher for a guest", async () => {
    mount(<LoginDialog open onOpenChange={() => {}} />)
    await flush()
    expect(state.closeOnNew).toHaveBeenCalledWith(expect.objectContaining({ enabled: false, userId: null }))
  })

  it("closes itself when a session lands while it is open", async () => {
    state.session = { isAuthenticated: true, user: { id: "u1" } }
    const onOpenChange = vi.fn()
    mount(<LoginDialog open onOpenChange={onOpenChange} />)
    await flush()
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it("does not close a dialog that is already closed", async () => {
    state.session = { isAuthenticated: true, user: { id: "u1" } }
    const onOpenChange = vi.fn()
    mount(<LoginDialog open={false} onOpenChange={onOpenChange} />)
    await flush()
    expect(onOpenChange).not.toHaveBeenCalled()
  })

  it("renders and runs the secondary action", async () => {
    const onClick = vi.fn()
    mount(<LoginDialog open onOpenChange={() => {}} secondaryAction={{ label: "Don't ask again", onClick }} />)
    await flush()
    click(button("Don't ask again"))
    expect(onClick).toHaveBeenCalledTimes(1)
  })
})

describe("LoginPage", () => {
  it("renders the form for the default callback with no error", () => {
    mount(<LoginPage />)
    expect(document.querySelector('[data-testid="login-form"]')?.textContent).toBe("/")
    expect(document.querySelector('[role="alert"]')).toBeNull()
    expect(bodyText()).toContain("Sign in to continue")
  })

  it("forwards the callbackURL and explains a failed sign-in", () => {
    state.search = new URLSearchParams("callbackURL=/auth/native-complete&error=state_expired")
    mount(<LoginPage />)
    expect(document.querySelector('[data-testid="login-form"]')?.textContent).toBe("/auth/native-complete")
    expect(document.querySelector('[role="alert"]')?.textContent).toContain("expired")
  })
})
