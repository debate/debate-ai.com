"use client"

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react"
import type { ComponentType, ReactNode } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { Bell, Brain, BrainCog, HardDrive, Search, Server, Settings, MessageSquareText, ShieldCheck, SlidersHorizontal, UserCircle, UserCog, Volume2, Wand2 } from "lucide-react"
// Static import so bundling confines this ~15k-line global stylesheet to
// the settings routes' own chunk — never loaded by the host app's main bundle.
import "@debate-ai/editor/styles.css"
import { DebateEditorSettingsSection } from "@debate-ai/editor/settings-section"
import type { SettingsCategory } from "@debate-ai/editor/settings"
import { DEBATE_EDITOR_SETTINGS_TABS } from "@debate-ai/editor/settings-tabs"
import { UserSettingsPanel } from "@debate-ai/round"
import { MyRankedTeamsSettings } from "@debate-ai/rankings/leaderboard"
import { TeamCoachingSection } from "./sections/TeamCoachingSection"
import { MySchoolSettings } from "@debate-ai/rankings/src/schools/ui/MySchoolSettings"
import { OwnAiKeySection } from "./sections/OwnAiKeySection"
import { TabroomLoginSection } from "./sections/TabroomLoginSection"
import { PairingInvitesSection } from "./sections/PairingInvitesSection"
import { SoundEffectsSection } from "./sections/SoundEffectsSection"
import { CoachingStylesSection } from "./sections/CoachingStylesSection"
import { SubscriptionSection } from "./sections/SubscriptionSection"
import { OnDeviceModelsSection } from "./sections/OnDeviceModelsSection"
import { ReadAloudVoiceSection } from "./sections/ReadAloudVoiceSection"
import { SidebarIconAnimationsSection } from "./sections/SidebarIconAnimationsSection"
import { SchoolArtSection } from "./sections/SchoolArtSection"
import { PrivacySettingsSection } from "./sections/PrivacySettingsSection"
import { NotificationsSettingsSection } from "./sections/NotificationsSettingsSection"
import { McpServerSection } from "./sections/McpServerSection"
import { PasskeysSection, TwoFactorSection } from "./sections/AccountSecuritySection"
import { useSession } from "../../lib/hooks/useSession"
import { EDITOR_SETTINGS_TABS } from "../../lib/editor-preferences"
import { useEditorPreferencesSync } from "../../lib/hooks/useEditorPreferencesSync"
import { DEBATE_EDITOR_TAB_ICONS } from "./debate-editor/debate-editor-tab-icons"
import { ResearchSettingsTab } from "./ResearchSettingsTab"
import { researchSectionOfTab, researchSettingsPages } from "@debate-ai/qwksearch/lib/settings-paths"
import { SITE_LINKS } from "../../lib/nav/dock-menu-sections"
import { getHostConfig } from "../../host/config"
import { Button } from "../../ui/primitives/button"
import { openReferralDialog } from "../../lib/referrals/referral-dialog"
import { FeedbackDialog } from "./FeedbackDialog"
import { HighlightedSettingText, SettingsSearchQueryContext } from "./HighlightedSettingText"
import {
  applySettingsDescriptionHighlights,
  settingsCategoryMatchesQuery,
} from "../../lib/settings/settings-search"

