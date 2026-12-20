/**
 * @fileoverview Server-only registry: each editable site-config `id` maps to a
 * TypeScript source locator or an environment variable. The browser only ever
 * posts `{ id, value }`; paths are never taken from the client.
 */

import type { CodeLocator, EnvLocator, SiteConfigLocator } from "@debate-ai/webview/lib/site-config/index";
import type { PlanId } from "@debate-ai/webview/lib/stripe/plans";
import type { TierId, TierLimits } from "@debate-ai/webview/lib/stripe/limits";

const SITE_FILE = "packages/platform/debate-webview/src/lib/config/site.ts";
const PLANS_FILE = "packages/platform/debate-webview/src/lib/stripe/plans.ts";
const TOPUPS_FILE = "packages/community/debate-file-market/src/topups.ts";
const LIMITS_FILE = "packages/platform/debate-webview/src/lib/stripe/limits.ts";
const GUEST_FILE = "packages/platform/debate-webview/src/lib/videos/guest-video-limit.ts";
const FEEDBACK_FILE = "packages/platform/debate-webview/src/lib/feedback/feedback.ts";
const SUGGESTIONS_FILE = "packages/platform/debate-help-docs/lib/reference-suggestions.ts";
const API_KEYS_FILE = "apps/debate-web/lib/mcp/api-keys.ts";
const ROUTE_ERRORS_FILE = "apps/debate-web/lib/api/route-errors.ts";

export const SITE_CONFIG_FILES = {
  SITE_FILE,
  PLANS_FILE,
  TOPUPS_FILE,
  LIMITS_FILE,
  GUEST_FILE,
  FEEDBACK_FILE,
  SUGGESTIONS_FILE,
  API_KEYS_FILE,
  ROUTE_ERRORS_FILE,
} as const;

const stringExport = (file: string, name: string): CodeLocator => ({ type: "ts-string-export", file, name });
const numberExport = (file: string, name: string): CodeLocator => ({ type: "ts-number-export", file, name });

const planField = (id: PlanId, field: "amount" | "paymentLink" | "priceId", valueKind: "string" | "number"): CodeLocator => ({
  type: "ts-array-field",
  file: PLANS_FILE,
  exportName: "PLANS",
  idKey: "id",
  idValue: id,
  field,
  valueKind,
});

const topUpField = (id: string, field: "paymentLink"): CodeLocator => ({
  type: "ts-array-field",
  file: TOPUPS_FILE,
  exportName: "TOP_UPS",
  idKey: "id",
  idValue: id,
  field,
  valueKind: "string",
});

const tierField = (tier: TierId, field: keyof TierLimits): CodeLocator => ({
  type: "ts-record-field",
  file: LIMITS_FILE,
  exportName: "TIER_LIMITS",
  recordKey: tier,
  field,
  valueKind: field === "llmMaxTokens" || field === "cardSearchResults" || field === "teamStudents" || field === "lessonPlans" || field === "practiceDrills"
    ? "number"
    : "nullish-number",
});

