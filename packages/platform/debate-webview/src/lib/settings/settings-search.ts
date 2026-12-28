/**
 * Search text for `/settings`: tab names, tab descriptions, and the copy of
 * each settings item (labels, descriptions/helper text, option names), so a
 * query like "zoom" finds the Accessibility tab that hosts Default document
 * zoom rather than returning "No settings match".
 *
 * Editor categories pull from Debate Editor's `SETTING_METADATA` (and
 * cyclable option labels). Site-owned tabs pull from the same constants the
 * React sections render, plus a small static list for inline copy that is
 * not exported.
 */

import {
  CYCLABLE_SETTINGS,
  SETTING_METADATA,
  type SettingMeta,
  type SettingsCategory,
} from "@debate-ai/editor/settings"
import {
  READ_VOICE_ENGINES,
  READ_VOICE_OPTIONS,
  READ_VOICE_PARTS,
} from "@debate-ai/editor/read-voice"
import { debateStyleNames } from "@debate-ai/timer/src/formats/debate-format-times"
import { NOTIFICATION_CATEGORIES } from "../notifications/preferences"

/** Font family picker names from `UserSettingsPanel` / `FONT_OPTIONS`. */
const FONT_FAMILY_NAMES = [
  "Theme Default",
  "Arial",
  "Courier New",
  "Garamond",
  "Georgia",
  "Inter",
  "Lato",
  "Merriweather",
  "Montserrat",
  "Nunito",
  "Open Sans",
  "Oswald",
  "Playfair Display",
  "Poppins",
  "PT Sans",
  "Raleway",
  "Roboto",
  "Roboto Mono",
  "Roboto Slab",
  "Source Code Pro",
  "Source Sans 3",
  "Times New Roman",
  "Trebuchet MS",
  "Ubuntu",
  "Verdana",
] as const

/** Color theme ids from `THEME_NAMES` (search matches the slug text users type). */
const COLOR_THEME_NAMES = [
  "new-york",
  "modern-minimal",
  "elegant-luxury",
  "cyberpunk",
  "twitter",
  "mocha-mousse",
  "amethyst-haze",
  "notebook",
  "doom-64",
  "catppuccin",
  "graphite",
  "perpetuity",
  "kodama-grove",
  "cosmic-night",
  "tangerine",
  "nature",
  "bold-tech",
  "amber-minimal",
  "supabase",
  "neo-brutalism",
  "quantum-rose",
  "solar-dusk",
  "bubblegum",
  "pink-lemonade",
  "claymorphism",
  "pastel-dreams",
] as const

/** Join parts into one lowercased haystack (empty strings dropped). */
function joinSearchParts(parts: Iterable<string | null | undefined>): string {
  return [...parts]
    .filter((part): part is string => typeof part === "string" && part.trim().length > 0)
    .join("\n")
    .toLowerCase()
}

/** Label, description, section, aliases, and (when present) dynamic description. */
function settingItemSearchText(meta: SettingMeta): string {
  const parts: Array<string | null | undefined> = [
    meta.label,
    meta.description,
    meta.section,
    ...(meta.aliases ?? []),
  ]
  if (meta.descriptionFn) {
    try {
      parts.push(meta.descriptionFn())
    } catch {
      // Host-dependent copy can throw before a host is configured; skip it.
    }
  }
  return joinSearchParts(parts)
}

/**
 * Whether a metadata row is visible on the web Settings page (same host
 * gates as the embedded editor panel; `revealWhen` is ignored so a
 * currently-collapsed dependent row can still surface its tab).
 */
function isWebVisibleSetting(meta: SettingMeta): boolean {
  if (meta.electronOnly || meta.windowsOnly) return false
  return true
}

/** Per editor category: concatenated item labels, descriptions, sections, aliases, option names. */
function buildEditorCategoryItemSearch(): ReadonlyMap<string, string> {
  const byCategory = new Map<string, string[]>()
  const push = (category: SettingsCategory, text: string) => {
    if (!text) return
    const list = byCategory.get(category)
    if (list) list.push(text)
    else byCategory.set(category, [text])
  }

  for (const meta of SETTING_METADATA) {
    if (!isWebVisibleSetting(meta)) continue
    push(meta.category, settingItemSearchText(meta))
  }

  const metaByKey = new Map(SETTING_METADATA.map((meta) => [meta.key, meta]))
  for (const cycle of CYCLABLE_SETTINGS) {
    const meta = metaByKey.get(cycle.key)
    if (!meta || !isWebVisibleSetting(meta)) continue
    push(meta.category, joinSearchParts(cycle.values.map((value) => value.label)))
  }

  const out = new Map<string, string>()
  for (const [category, parts] of byCategory) {
    out.set(category, joinSearchParts(parts))
  }
  return out
}