// Interfaces: display preferences (font size, font family, color theme,
// light/dark) — rendered by `UserSettingsPanel` without `debateStyle` — plus
// UI sound effects, tool storage, sidebar animations and school art. Debate
// style, coaching styles, My team and My school live on Debate Account.
// Replaces the old General tab (`?category=preferences`, still aliased below;
// `/settings/preferences` redirects here).
const INTERFACES_TAB = "interfaces"
/** @deprecated Prefer {@link INTERFACES_TAB}; kept for old `?category=preferences` links. */
const PREFERENCES_TAB = "preferences"
/** Display rows on Interfaces; Debate style is mounted on Debate Account instead. */
const INTERFACES_USER_SETTINGS_FIELDS = [
  "fontSize",
  "fontFamily",
  "colorTheme",
  "themeMode",
] as const
/** Account-only preference row relocated from Interfaces / General. */
const ACCOUNT_USER_SETTINGS_FIELDS = ["debateStyle"] as const
// Read-aloud voice and on-device speech models (sound effects live in Interfaces).
const SOUND_SPEECH_TAB = "sound-speech"
// Old General (`preferences`) opens Interfaces. My team / My school and MCP
// fold into Debate Account (still reachable via their old `?category=` ids).
// `coaching-styles` opens Debate Account at the Coaching styles block: Settings
// → Saved data → Manage and Ctrl/Cmd-K link each saved coaching-style record
// (`coachPersonaPreferences`) there.
const TAB_ALIASES: Record<string, { tab: TabId; anchor: string }> = {
  [PREFERENCES_TAB]: { tab: INTERFACES_TAB, anchor: "" },
  "my-team": { tab: "account", anchor: "settings-my-team" },
  "my-school": { tab: "account", anchor: "settings-my-school" },
  mcp: { tab: "account", anchor: "settings-api" },
  passkeys: { tab: "account", anchor: "settings-passkeys" },
  "two-factor": { tab: "account", anchor: "settings-two-factor" },
  "coaching-styles": { tab: "account", anchor: "coaching-styles" },
  "pairing-invites": { tab: "account", anchor: "settings-pairing-invites" },
}
// The editor's own General category (workspace, word counts, backup, about
// this install…), listed first under the Editor heading. Its id stays
// `general`, so `?category=general` links land on it; only the label
// changes, to keep it apart from the site's Interfaces tab.
const EDITOR_PREFS_LABEL = "Editor prefs"
// The recording release (publish or not, audio only, how the viewer is
// credited), the privacy policy link, data downloads and deletion requests
// (`PrivacySettingsSection`).
const PRIVACY_TAB = "privacy"
/** Email unsubscribe and OS/browser push (`NotificationsSettingsSection`). */
const NOTIFICATIONS_TAB = "notifications"
// Debate Account: debate style, then sign-in security — passkeys and two-factor
// (`AccountSecuritySection`) — then the Tabroom email/password for ballot
// control (`TabroomLoginSection`), API access: the hosted MCP server's URL,
// its setup guide and the account's API keys (`McpServerSection`, formerly its
// own "MCP server & API" tab, still reachable as `?category=mcp`), then
// subscription / AI usage mid-page (`SubscriptionSection`, so Own AI key can
// stay "below" that copy), the viewer's own AI provider key
// (`OwnAiKeySection`, formerly in General), and the team and school they claim
// (`MyRankedTeamsSettings`, `MySchoolSettings`, formerly in General; still
// reachable as `?category=my-team` / `my-school`), and the registered team
// name that pairing invites listen to (`PairingInvitesSection`).
const ACCOUNT_TAB = "account"
/** A research section's tab id: `research-<section key>` (see `researchTabId`). */
type ResearchTabId = `research-${string}`
type TabId =
  | SettingsCategory
  | typeof INTERFACES_TAB
  | typeof ACCOUNT_TAB
  | typeof SOUND_SPEECH_TAB
  | typeof PRIVACY_TAB
  | typeof NOTIFICATIONS_TAB
  | ResearchTabId
/** A sidebar entry; `group` is the heading it sits under (none for the top block). */
type Category = { id: TabId; label: string; group?: string }

// The research agent's settings sections (`research-agent-ui/settings`'s
// list), listed after the editor's tabs under their own heading. Each renders
// that section's pane in place (`ResearchSettingsTab`); they used to be a
// separate page, `/settings/research/<section>` (now a redirect here).
const RESEARCH_PAGES = researchSettingsPages()
const RESEARCH_TABS: readonly Category[] = RESEARCH_PAGES.map((page) => ({
  id: page.tabId as ResearchTabId,
  label: page.name,
  group: "Research agent",
}))

