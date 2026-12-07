/**
 * @fileoverview Notification categories and per-category preferences for
 * Settings → Notifications: every kind of in-app notice and email the product
 * sends belongs to one category, and each category has two switches, Notices
 * (the in-app feed) and Emails.
 *
 * Shared by the settings UI and the server, which stores the choices as JSON
 * in `user_settings.notification_preferences` and checks them before it
 * writes a notice or sends mail. Sign-in links are not a category: they are
 * always sent, whatever is switched off here or unsubscribed.
 *
 * @module lib/notifications/preferences
 */

export interface NotificationCategory {
  id: string
  label: string
  description: string
  /** `notifications.type` values that belong to this category. */
  noticeTypes: readonly string[]
  /** Email kinds (template ids, or a sender's own name) that belong to this category. */
  emailKinds: readonly string[]
  /** Only sent to moderators and admins, so only they see the row. */
  staffOnly?: boolean
  /** Sent by email only: it has no in-app notice, so the Notices switch is not shown. */
  emailOnly?: boolean
}

export const NOTIFICATION_CATEGORIES = [
  {
    id: "product-updates",
    label: "Product updates",
    description: "Announcements, new features and tips from the Debate AI team.",
    noticeTypes: ["announcement"],
    emailKinds: ["welcome", "welcome-digest", "coach-features", "campaign"],
  },
  {
    id: "digest",
    label: "Digest",
    description: "A weekly email summarizing the newest files, videos and practice drills.",
    noticeTypes: [],
    emailKinds: ["digest"],
    emailOnly: true,
  },
  {
    id: "daily-best-card",
    label: "Daily Best Card",
    description: "The day's best card, picked from what the community submitted.",
    noticeTypes: ["daily_best_card"],
    emailKinds: ["daily-best-card"],
  },
  {
    id: "contributor-awards",
    label: "Contributor awards",
    description: "Awards for cards and research you contributed.",
    noticeTypes: ["contributor_award"],
    emailKinds: ["contributor-award"],
  },
  {
    id: "prediction-markets",
    label: "Prediction markets",
    description: "When a market you bet on settles or is voided.",
    noticeTypes: ["prediction_market"],
    emailKinds: ["prediction-market"],
  },
  {
    id: "comments-mentions",
    label: "Comments and mentions",
    description: "Replies to your comments and times someone mentions you.",
    noticeTypes: ["comment_reply", "mention"],
    emailKinds: ["comment-reply", "mention"],
  },
  {
    id: "forum-replies",
    label: "Forum replies",
    description: "New replies in forum threads you started or joined.",
    noticeTypes: ["forum_reply"],
    emailKinds: ["forum-reply"],
  },
  {
    id: "rankings",
    label: "Rankings",
    description: "Changes to your team's or school's ranking.",
    noticeTypes: ["ranking_change"],
    emailKinds: ["ranking-change"],
  },
  {
    id: "round-invites",
    label: "Round invites",
    description: "When someone invites you to a debate round.",
    noticeTypes: ["round_invite"],
    emailKinds: ["round-invite"],
  },
  {
    id: "shared-cards-contacts",
    label: "Shared cards and contacts",
    description: "Cards shared with you, contact requests, and direct messages.",
    noticeTypes: ["card_shared", "contact_request", "contact_accepted", "direct_message"],
    emailKinds: ["file-invite"],
  },
  {
    id: "practice-challenges",
    label: "Practice and challenges",
    description: "Practice partner challenges, online debate challenges, rebuttal drills and redos, and topic signups.",
    noticeTypes: ["practice_challenge", "debate_challenge", "rebuttal_drill", "rebuttal_redo", "topic_signup"],
    emailKinds: ["practice-challenge", "debate-challenge"],
  },
  {
    id: "judging",
    label: "Judging",
    description: "Judge hire requests and replies from the judge pool.",
    noticeTypes: ["judge_hire"],
    emailKinds: ["judge-hire"],
  },
  {
    id: "account-privacy",
    label: "Account and privacy",
    description: "School page claim decisions and the status of data deletion requests.",
    noticeTypes: ["school_claim_decision", "data_deletion_request_status"],
    emailKinds: ["account-update"],
  },
  {
    id: "staff-alerts",
    label: "Moderator and admin alerts",
    description: "Queues that need review: video reports, Topic Starters changes, school claims, deletion requests and moderator invites.",
    noticeTypes: [
      "video_change_request",
      "topic_starter_change",
      "school_claim",
      "data_deletion_request",
      "moderator_invite",
    ],
    emailKinds: ["moderator-invite"],
    staffOnly: true,
  },
] as const satisfies readonly NotificationCategory[]