/** Stable ids the admin UI posts on save. */
export const SITE_CONFIG_LOCATORS: Record<string, SiteConfigLocator> = {
  "site.app_name": stringExport(SITE_FILE, "APP_NAME"),
  "site.app_origin": stringExport(SITE_FILE, "APP_ORIGIN"),
  "site.app_email": stringExport(SITE_FILE, "APP_EMAIL"),
  "site.next_public_app_url": { type: "env", name: "NEXT_PUBLIC_APP_URL", kind: "plain_text" },
  "site.next_public_docs_url": { type: "env", name: "NEXT_PUBLIC_DOCS_URL", kind: "plain_text" },

  "stripe.plan.pro-vip.amount": planField("pro-vip", "amount", "number"),
  "stripe.plan.pro-vip.paymentLink": planField("pro-vip", "paymentLink", "string"),
  "stripe.plan.pro-vip.priceId": planField("pro-vip", "priceId", "string"),
  "stripe.plan.research-team.amount": planField("research-team", "amount", "number"),
  "stripe.plan.research-team.paymentLink": planField("research-team", "paymentLink", "string"),
  "stripe.plan.research-team.priceId": planField("research-team", "priceId", "string"),
  "stripe.topup.usd-10.paymentLink": topUpField("usd-10", "paymentLink"),
  "stripe.webhook_secret": { type: "env", name: "STRIPE_WEBHOOK_SECRET", kind: "secret_text" },
  "stripe.secret_key": { type: "env", name: "STRIPE_SECRET_KEY", kind: "secret_text" },

  "limits.free.llmRequestsPerDay": tierField("free", "llmRequestsPerDay"),
  "limits.free.llmMaxTokens": tierField("free", "llmMaxTokens"),
  "limits.free.cardAiAnalysesPerDay": tierField("free", "cardAiAnalysesPerDay"),
  "limits.free.cardSearchesPerDay": tierField("free", "cardSearchesPerDay"),
  "limits.free.cardSearchResults": tierField("free", "cardSearchResults"),
  "limits.free.teamStudents": tierField("free", "teamStudents"),
  "limits.free.lessonPlans": tierField("free", "lessonPlans"),
  "limits.free.practiceDrills": tierField("free", "practiceDrills"),
  "limits.pro-vip.llmRequestsPerDay": tierField("pro-vip", "llmRequestsPerDay"),
  "limits.pro-vip.llmMaxTokens": tierField("pro-vip", "llmMaxTokens"),
  "limits.pro-vip.cardAiAnalysesPerDay": tierField("pro-vip", "cardAiAnalysesPerDay"),
  "limits.pro-vip.cardSearchesPerDay": tierField("pro-vip", "cardSearchesPerDay"),
  "limits.pro-vip.cardSearchResults": tierField("pro-vip", "cardSearchResults"),
  "limits.pro-vip.teamStudents": tierField("pro-vip", "teamStudents"),
  "limits.pro-vip.lessonPlans": tierField("pro-vip", "lessonPlans"),
  "limits.pro-vip.practiceDrills": tierField("pro-vip", "practiceDrills"),
  "limits.research-team.llmRequestsPerDay": tierField("research-team", "llmRequestsPerDay"),
  "limits.research-team.llmMaxTokens": tierField("research-team", "llmMaxTokens"),
  "limits.research-team.cardAiAnalysesPerDay": tierField("research-team", "cardAiAnalysesPerDay"),
  "limits.research-team.cardSearchesPerDay": tierField("research-team", "cardSearchesPerDay"),
  "limits.research-team.cardSearchResults": tierField("research-team", "cardSearchResults"),
  "limits.research-team.teamStudents": tierField("research-team", "teamStudents"),
  "limits.research-team.lessonPlans": tierField("research-team", "lessonPlans"),
  "limits.research-team.practiceDrills": tierField("research-team", "practiceDrills"),
  "limits.max_api_keys": numberExport(API_KEYS_FILE, "MAX_API_KEYS"),
  "limits.api_key_lifetime_days": numberExport(API_KEYS_FILE, "API_KEY_LIFETIME_DAYS"),
  "limits.guest_video_limit": numberExport(GUEST_FILE, "GUEST_VIDEO_LIMIT"),

  "rate.feedback_cooldown": numberExport(FEEDBACK_FILE, "FEEDBACK_COOLDOWN_SECONDS"),
  "rate.suggestion_per_hour": {
    type: "ts-object-field",
    file: SUGGESTIONS_FILE,
    exportName: "SUGGESTION_RATE_LIMIT",
    field: "perHour",
    valueKind: "number",
  },
  "rate.suggestion_per_day": {
    type: "ts-object-field",
    file: SUGGESTIONS_FILE,
    exportName: "SUGGESTION_RATE_LIMIT",
    field: "perDay",
    valueKind: "number",
  },
  "rate.max_pending_per_reference": numberExport(SUGGESTIONS_FILE, "MAX_PENDING_PER_REFERENCE"),
  "rate.busy_retry_after": numberExport(ROUTE_ERRORS_FILE, "BUSY_RETRY_AFTER_SECONDS"),
};

export function locatorFor(id: string): SiteConfigLocator | undefined {
  return SITE_CONFIG_LOCATORS[id];
}

export function isCodeLocator(locator: SiteConfigLocator): locator is CodeLocator {
  return locator.type !== "env";
}

export function isEnvLocator(locator: SiteConfigLocator): locator is EnvLocator {
  return locator.type === "env";
}