// Three blocks: the site-wide tabs (Debate Account, Interfaces, Sound & speech, Privacy), the
// editor's tabs under an Editor heading, and the research agent's sections.
// The editor tabs and their order come from `lib/editor-preferences.ts`, so
// the set of categories shown here and the set mirrored to the account
// cannot drift; its General category is relabelled "Editor prefs" rather
// than shown as a second "General".
const CATEGORIES: readonly Category[] = [
  { id: ACCOUNT_TAB, label: "Debate Account" },
  { id: INTERFACES_TAB, label: "Interfaces" },
  { id: SOUND_SPEECH_TAB, label: "Sound & speech" },
  { id: NOTIFICATIONS_TAB, label: "Notifications" },
  { id: PRIVACY_TAB, label: "Privacy" },
  ...EDITOR_SETTINGS_TABS.map((tab) => ({
    ...tab,
    label: tab.id === "general" ? EDITOR_PREFS_LABEL : tab.label,
    group: "Editor",
  })),
  ...RESEARCH_TABS,
]

/** A `?category=` value as the tab to open and, for a folded-in tab, the block to scroll to. */
function resolveCategory(value: string | null): { tab: string | null; anchor: string | null } {
  const alias = value ? TAB_ALIASES[value] : undefined
  return alias ? alias : { tab: value, anchor: null }
}

// research-agent-ui names each section's icon; the lucide components live here.
const RESEARCH_ICONS: Record<string, ComponentType<{ size?: number }>> = {
  account: UserCircle,
  models: BrainCog,
  mcpservers: Server,
  "skills-memory": Brain,
  searchEngines: Search,
  search: Search,
  fileSources: HardDrive,
  aiRewriteModes: Wand2,
  voice: Volume2,
}

// Sidebar icon and header subtitle per category, in the style of the
// research workspace's settings (components/qwksearch/Settings). The editor
// categories' descriptions come with Debate Editor's exported tab list.
const CATEGORY_DETAILS: Record<string, { icon: ComponentType<{ size?: number }>; description: string }> = {
  [INTERFACES_TAB]: {
    icon: SlidersHorizontal,
    description:
      "Your plan, font, theme, sound effects, where tools save, and sidebar animations.",
  },
  [SOUND_SPEECH_TAB]: {
    icon: Volume2,
    description: "The read-aloud voice and the speech models that run on this device.",
  },
  [NOTIFICATIONS_TAB]: {
    icon: Bell,
    description:
      "Unsubscribe from all Debate AI emails, and enable push notifications in the native app or this browser.",
  },
  [PRIVACY_TAB]: {
    icon: ShieldCheck,
    description:
      "Whether your recordings can be published, audio only or with video, how you are credited, the privacy policy, and deleting your data.",
  },
  [ACCOUNT_TAB]: {
    icon: UserCog,
    description:
      "Debate style, passkeys, two-factor authentication, Tabroom login for ballots, pairing invites for your registered team, API keys and the MCP server for AI tools, subscription and AI request limits, your own AI provider key, coaching styles, and your team and school claims.",
  },
  ...Object.fromEntries(
    DEBATE_EDITOR_SETTINGS_TABS.map((tab) => [tab.id, { icon: DEBATE_EDITOR_TAB_ICONS[tab.id] ?? Settings, description: tab.description }]),
  ),
  ...Object.fromEntries(
    RESEARCH_PAGES.map((page) => [page.tabId, { icon: RESEARCH_ICONS[page.key] ?? Search, description: page.description }]),
  ),
}