const EDITOR_CATEGORY_ITEM_SEARCH = buildEditorCategoryItemSearch()

/** Sound-effects picker labels + helper text (mirrors `SoundEffectsSection`). */
const SOUND_EFFECT_ITEM_SEARCH = joinSearchParts([
  "Sound effects",
  "UI sound effects",
  "All effects",
  "Every interaction plays a sound — the sidebar and drawers opening and closing, the search palette, and the timers.",
  "Minimal",
  "Only the sounds that confirm a change or alert you — a sidebar or drawer opening, a timer finishing. The decorative blips and bounces stay silent.",
  "Off",
  "No sound effects at all.",
])

const READ_ALOUD_ITEM_SEARCH = joinSearchParts([
  "Read aloud voice & speed",
  "How fast, and with which engine and voice, the card editor's Read aloud button speaks",
  "Speed",
  "Engine",
  "Voice",
  ...READ_VOICE_PARTS.flatMap((part) => [part.label, part.description]),
  ...READ_VOICE_ENGINES.flatMap((engine) => [engine.label, engine.description]),
  ...READ_VOICE_OPTIONS.map((option) => option.label),
])

const ON_DEVICE_MODELS_ITEM_SEARCH = joinSearchParts([
  "On-device speech models",
  "Kokoro voice",
  "Reads cards aloud in the card editor (Read aloud), with no server and no daily limit.",
  "Moonshine transcription",
  "Transcribes captions for a joined round recording on this device.",
])

const GENERAL_ITEM_SEARCH = joinSearchParts([
  "Font size",
  "12px",
  "13px",
  "14px",
  "15px",
  "16px",
  "18px",
  "20px",
  "Font family",
  ...FONT_FAMILY_NAMES,
  "Applies immediately in this browser",
  "Color theme",
  ...COLOR_THEME_NAMES,
  "Custom theme",
  "Custom theme…",
  "The same picker as the dock's palette icon",
  "Light / dark mode",
  "light",
  "dark",
  "system",
  "Reset to defaults",
  "Account & display",
  "Animate sidebar icons",
  "Show school mascots",
  "Show school logos with team names",
])

const ACCOUNT_ITEM_SEARCH = joinSearchParts([
  "Debate style",
  "Already-created flows won't be affected by this setting.",
  ...debateStyleNames,
  "Sign-in & security",
  "Passkeys",
  "Sign in with your fingerprint, face, screen lock or a security key",
  "Two-factor authentication",
  "Authenticator app",
  "Tabroom",
  "Tabroom login",
  "Tabroom email",
  "Tabroom password",
  "Pairing invites",
  "Registered team name",
  "Save team name",
  "ballot",
  "ballots",
  "API & MCP server",
  "MCP",
  "API keys",
  "Your AI key",
  "OpenRouter",
  "Anthropic",
  "Coaching styles",
  "Each AI coach remembers the style you last picked",
  "Get AI feedback",
  "Ask the coach",
  "Coach debrief",
  "Judge feedback style",
  "Reset all to Standard",
  "Subscription",
  "Upgrade subscription",
  "Plans & AI request limits",
  "Today's AI requests",
  "AI requests",
  "Pro VIP",
  "Research Team",
  "pricing",
  "Free",
  "card AI analyses",
  "card searches",
  "Refer friends",
  "Give $5, get $5",
  "referral",
  "My team",
  "My school",
  "Save my team",
  "Claim a school",
])

const NOTIFICATIONS_ITEM_SEARCH = joinSearchParts([
  "Email notifications",
  "Unsubscribe from all Debate AI emails",
  "Push notifications",
  "Notices",
  "Emails",
  ...NOTIFICATION_CATEGORIES.flatMap((category) => [category.label, category.description]),
])

const PRIVACY_ITEM_SEARCH = joinSearchParts([
  "Recording release",
  "I agree: publish my recordings and video with the choices below",
  "Don't publish my recordings",
  "Nothing you record is shared. This is the default.",
  "What is published",
  "Audio and video",
  "Audio only",
  "Your camera is left out; only your voice is published.",
  "How you are credited",
  "Anonymous contributor",
  "Your name is hidden.",
  "Username",
  "Public username",
  "Real name",
  "Full name",
  "Download your data",
  "Download everything",
  "Download settings only",
  "Export",
  "Restore from a download",
  "Restore",
  "Import",
  "Your saved round recordings",
  "Recordings you uploaded with Save to cloud. Only you can play them.",
  "Download MP3",
  "Delete your data",
  "Privacy policy",
])

