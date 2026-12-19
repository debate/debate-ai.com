/** @vitest-environment jsdom */
/**
 * @fileoverview The /settings sidebar: Debate Account first (passkeys, 2FA,
 * API keys), then Interfaces (holding former General rows, Sound effects,
 * display prefs), Sound & speech and Privacy, then the editor's tabs under an
 * Editor heading (its own General rows as "Editor prefs"), and the old
 * `?category=my-school`, `?category=preferences` and `?category=general` links,
 * and the `?category=coaching-styles` link saved coaching styles open.
 */
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, describe, expect, it, vi } from "vite-plus/test"

let search = ""
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(search) }))
vi.mock("@debate-ai/editor/styles.css", () => ({}))
vi.mock("@debate-ai/editor/settings-section", () => ({
  DebateEditorSettingsSection: ({ category }: { category: string }) => <div data-editor-category={category} />,
}))
vi.mock("@debate-ai/round", () => ({
  UserSettingsPanel: ({ fields }: { fields?: readonly string[] }) => (
    <div data-testid="UserSettingsPanel" data-fields={(fields ?? []).join(",")} />
  ),
}))
vi.mock("@debate-ai/rankings/leaderboard", () => ({ MyRankedTeamsSettings: () => <div data-testid="my-team" /> }))
vi.mock("@debate-ai/rankings/src/schools/ui/MySchoolSettings", () => ({
  MySchoolSettings: () => <div data-testid="my-school" />,
}))
vi.mock("../../../src/components/settings/ResearchSettingsTab", () => ({ ResearchSettingsTab: () => null }))
for (const name of [
  "TeamCoachingSection",
  "OwnAiKeySection",
  "SoundEffectsSection",
  "OnDeviceModelsSection",
  "ReadAloudVoiceSection",
  "SidebarIconAnimationsSection",
  "SchoolArtSection",
  "PrivacySettingsSection",
  "McpServerSection",
  "CoachingStylesSection",
  "SubscriptionSection",
]) {
  // Coaching styles keeps its real block id, so `?category=coaching-styles` can scroll to it.
  const id = name === "CoachingStylesSection" ? "coaching-styles" : undefined
  vi.doMock(`../../../src/components/settings/sections/${name}`, () => ({ [name]: () => <div data-testid={name} id={id} /> }))
}
vi.doMock("../../../src/components/settings/sections/AccountSecuritySection", () => ({
  PasskeysSection: () => <div data-testid="PasskeysSection" />,
  TwoFactorSection: () => <div data-testid="TwoFactorSection" />,
}))
vi.mock("../../../src/lib/hooks/useSession", () => ({ useSession: () => ({ user: null }) }))
vi.mock("../../../src/lib/hooks/useEditorPreferencesSync", () => ({
  useEditorPreferencesSync: () => ({ ready: true, noteRenderedKeys: () => {} }),
}))

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
Element.prototype.scrollIntoView = () => {}

// Every mounted root is unmounted after each test. Clearing the body alone
// left the panel mounted, so its `?category=` anchor-scroll interval kept
// polling a now-empty document and could fire after jsdom was torn down
// ("ReferenceError: document is not defined" failing `bun run test`).
const roots: Root[] = []

afterEach(() => {
  act(() => {
    for (const root of roots.splice(0)) root.unmount()
  })
  vi.useRealTimers()
  document.body.innerHTML = ""
  search = ""
})

async function mount() {
  const { EditorSettingsPanel } = await import("../../../src/components/settings/EditorSettingsPanel")
  const host = document.createElement("div")
  document.body.appendChild(host)
  const root = createRoot(host)
  roots.push(root)
  await act(async () => root.render(<EditorSettingsPanel />))
  return host
}

const tabLabels = (host: HTMLElement) => [...host.querySelectorAll('[role="tab"]')].map((tab) => tab.textContent)