// `dai-` rather than the editor's `pmd-` prefix: its stylesheet already
// styles `.pmd-settings-sidebar` for its own modal.
const SIDEBAR_CSS = `
.dai-settings-shell { display: flex; height: 100%; min-height: 0; }
.dai-settings-sidebar { width: 240px; flex-shrink: 0; height: 100%; display: flex; flex-direction: column;
  box-sizing: border-box; padding: 12px; overflow-y: auto;
  border-right: 1px solid var(--pmd-border, rgba(127, 127, 127, 0.25)); }
.dai-settings-sidebar-nav { flex: 1; }
.dai-settings-main { flex: 1; min-width: 0; height: 100%; overflow-y: auto; box-sizing: border-box; padding: 12px 24px 24px; }
.dai-settings-nav-item { display: flex; align-items: center; gap: 10px; width: 100%; padding: 7px 10px;
  border: none; border-radius: 8px; background: none; color: inherit; font: inherit; font-size: 14px;
  text-align: left; cursor: pointer; opacity: 0.75; transition: background 150ms, opacity 150ms; }
.dai-settings-nav-item:hover { background: rgba(127, 127, 127, 0.12); opacity: 1; }
.dai-settings-nav-item[aria-selected="true"] { background: rgba(127, 127, 127, 0.18); opacity: 1; font-weight: 600; }
.dai-settings-search { width: 100%; box-sizing: border-box; padding: 7px 10px 7px 32px; border: none;
  border-radius: 8px; background: rgba(127, 127, 127, 0.12); color: inherit; font: inherit; font-size: 14px; outline: none; }
.dai-settings-group { margin: 14px 0 4px; padding: 0 10px; font-size: 11px; font-weight: 600;
  text-transform: uppercase; letter-spacing: 0.04em; opacity: 0.55; }
.dai-settings-search:focus { box-shadow: 0 0 0 1px rgba(127, 127, 127, 0.4); }
.dai-settings-footer { margin-top: 16px; padding-top: 10px; display: flex; flex-wrap: wrap; gap: 2px 4px;
  border-top: 1px solid var(--pmd-border, rgba(127, 127, 127, 0.25)); }
.dai-settings-footer-link { border: none; background: none; cursor: pointer; font-family: inherit; display: inline-flex; align-items: center; gap: 6px; padding: 4px 6px; border-radius: 6px;
  color: inherit; font-size: 12px; text-decoration: none; opacity: 0.65; }
.dai-settings-footer-link:hover { background: rgba(127, 127, 127, 0.12); opacity: 1; }
.dai-settings-search-mark { background: #ffe566; color: inherit; border-radius: 2px; padding: 0 1px; }
@media (max-width: 640px) {
  .dai-settings-shell { flex-direction: column; height: auto; }
  .dai-settings-sidebar { width: 100%; height: auto; border-right: none;
    border-bottom: 1px solid var(--pmd-border, rgba(127, 127, 127, 0.25)); }
  .dai-settings-main { height: auto; overflow: visible; padding: 12px 16px 24px; }
}
`

/**
 * The host's own tabs, slotted in right after Interfaces. Read when the
 * panel renders, since hosts configure themselves before the first render.
 */
function useCategories() {
  return useMemo(() => {
    const sections = getHostConfig().settingsSections ?? []
    const categories: Category[] = [...CATEGORIES]
    const interfacesIndex = categories.findIndex((category) => category.id === INTERFACES_TAB)
    const insertAt = interfacesIndex >= 0 ? interfacesIndex + 1 : 1
    categories.splice(insertAt, 0, ...sections.map(({ id, label }) => ({ id: id as TabId, label })))
    const details = { ...CATEGORY_DETAILS }
    for (const section of sections) {
      details[section.id] = { icon: section.icon ?? Settings, description: section.description }
    }
    return { categories, details, sections }
  }, [])
}

/**
 * The site's footer links (`FOOTER_LINKS` from `@debate-ai/videos`, the same
 * list the app sidebar's footer and the dock's Site Links menu read), pinned
 * to the bottom of the settings sidebar. App routes go through `Link`; the
 * help docs and outside sites get a real page load (see `hardNavigate`).
 * A Feedback button after Support opens {@link FeedbackDialog}.
 */