export type NotificationCategoryId = (typeof NOTIFICATION_CATEGORIES)[number]["id"]

export interface CategoryPreference {
  /** Show this kind of event in the in-app notifications feed. */
  notices: boolean
  /** Send this kind of event by email (also needs the account not unsubscribed). */
  emails: boolean
}

export type NotificationPreferences = Record<NotificationCategoryId, CategoryPreference>

export type NotificationPreferencesPatch = Partial<Record<NotificationCategoryId, Partial<CategoryPreference>>>

const CATEGORY_IDS = new Set<string>(NOTIFICATION_CATEGORIES.map((category) => category.id))

/** True for an id in {@link NOTIFICATION_CATEGORIES}. */
export function isNotificationCategoryId(value: unknown): value is NotificationCategoryId {
  return typeof value === "string" && CATEGORY_IDS.has(value)
}

/** Every category with both switches on — what an account that never chose gets. */
export function defaultNotificationPreferences(): NotificationPreferences {
  const out = {} as NotificationPreferences
  for (const category of NOTIFICATION_CATEGORIES) out[category.id] = { notices: true, emails: true }
  return out
}

/**
 * Preferences from the stored JSON (or an already-parsed object). Anything
 * missing, unknown or malformed reads as on, so a new category starts on.
 */
export function parseNotificationPreferences(raw: unknown): NotificationPreferences {
  const prefs = defaultNotificationPreferences()
  let value = raw
  if (typeof value === "string") {
    try {
      value = JSON.parse(value)
    } catch {
      return prefs
    }
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return prefs
  for (const [id, entry] of Object.entries(value as Record<string, unknown>)) {
    if (!isNotificationCategoryId(id) || !entry || typeof entry !== "object") continue
    const { notices, emails } = entry as Record<string, unknown>
    if (notices === false) prefs[id].notices = false
    if (emails === false) prefs[id].emails = false
  }
  return prefs
}

/** The JSON to store: only the switches turned off, so new categories default on. */
export function serializeNotificationPreferences(prefs: NotificationPreferences): string {
  const off: Record<string, Partial<CategoryPreference>> = {}
  for (const category of NOTIFICATION_CATEGORIES) {
    const pref = prefs[category.id]
    const entry: Partial<CategoryPreference> = {}
    if (!pref.notices) entry.notices = false
    if (!pref.emails) entry.emails = false
    if (Object.keys(entry).length > 0) off[category.id] = entry
  }
  return JSON.stringify(off)
}

/** Merges a client patch into `previous`, or reports what was wrong with it. */
export function applyNotificationPreferencesPatch(
  previous: NotificationPreferences,
  patch: unknown,
): { value: NotificationPreferences; errors: string[] } {
  const value = Object.fromEntries(
    Object.entries(previous).map(([id, pref]) => [id, { ...pref }]),
  ) as NotificationPreferences
  const errors: string[] = []
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
    return { value, errors: ["Preferences must be an object keyed by category."] }
  }
  for (const [id, entry] of Object.entries(patch as Record<string, unknown>)) {
    if (!isNotificationCategoryId(id)) {
      errors.push(`Unknown category "${id}".`)
      continue
    }
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      errors.push(`Category "${id}" must be an object with notices and/or emails.`)
      continue
    }
    for (const [key, flag] of Object.entries(entry as Record<string, unknown>)) {
      if (key !== "notices" && key !== "emails") {
        errors.push(`Unknown switch "${key}" on "${id}".`)
      } else if (typeof flag !== "boolean") {
        errors.push(`"${id}.${key}" must be true or false.`)
      } else {
        value[id][key] = flag
      }
    }
  }
  return { value, errors }
}

/** The category a `notifications.type` belongs to, or `null` for a type outside every category (always shown). */
export function categoryForNoticeType(type: string): NotificationCategoryId | null {
  for (const category of NOTIFICATION_CATEGORIES) {
    if ((category.noticeTypes as readonly string[]).includes(type)) return category.id
  }
  return null
}

/** The category an email kind belongs to, or `null` (sign-in links and other mail outside every category). */
export function categoryForEmailKind(kind: string): NotificationCategoryId | null {
  for (const category of NOTIFICATION_CATEGORIES) {
    if ((category.emailKinds as readonly string[]).includes(kind)) return category.id
  }
  return null
}