/** Site-owned tab ids → item copy (labels, helpers, option names). */
const INTERFACES_ITEM_SEARCH = joinSearchParts([GENERAL_ITEM_SEARCH, SOUND_EFFECT_ITEM_SEARCH])
const SITE_CATEGORY_ITEM_SEARCH: ReadonlyMap<string, string> = new Map([
  // Interfaces holds former General rows plus sound effects; `preferences` kept for old links.
  ["interfaces", INTERFACES_ITEM_SEARCH],
  ["preferences", INTERFACES_ITEM_SEARCH],
  ["account", ACCOUNT_ITEM_SEARCH],
  [
    "sound-speech",
    joinSearchParts([READ_ALOUD_ITEM_SEARCH, ON_DEVICE_MODELS_ITEM_SEARCH]),
  ],
  ["notifications", NOTIFICATIONS_ITEM_SEARCH],
  ["privacy", PRIVACY_ITEM_SEARCH],
])

/** Item-level search text for a settings category id, or empty when unknown. */
export function settingsCategoryItemSearchText(categoryId: string): string {
  return EDITOR_CATEGORY_ITEM_SEARCH.get(categoryId) ?? SITE_CATEGORY_ITEM_SEARCH.get(categoryId) ?? ""
}

/**
 * True when `query` (already trimmed; case-insensitive) matches the tab
 * label, tab description, or any settings-item copy under that tab.
 */
export function settingsCategoryMatchesQuery(
  categoryId: string,
  label: string,
  description: string | undefined,
  query: string,
): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  if (label.toLowerCase().includes(q)) return true
  if (description?.toLowerCase().includes(q)) return true
  return settingsCategoryItemSearchText(categoryId).includes(q)
}

/** One slice of a setting description after splitting on the search query. */
export type SettingsSearchMatchSegment = { text: string; matched: boolean }

/**
 * Split `text` on case-insensitive substring matches of `query` so callers
 * can wrap the matched slices in a yellow `<mark>`. Empty / whitespace-only
 * queries return the whole string unmatched.
 */
export function splitSettingsSearchMatch(text: string, query: string): SettingsSearchMatchSegment[] {
  const trimmed = query.trim()
  if (!trimmed) return [{ text, matched: false }]

  const pattern = new RegExp(trimmed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "ig")
  const segments: SettingsSearchMatchSegment[] = []
  let lastIndex = 0
  let match: RegExpExecArray | null

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ text: text.slice(lastIndex, match.index), matched: false })
    }
    segments.push({ text: match[0], matched: true })
    lastIndex = match.index + match[0].length
  }
  if (lastIndex < text.length) {
    segments.push({ text: text.slice(lastIndex), matched: false })
  }

  return segments.length > 0 ? segments : [{ text, matched: false }]
}

/** Class on yellow `<mark>`s painted into setting item descriptions. */
export const SETTINGS_SEARCH_MARK_CLASS = "dai-settings-search-mark"

/** Editor setting rows only — React descriptions use {@link HighlightedSettingText}. */
const SETTINGS_DESC_SELECTOR = ".pmd-settings-row-desc"

/**
 * Paint (or clear) yellow search highlights inside Debate Editor setting-item
 * description nodes under `root`. Remembers each node's plain text on first
 * touch so re-running with a new query does not stack marks.
 */
export function applySettingsDescriptionHighlights(root: ParentNode, query: string): void {
  const q = query.trim()
  for (const el of root.querySelectorAll<HTMLElement>(SETTINGS_DESC_SELECTOR)) {
    if (el.dataset["searchPlain"] === undefined) {
      el.dataset["searchPlain"] = el.textContent ?? ""
    }
    const plain = el.dataset["searchPlain"] ?? ""
    el.replaceChildren()
    if (!q) {
      el.appendChild(document.createTextNode(plain))
      continue
    }
    for (const segment of splitSettingsSearchMatch(plain, q)) {
      if (segment.matched) {
        const mark = document.createElement("mark")
        mark.className = SETTINGS_SEARCH_MARK_CLASS
        mark.textContent = segment.text
        el.appendChild(mark)
      } else if (segment.text) {
        el.appendChild(document.createTextNode(segment.text))
      }
    }
  }
}