function SettingsSidebarFooter() {
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  // Feedback sits right after Support (after Docs when there is no Support).
  const feedbackAfter = SITE_LINKS.some((link) => link.text === "Support") ? "Support" : "Docs"
  const feedbackButton = (
    <button key="feedback" type="button" className="dai-settings-footer-link" onClick={() => setFeedbackOpen(true)}>
      <MessageSquareText size={13} className="h-[13px] w-[13px]" />
      <span>Feedback</span>
    </button>
  )
  return (
    <nav className="dai-settings-footer" aria-label="Site links">
      {SITE_LINKS.flatMap((link) => {
        const isExternal = link.url.startsWith("http")
        const content = (
          <>
            <link.icon size={13} className="h-[13px] w-[13px]" />
            <span>{link.text}</span>
          </>
        )
        const item = isExternal || link.hardNavigate ? (
          <a
            key={link.text}
            href={link.url}
            target={isExternal ? "_blank" : undefined}
            rel={isExternal ? "noopener noreferrer" : undefined}
            className="dai-settings-footer-link"
          >
            {content}
          </a>
        ) : (
          <Link key={link.text} href={link.url} className="dai-settings-footer-link">
            {content}
          </Link>
        )
        return link.text === feedbackAfter ? [item, feedbackButton] : [item]
      })}
      <FeedbackDialog open={feedbackOpen} onOpenChange={setFeedbackOpen} />
    </nav>
  )
}

/** A titled block inside a tab, with an id `?category=` aliases scroll to. */
function SettingsGroup({ id, title, children }: { id?: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-label={title} style={{ marginBottom: 24, scrollMarginTop: 12 }}>
      <h3
        style={{
          margin: "0 0 10px",
          fontSize: 11,
          fontWeight: 600,
          textTransform: "uppercase",
          letterSpacing: "0.04em",
          opacity: 0.55,
        }}
      >
        {title}
      </h3>
      {children}
    </section>
  )
}

/**
 * @param sidebarHeader Rendered above the search box at the top of the
 *   sidebar (the settings page puts its title there).
 */
export function EditorSettingsPanel({ sidebarHeader }: { sidebarHeader?: ReactNode } = {}) {
  // The panel reads `?category=` with useSearchParams(), which needs a
  // Suspense boundary or a statically rendered page fails to render.
  return (
    <Suspense fallback={null}>
      <EditorSettingsPanelContent sidebarHeader={sidebarHeader} />
    </Suspense>
  )
}