describe("EditorSettingsPanel", () => {
  it("lists Debate Account, Interfaces, Sound & speech and Privacy ahead of the editor's tabs, with no General or claim tabs", async () => {
    const host = await mount()
    const labels = tabLabels(host)
    expect(labels.slice(0, 6)).toEqual([
      "Debate Account",
      "Interfaces",
      "Sound & speech",
      "Notifications",
      "Privacy",
      "Editor prefs",
    ])
    expect(labels).not.toContain("General")
    expect(labels).not.toContain("MCP server & API")
    expect(labels).not.toContain("My team")
    expect(labels).not.toContain("My school")
    expect([...host.querySelectorAll(".dai-settings-group")].map((g) => g.textContent)).toContain("Editor")
  })

  it("opens Debate Account with debate style, passkeys, 2FA, API keys, then subscription mid-page before own AI key, team and school for ?category=account", async () => {
    search = "category=account"
    const host = await mount()
    expect(host.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe("Debate Account")
    const panel = host.querySelector('[data-testid="UserSettingsPanel"]')
    expect(panel?.getAttribute("data-fields")).toBe("debateStyle")
    expect(host.querySelector("#settings-debate-style [data-testid='UserSettingsPanel']")).not.toBeNull()
    const ids = [...host.querySelectorAll("[data-testid]")].map((el) => el.getAttribute("data-testid"))
    expect(ids).toEqual([
      "UserSettingsPanel",
      "PasskeysSection",
      "TwoFactorSection",
      "McpServerSection",
      "SubscriptionSection",
      "OwnAiKeySection",
      "CoachingStylesSection",
      "my-team",
      "TeamCoachingSection",
      "my-school",
    ])
    expect(host.querySelector("#settings-subscription [data-testid='SubscriptionSection']")).not.toBeNull()
    const subscriptionIndex = ids.indexOf("SubscriptionSection")
    const apiIndex = ids.indexOf("McpServerSection")
    const ownKeyIndex = ids.indexOf("OwnAiKeySection")
    expect(subscriptionIndex).toBeGreaterThan(apiIndex)
    expect(subscriptionIndex).toBeLessThan(ownKeyIndex)
  })

  it("keeps display preferences on Interfaces without debate style", async () => {
    const host = await mount()
    const panel = host.querySelector('[data-testid="UserSettingsPanel"]')
    expect(panel?.getAttribute("data-fields")).toBe("fontSize,fontFamily,colorTheme,themeMode")
    expect(panel?.getAttribute("data-fields")).not.toContain("debateStyle")
  })

  it("sends the old ?category=mcp link to the API keys in Debate Account", async () => {
    search = "category=mcp"
    const host = await mount()
    expect(host.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe("Debate Account")
    expect(host.querySelector('#settings-api [data-testid="McpServerSection"]')).not.toBeNull()
  })

  it("no longer shows the own AI key, team, or school in Interfaces", async () => {
    const host = await mount()
    expect(host.querySelector('[data-testid="OwnAiKeySection"]')).toBeNull()
    expect(host.querySelector('[data-testid="my-team"]')).toBeNull()
    expect(host.querySelector('[data-testid="my-school"]')).toBeNull()
    expect(host.querySelector('[data-testid="CoachingStylesSection"]')).toBeNull()
  })

  it("sends the old ?category=my-school link to Debate Account team/school blocks", async () => {
    search = "category=my-school"
    const host = await mount()
    expect(host.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe("Debate Account")
    expect(host.querySelector("#settings-my-team [data-testid='my-team']")).not.toBeNull()
    expect(host.querySelector("#settings-my-school [data-testid='my-school']")).not.toBeNull()
    expect(host.querySelector("[data-editor-category='general']")).toBeNull()
  })

  it("opens Debate Account scrolled to Coaching styles for ?category=coaching-styles", async () => {
    vi.useFakeTimers()
    search = "category=coaching-styles"
    const scrolled: string[] = []
    const scroll = vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(function (this: Element) {
      scrolled.push(this.id)
    })
    const host = await mount()
    expect(host.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe("Debate Account")
    expect(host.querySelector("#coaching-styles[data-testid='CoachingStylesSection']")).not.toBeNull()
    await act(async () => {
      vi.advanceTimersByTime(100)
    })
    expect(scrolled).toEqual(["coaching-styles"])
    scroll.mockRestore()
  })

  it("shows sound effects in Interfaces without the removed per-tool storage list", async () => {
    const host = await mount()
    const ids = [...host.querySelectorAll("[data-testid]")].map((el) => el.getAttribute("data-testid"))
    expect(ids).not.toContain("ToolStorageList")
    expect(ids).toContain("SoundEffectsSection")
    expect(host.querySelector("#settings-sound-effects [data-testid='SoundEffectsSection']")).not.toBeNull()
    expect(host.textContent).not.toContain("Where each tool saves")
  })

  it("keeps read-aloud and on-device models on Sound & speech without sound effects", async () => {
    search = "category=sound-speech"
    const host = await mount()
    expect(host.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe("Sound & speech")
    const ids = [...host.querySelectorAll("[data-testid]")].map((el) => el.getAttribute("data-testid"))
    expect(ids).toContain("ReadAloudVoiceSection")
    expect(ids).toContain("OnDeviceModelsSection")
    expect(ids).not.toContain("SoundEffectsSection")
  })

  it("opens Interfaces for the old ?category=preferences General link", async () => {
    search = "category=preferences"
    const host = await mount()
    expect(host.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe("Interfaces")
    expect(host.querySelector("[data-testid='UserSettingsPanel']")).not.toBeNull()
    expect(host.textContent).not.toContain("Where each tool saves")
  })

  it("opens the editor's General rows on their own Editor prefs tab for ?category=general", async () => {
    search = "category=general"
    const host = await mount()
    expect(host.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe("Editor prefs")
    expect(host.querySelector("[data-editor-category='general']")).not.toBeNull()
    expect(host.querySelector("[data-testid='my-team']")).toBeNull()
  })

  it("stops retrying the ?category= anchor scroll once the panel unmounts", async () => {
    vi.useFakeTimers()
    search = "category=my-school"
    await mount()
    expect(vi.getTimerCount()).toBeGreaterThan(0)
    act(() => {
      for (const root of roots.splice(0)) root.unmount()
    })
    // next/link queues 1 ms requestIdleCallback fallbacks for prefetching;
    // flush those so only a leaked 100 ms anchor-scroll retry would remain.
    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(vi.getTimerCount()).toBe(0)
  })

  it("gives up on an anchor that never renders instead of polling forever", async () => {
    vi.useFakeTimers()
    search = "category=my-school"
    const host = await mount()
    host.querySelector("#settings-my-school")?.remove()
    const scroll = vi.spyOn(Element.prototype, "scrollIntoView")
    await act(async () => {
      vi.advanceTimersByTime(5000)
    })
    expect(scroll).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
    scroll.mockRestore()
  })
})
