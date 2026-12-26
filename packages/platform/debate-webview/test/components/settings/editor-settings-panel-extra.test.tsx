/** @vitest-environment jsdom */
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, describe, expect, it, vi } from "vite-plus/test"

const state = vi.hoisted(() => ({
  search: "",
  user: null as null | { twoFactorEnabled?: boolean | null; name?: string },
  ready: true,
  revision: 0,
  openSubscription: vi.fn(),
}))

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(state.search) }))
vi.mock("@debate-ai/editor/styles.css", () => ({}))
vi.mock("@debate-ai/editor/settings-section", () => ({
  DebateEditorSettingsSection: ({ category }: { category: string }) => <div data-editor-category={category} />,
}))
vi.mock("@debate-ai/round", () => ({ UserSettingsPanel: () => <div data-testid="account" /> }))
vi.mock("@debate-ai/rankings/leaderboard", () => ({ MyRankedTeamsSettings: () => <div data-testid="my-team" /> }))
vi.mock("@debate-ai/rankings/src/schools/ui/MySchoolSettings", () => ({
  MySchoolSettings: () => <div data-testid="my-school" />,
}))
vi.mock("../../../src/components/settings/ResearchSettingsTab", () => ({
  ResearchSettingsTab: ({ section }: { section: string }) => <div data-testid="research-tab" data-section={section} />,
}))
vi.mock("../../../src/components/settings/FeedbackDialog", () => ({
  FeedbackDialog: ({ open }: { open: boolean }) => <div data-testid="feedback-dialog" data-open={String(open)} />,
}))
vi.mock("../../../src/components/pricing/UsageMeter", () => ({ UsageMeter: () => <div data-testid="usage-meter" /> }))
vi.mock("../../../src/lib/stripe/subscription-dialog", () => ({ openSubscriptionDialog: state.openSubscription }))
for (const name of [
  "TeamCoachingSection",
  "OwnAiKeySection",
  "SoundEffectsSection",
  "OnDeviceModelsSection",
  "ReadAloudVoiceSection",
  "SidebarIconAnimationsSection",
  "SchoolArtSection",
  "NotificationsSettingsSection",
  "CoachingStylesSection",
  "McpServerSection",
]) {
  vi.doMock(`../../../src/components/settings/sections/${name}`, () => ({ [name]: () => <div data-testid={name} /> }))
}
vi.doMock("../../../src/components/settings/sections/PrivacySettingsSection", () => ({
  PrivacySettingsSection: ({ accountName, signedIn }: { accountName: string | null; signedIn: boolean }) => (
    <div data-testid="PrivacySettingsSection" data-account-name={String(accountName)} data-signed-in={String(signedIn)} />
  ),
}))
vi.doMock("../../../src/components/settings/sections/AccountSecuritySection", () => ({
  PasskeysSection: ({ signedIn }: { signedIn: boolean }) => <div data-testid="PasskeysSection" data-signed-in={String(signedIn)} />,
  TwoFactorSection: ({ signedIn, enabled }: { signedIn: boolean; enabled: boolean }) => (
    <div data-testid="TwoFactorSection" data-signed-in={String(signedIn)} data-enabled={String(enabled)} />
  ),
}))
vi.mock("../../../src/lib/hooks/useSession", () => ({ useSession: () => ({ user: state.user }) }))
vi.mock("../../../src/lib/hooks/useEditorPreferencesSync", () => ({
  useEditorPreferencesSync: () => ({ ready: state.ready, revision: state.revision, noteRenderedKeys: () => {} }),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
Element.prototype.scrollIntoView = () => {}

const roots: Root[] = []

afterEach(async () => {
  act(() => {
    for (const root of roots.splice(0)) root.unmount()
  })
  const { configureHost } = await import("../../../src/host/config")
  configureHost({})
  vi.useRealTimers()
  document.body.innerHTML = ""
  state.search = ""
  state.user = null
  state.ready = true
  state.revision = 0
  state.openSubscription.mockClear()
})

async function mount(sidebarHeader?: React.ReactNode) {
  const { EditorSettingsPanel } = await import("../../../src/components/settings/EditorSettingsPanel")
  const host = document.createElement("div")
  document.body.appendChild(host)
  const root = createRoot(host)
  roots.push(root)
  await act(async () => root.render(<EditorSettingsPanel sidebarHeader={sidebarHeader} />))
  return host
}

const tab = (host: HTMLElement, label: string) =>
  [...host.querySelectorAll<HTMLElement>('[role="tab"]')].find((el) => el.textContent === label)!
const selected = (host: HTMLElement) => host.querySelector('[role="tab"][aria-selected="true"]')?.textContent

function typeInto(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!
  act(() => {
    setter.call(input, value)
    input.dispatchEvent(new Event("input", { bubbles: true }))
  })
}

describe("EditorSettingsPanel interactions", () => {
  it("switches tabs on click and mirrors the tab into the URL", async () => {
    const host = await mount(<a href="/back">Back</a>)
    expect(host.textContent).toContain("Back")
    expect(host.querySelector('[data-testid="CoachingStylesSection"]')).toBeNull()
    act(() => tab(host, "Debate Account").click())
    expect(selected(host)).toBe("Debate Account")
    expect(new URL(window.location.href).searchParams.get("category")).toBe("account")
    expect(host.querySelector('[data-testid="CoachingStylesSection"]')).not.toBeNull()
    act(() => tab(host, "Privacy").click())
    expect(selected(host)).toBe("Privacy")
    expect(host.querySelector('[data-testid="PrivacySettingsSection"]')).not.toBeNull()
  })

  it("filters the sidebar by label, description, or settings-item copy and says when nothing matches", async () => {
    const host = await mount()
    const search = host.querySelector<HTMLInputElement>('input[aria-label="Search settings"]')!
    typeInto(search, "passkeys")
    expect([...host.querySelectorAll('[role="tab"]')].map((el) => el.textContent)).toContain("Debate Account")
    typeInto(search, "coaching styles")
    expect([...host.querySelectorAll('[role="tab"]')].map((el) => el.textContent)).toEqual(["Debate Account"])
    typeInto(search, "zoom")
    expect([...host.querySelectorAll('[role="tab"]')].map((el) => el.textContent)).toContain("Accessibility")
    expect(host.textContent).not.toContain("No settings match")
    typeInto(search, "  zzzz-no-such-setting ")
    expect(host.querySelectorAll('[role="tab"]')).toHaveLength(0)
    expect(host.textContent).toContain("No settings match")
    expect(host.textContent).toContain("zzzz-no-such-setting")
    typeInto(search, "")
    expect(host.querySelectorAll('[role="tab"]').length).toBeGreaterThan(3)
    typeInto(search, "SOUND")
    expect([...host.querySelectorAll('[role="tab"]')].map((el) => el.textContent)).toContain("Sound & speech")
  })

  it("passes the signed-in user's two-factor state to the security section", async () => {
    state.search = "category=account"
    state.user = { twoFactorEnabled: true }
    let host = await mount()
    expect(host.querySelector('[data-testid="PasskeysSection"]')?.getAttribute("data-signed-in")).toBe("true")
    expect(host.querySelector('[data-testid="TwoFactorSection"]')?.getAttribute("data-enabled")).toBe("true")
    act(() => roots.splice(0).forEach((root) => root.unmount()))
    document.body.innerHTML = ""
    state.user = {}
    host = await mount()
    expect(host.querySelector('[data-testid="TwoFactorSection"]')?.getAttribute("data-enabled")).toBe("false")
  })

  it("renders a host-provided settings section with its icon and description", async () => {
    const { configureHost } = await import("../../../src/host/config")
    configureHost({
      settingsSections: [
        { id: "host-extra", label: "Host extra", description: "Owned by the host.", component: () => <div data-testid="host-section" /> },
        { id: "host-iconic", label: "Iconic", description: "With icon.", icon: () => <i data-testid="host-icon" />, component: () => <div /> },
      ] as never,
    })
    const host = await mount()
    expect(tab(host, "Host extra")).toBeDefined()
    act(() => tab(host, "Host extra").click())
    expect(host.querySelector('[data-testid="host-section"]')).not.toBeNull()
    expect(host.textContent).toContain("Owned by the host.")
    expect(host.querySelector('[data-testid="host-icon"]')).not.toBeNull()
  })

  it("opens the subscription dialog from the upgrade button with subscription mid-page", async () => {
    state.search = "category=account"
    const host = await mount()
    const subscription = host.querySelector("#settings-subscription")!
    expect(subscription).not.toBeNull()
    expect(subscription.textContent).toContain("Plans & AI request limits")
    expect(subscription.textContent).toContain("Today's AI requests")
    expect(subscription.textContent).toContain("Pro VIP")
    expect(subscription.textContent).toContain("Research Team")
    expect(subscription.textContent).toContain("200 AI requests / day")
    const groupIds = [...host.querySelectorAll(".dai-settings-main section")].map((el) => el.getAttribute("id"))
    expect(groupIds[0]).not.toBe("settings-subscription")
    expect(groupIds.at(-1)).not.toBe("settings-subscription")
    expect(groupIds.indexOf("settings-subscription")).toBeGreaterThan(groupIds.indexOf("settings-api"))
    expect(groupIds.indexOf("settings-subscription")).toBeLessThan(groupIds.indexOf("settings-ai-key"))
    const upgrade = [...host.querySelectorAll("button")].find((b) => b.textContent === "Upgrade subscription")!
    act(() => upgrade.click())
    expect(state.openSubscription).toHaveBeenCalledTimes(1)
    expect(host.querySelector('[data-testid="usage-meter"]')).not.toBeNull()
  })

  it("opens the feedback dialog from the sidebar footer", async () => {
    const host = await mount()
    const feedback = [...host.querySelectorAll("button")].find((b) => b.textContent === "Feedback")!
    expect(host.querySelector('[data-testid="feedback-dialog"]')?.getAttribute("data-open")).toBe("false")
    act(() => feedback.click())
    expect(host.querySelector('[data-testid="feedback-dialog"]')?.getAttribute("data-open")).toBe("true")
  })

  it("shows a loading note until the editor preferences have hydrated", async () => {
    state.search = "category=general"
    state.ready = false
    const host = await mount()
    expect(host.textContent).toContain("Loading")
    expect(host.querySelector("[data-editor-category]")).toBeNull()
  })

  it("rebuilds the editor rows when a late account read changed them", async () => {
    state.search = "category=general"
    const host = await mount()
    const rows = () => host.querySelector("[data-editor-category]")
    const before = rows()
    const { EditorSettingsPanel } = await import("../../../src/components/settings/EditorSettingsPanel")
    const rerender = () => act(async () => roots[0]!.render(<EditorSettingsPanel />))
    await rerender()
    expect(rows()).toBe(before)
    state.revision = 1
    await rerender()
    expect(rows()).not.toBeNull()
    expect(rows()).not.toBe(before)
  })

  it("passes the signed-in name to the privacy tab", async () => {
    state.search = "category=privacy"
    state.user = { name: "Ada" }
    const host = await mount()
    expect(selected(host)).toBe("Privacy")
    const privacy = host.querySelector('[data-testid="PrivacySettingsSection"]')!
    expect(privacy.getAttribute("data-account-name")).toBe("Ada")
    expect(privacy.getAttribute("data-signed-in")).toBe("true")
  })

  it("tells the privacy tab when nobody is signed in", async () => {
    state.search = "category=privacy"
    state.user = null
    const host = await mount()
    const privacy = host.querySelector('[data-testid="PrivacySettingsSection"]')!
    expect(privacy.getAttribute("data-account-name")).toBe("null")
    expect(privacy.getAttribute("data-signed-in")).toBe("false")
  })

  it("follows a changed ?category= under a mounted panel", async () => {
    const { EditorSettingsPanel } = await import("../../../src/components/settings/EditorSettingsPanel")
    const host = await mount()
    expect(selected(host)).toBe("Interfaces")
    state.search = "category=privacy"
    const root = roots[0]
    await act(async () => root.render(<EditorSettingsPanel />))
    expect(selected(host)).toBe("Privacy")
  })
})