function EditorSettingsPanelContent({ sidebarHeader }: { sidebarHeader?: ReactNode }) {
  const searchParams = useSearchParams()
  const { categories, details, sections } = useCategories()
  const isTabId = (value: string | null): value is TabId => categories.some((category) => category.id === value)
  const requestedCategory = searchParams.get("category")
  const requested = resolveCategory(requestedCategory)
  const [active, setActive] = useState<TabId>(isTabId(requested.tab) ? requested.tab : INTERFACES_TAB)
  // Follow `?category=` when it changes under a mounted page — the research
  // agent's "open settings" pushes `/settings?category=research-…`.
  useEffect(() => {
    if (isTabId(requested.tab)) setActive(requested.tab)
  }, [requestedCategory])
  // A folded-in tab (`?category=my-school`, …) opens Interfaces scrolled to its
  // block. Retried briefly, since some blocks render only once data loads.
  useEffect(() => {
    if (!requested.anchor) return
    let tries = 0
    const timer = window.setInterval(() => {
      const el = document.getElementById(requested.anchor!)
      if (el || ++tries > 20) window.clearInterval(timer)
      el?.scrollIntoView({ block: "start" })
    }, 100)
    return () => window.clearInterval(timer)
  }, [requestedCategory])
  const selectTab = (id: TabId) => {
    setActive(id)
    // Mirror the tab into the URL so it can be linked to, without a
    // navigation (a hash only applies to the tab it was opened on).
    const url = new URL(window.location.href)
    url.searchParams.set("category", id)
    url.hash = ""
    window.history.replaceState(window.history.state, "", url)
  }
  const [query, setQuery] = useState("")
  // Hydrates the editor's store from the account, then mirrors the keys
  // whose rows render back to it (see the hook for why rendered rows decide).
  const { ready, revision, noteRenderedKeys } = useEditorPreferencesSync()
  const { user } = useSession()
  const mainRef = useRef<HTMLDivElement>(null)

  // Match tab labels/descriptions and every settings item's copy (labels,
  // descriptions/helper text, option names) so e.g. "zoom" finds Accessibility.
  const filtered = useMemo(() => {
    const q = query.trim()
    if (!q) return categories
    return categories.filter(({ id, label }) =>
      settingsCategoryMatchesQuery(id, label, details[id]?.description, q),
    )
  }, [query, categories, details])
  const activeCategory = categories.find((category) => category.id === active)
  const activeHostSection = sections.find((section) => section.id === active)

  const paintDescriptionHighlights = useCallback(() => {
    if (mainRef.current) applySettingsDescriptionHighlights(mainRef.current, query)
  }, [query])

  // Editor rows are plain DOM (`.pmd-settings-row-desc`); re-paint when the
  // query changes or after a category panel finishes building.
  useEffect(() => {
    paintDescriptionHighlights()
  }, [paintDescriptionHighlights, active, ready])

  const onEditorRowsRendered = useCallback(
    (keys: string[]) => {
      noteRenderedKeys(keys)
      // Rows mount async inside DebateEditorSettingsSection; paint after layout.
      requestAnimationFrame(paintDescriptionHighlights)
    },
    [noteRenderedKeys, paintDescriptionHighlights],
  )

  return (
    <SettingsSearchQueryContext.Provider value={query}>
      <div style={{ fontFamily: "system-ui, sans-serif", height: "100%" }}>
        <style>{SIDEBAR_CSS}</style>
        <div className="dai-settings-shell">
          <div className="dai-settings-sidebar" role="navigation" aria-label="Settings">
            {sidebarHeader}
            <div style={{ position: "relative", marginBottom: 10 }}>
              <span style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", opacity: 0.5, display: "flex" }}>
                <Search size={15} />
              </span>
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search settings"
                aria-label="Search settings"
                className="dai-settings-search"
              />
            </div>
            <div
              role="tablist"
              aria-label="Settings categories"
              aria-orientation="vertical"
              className="dai-settings-sidebar-nav"
              style={{ display: "flex", flexDirection: "column", gap: 2 }}
            >
              {filtered.length === 0 && (
                <p style={{ fontSize: 13, opacity: 0.6, padding: "6px 10px", margin: 0 }}>
                  No settings match &ldquo;{query.trim()}&rdquo;.
                </p>
              )}
              {filtered.map(({ id, label }, index) => {
                const Icon = details[id]?.icon ?? Settings
                const group = filtered[index].group
                const startsGroup = group !== undefined && group !== filtered[index - 1]?.group
                return (
                  <div key={id} style={{ display: "contents" }}>
                    {startsGroup && (
                      <p className="dai-settings-group" role="presentation">
                        {group}
                      </p>
                    )}
                    <button
                      type="button"
                      role="tab"
                      aria-selected={active === id}
                      onClick={() => selectTab(id)}
                      className="dai-settings-nav-item"
                    >
                      <Icon size={17} />
                      <span>{label}</span>
                    </button>
                  </div>
                )
              })}
            </div>
            <SettingsSidebarFooter />
          </div>
          <div className="dai-settings-main" ref={mainRef}>
            <div
              style={{
                paddingBottom: 12,
                marginBottom: 12,
                borderBottom: "1px solid var(--pmd-border, rgba(127, 127, 127, 0.25))",
              }}
            >
              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>{activeCategory?.label}</h3>
              {details[active]?.description ? (
                <HighlightedSettingText
                  text={details[active]!.description}
                  as="p"
                  style={{ margin: "2px 0 0", fontSize: 13, opacity: 0.6 }}
                />
              ) : null}
            </div>
            {activeHostSection ? (
              <activeHostSection.component />
            ) : researchSectionOfTab(active) !== null ? (
              <ResearchSettingsTab section={researchSectionOfTab(active)!} />
            ) : active === ACCOUNT_TAB ? (
              <>
                <SettingsGroup id="settings-debate-style" title="Debate style">
                  <UserSettingsPanel embedded fields={ACCOUNT_USER_SETTINGS_FIELDS} />
                </SettingsGroup>
                <SettingsGroup id="settings-security" title="Sign-in & security">
                  <div id="settings-passkeys" style={{ marginBottom: 16, scrollMarginTop: 12 }}>
                    <PasskeysSection signedIn={Boolean(user)} />
                  </div>
                  <div id="settings-two-factor" style={{ scrollMarginTop: 12 }}>
                    <TwoFactorSection
                      signedIn={Boolean(user)}
                      enabled={Boolean((user as { twoFactorEnabled?: boolean | null } | null)?.twoFactorEnabled)}
                    />
                  </div>
                </SettingsGroup>
                <SettingsGroup id="settings-tabroom-group" title="Tabroom">
                  <TabroomLoginSection signedIn={Boolean(user)} />
                </SettingsGroup>
                <SettingsGroup id="settings-pairing-invites" title="Pairing invites">
                  <PairingInvitesSection signedIn={Boolean(user)} />
                </SettingsGroup>
                <SettingsGroup id="settings-api" title="API & MCP server">
                  <McpServerSection signedIn={Boolean(user)} />
                </SettingsGroup>
                <SettingsGroup id="settings-subscription" title="Subscription">
                  <SubscriptionSection />
                </SettingsGroup>
                <SettingsGroup id="settings-ai-key" title="Your AI key">
                  <OwnAiKeySection />
                </SettingsGroup>
                <CoachingStylesSection />
                <SettingsGroup id="settings-referral" title="Refer friends">
                  <div id="settings-referral-link" style={{ scrollMarginTop: 12 }}>
                    <HighlightedSettingText
                      text="Give $5, get $5 — share your link; when a friend signs up, you both get wallet credits (max 10 rewards)."
                      as="p"
                      style={{ margin: "0 0 10px", fontSize: 13, opacity: 0.75 }}
                    />
                    <Button variant="outline" onClick={() => void openReferralDialog()}>
                      Open referral program
                    </Button>
                  </div>
                </SettingsGroup>
                <SettingsGroup id="settings-my-team" title="My team">
                  <MyRankedTeamsSettings />
                  <TeamCoachingSection />
                </SettingsGroup>
                <SettingsGroup id="settings-my-school" title="My school">
                  <MySchoolSettings />
                </SettingsGroup>
              </>
            ) : active === NOTIFICATIONS_TAB ? (
              <NotificationsSettingsSection signedIn={Boolean(user)} />
            ) : active === PRIVACY_TAB ? (
              <PrivacySettingsSection accountName={user?.name ?? null} signedIn={Boolean(user)} />
            ) : active === SOUND_SPEECH_TAB ? (
              <>
                <ReadAloudVoiceSection />
                <OnDeviceModelsSection />
              </>
            ) : active === INTERFACES_TAB ? (
              <>
                <SettingsGroup title="Account & display">
                  <UserSettingsPanel embedded fields={INTERFACES_USER_SETTINGS_FIELDS} />
                  <SidebarIconAnimationsSection />
                  <SchoolArtSection />
                </SettingsGroup>
                <SettingsGroup id="settings-sound-effects" title="Sound effects">
                  <SoundEffectsSection />
                </SettingsGroup>
              </>
            ) : (
              // One category at a time: the editor ties each row's store
              // subscription to the panel built last, so switching tabs
              // rebuilds from the store rather than revealing a stale render.
              ready ? (
                <DebateEditorSettingsSection
                  key={revision}
                  category={active as SettingsCategory}
                  onRowsRendered={onEditorRowsRendered}
                />
              ) : (
                <p style={{ fontSize: 14, opacity: 0.7 }}>Loading…</p>
              )
            )}
          </div>
        </div>
      </div>
    </SettingsSearchQueryContext.Provider>
  )
}
