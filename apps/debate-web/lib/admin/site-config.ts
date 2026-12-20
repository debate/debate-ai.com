/**
 * @fileoverview The admin Config report: site name and domain, Stripe links,
 * per-plan API limits and rate limits. Every value is editable — code constants
 * are rewritten in their source files and committed via GitHub; environment
 * variables go through the same Cloudflare apply + rebuild path as
 * Config → Environment.
 */
import { needsFirstRunSetup, type SiteConfigGroup, type SiteConfigItem, type SiteConfigPart, type SiteConfigPartKey, type SiteConfigReport } from "@debate-ai/webview/lib/site-config/index";
import { FEEDBACK_COOLDOWN_SECONDS } from "@debate-ai/webview/lib/feedback/feedback";
import { APP_EMAIL, APP_NAME, APP_ORIGIN } from "@debate-ai/webview/lib/config/site";
import { PLANS } from "@debate-ai/webview/lib/stripe/plans";
import { TIER_LIMITS, type TierId, type TierLimits } from "@debate-ai/webview/lib/stripe/limits";
import { GUEST_VIDEO_LIMIT } from "@debate-ai/webview/lib/videos/guest-video-limit";
import { TOP_UPS } from "@debate-ai/file-market";
import { MAX_PENDING_PER_REFERENCE, SUGGESTION_RATE_LIMIT } from "@debate-ai/help-docs/lib/reference-suggestions";
import { BUSY_RETRY_AFTER_SECONDS } from "@/lib/api/route-errors";
import { API_KEY_LIFETIME_DAYS, MAX_API_KEYS } from "@/lib/mcp/api-keys";
import { SITE_CONFIG_FILES } from "./site-config-fields";

export type { SiteConfigGroup, SiteConfigItem, SiteConfigPart, SiteConfigPartKey, SiteConfigReport };

const {
  SITE_FILE,
  PLANS_FILE,
  TOPUPS_FILE,
  LIMITS_FILE,
  GUEST_FILE,
  FEEDBACK_FILE,
  SUGGESTIONS_FILE,
  API_KEYS_FILE,
  ROUTE_ERRORS_FILE,
} = SITE_CONFIG_FILES;

const TIER_NAMES: Record<TierId, string> = {
  free: "Free",
  "pro-vip": PLANS.find((plan) => plan.id === "pro-vip")?.name ?? "Pro VIP",
  "research-team": PLANS.find((plan) => plan.id === "research-team")?.name ?? "Research Team",
};

const dollars = (cents: number) =>
  `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const limitOrUnlimited = (n: number | null) => (n === null ? "Unlimited" : n.toLocaleString("en-US"));

function duration(seconds: number): string {
  if (seconds % 3600 === 0) return `${seconds / 3600} hour${seconds === 3600 ? "" : "s"}`;
  if (seconds % 60 === 0) return `${seconds / 60} minutes`;
  return `${seconds} seconds`;
}

const code = (
  id: string,
  label: string,
  value: string,
  editValue: string,
  source: string,
  input: SiteConfigItem["input"] = "text",
  extra: Partial<SiteConfigItem> = {},
): SiteConfigItem => ({
  id,
  label,
  value,
  editValue,
  source,
  origin: "code",
  input,
  ...extra,
});

const env = (
  id: string,
  label: string,
  value: string,
  editValue: string,
  variable: string,
  input: SiteConfigItem["input"] = "text",
  extra: Partial<SiteConfigItem> = {},
): SiteConfigItem => ({
  id,
  label,
  value,
  editValue,
  source: `environment variable ${variable}`,
  origin: "env",
  input,
  ...extra,
});

const TIER_LIMIT_ROWS: Array<{ label: string; key: keyof TierLimits; unit?: string }> = [
  { label: "AI requests", key: "llmRequestsPerDay", unit: "/ day" },
  { label: "Max tokens per AI response", key: "llmMaxTokens" },
  { label: "Card AI analyses", key: "cardAiAnalysesPerDay", unit: "/ day" },
  { label: "Card searches", key: "cardSearchesPerDay", unit: "/ day" },
  { label: "Results per card search", key: "cardSearchResults" },
  { label: "Team roster students", key: "teamStudents" },
  { label: "Assigned lesson plans", key: "lessonPlans" },
  { label: "Assigned practice drills", key: "practiceDrills" },
];

/**
 * Builds the report. `readEnv` reads a Worker variable or secret (`getEnv`);
 * it is only asked about names that are safe to show or to report as set.
 */
export function buildSiteConfig(readEnv: (key: string) => string | undefined): SiteConfigReport {
  const baseUrl = readEnv("NEXT_PUBLIC_APP_URL") || readEnv("NEXT_PUBLIC_BASE_URL");
  const docsUrl = readEnv("NEXT_PUBLIC_DOCS_URL");
  const webhookSet = Boolean(readEnv("STRIPE_WEBHOOK_SECRET"));
  const stripeKeySet = Boolean(readEnv("STRIPE_SECRET_KEY"));

  const site: SiteConfigPart = {
    key: "site",
    description: "The site name and domain the app uses in its pages, emails and sign-in.",
    groups: [
      {
        title: "Identity",
        items: [
          code("site.app_name", "Site name", APP_NAME, APP_NAME, `${SITE_FILE} · APP_NAME`, "text", { required: true }),
          code("site.app_origin", "Domain (canonical origin)", APP_ORIGIN, APP_ORIGIN, `${SITE_FILE} · APP_ORIGIN`, "url", {
            required: true,
            note: "Also the server-side fallback for auth requests.",
          }),
          code("site.app_email", "Support email", APP_EMAIL, APP_EMAIL, `${SITE_FILE} · APP_EMAIL`, "email", { required: true }),
        ],
      },
      {
        title: "Overrides",
        items: [
          env(
            "site.next_public_app_url",
            "Base URL override",
            baseUrl || "not set",
            baseUrl || "",
            "NEXT_PUBLIC_APP_URL",
            "url",
            {
              note: "Build-time. When unset, the browser derives the origin from the page it is on. (NEXT_PUBLIC_BASE_URL is accepted as a legacy alias when reading.)",
            },
          ),
          env(
            "site.next_public_docs_url",
            "Docs site URL",
            docsUrl || "not set (docs are served from this site)",
            docsUrl || "",
            "NEXT_PUBLIC_DOCS_URL",
            "url",
            { note: "Build-time." },
          ),
        ],
      },
    ],
  };

  const stripe: SiteConfigPart = {
    key: "stripe",
    description: "The Stripe Payment Links the app sends buyers to, and the keys the webhook needs. Checkout happens on Stripe's hosted page.",
    groups: [
      {
        title: "Plans",
        items: PLANS.flatMap((plan) => [
          code(
            `stripe.plan.${plan.id}.amount`,
            `${plan.name} · price (USD cents / month)`,
            `${dollars(plan.amount)} / month`,
            String(plan.amount),
            `${PLANS_FILE} · PLANS[${plan.id}].amount`,
            "number",
          ),
          code(
            `stripe.plan.${plan.id}.paymentLink`,
            `${plan.name} · Payment Link`,
            plan.paymentLink,
            plan.paymentLink,
            `${PLANS_FILE} · PLANS[${plan.id}].paymentLink`,
            "url",
          ),
          code(
            `stripe.plan.${plan.id}.priceId`,
            `${plan.name} · price id`,
            plan.priceId,
            plan.priceId,
            `${PLANS_FILE} · PLANS[${plan.id}].priceId`,
            "text",
            { note: "Maps a Stripe subscription back to the plan." },
          ),
        ]),
      },
      {
        title: "Wallet top-ups",
        items: TOP_UPS.flatMap((option) => [
          code(
            `stripe.topup.${option.id}.paymentLink`,
            `${option.label} top-up · Payment Link`,
            option.paymentLink,
            option.paymentLink,
            `${TOPUPS_FILE} · TOP_UPS[${option.id}].paymentLink`,
            "url",
          ),
        ]),
      },
      {
        title: "Webhook keys",
        items: [
          env(
            "stripe.webhook_secret",
            "Webhook signing secret",
            webhookSet ? "set" : "not set",
            "",
            "STRIPE_WEBHOOK_SECRET",
            "secret",
            {
              secret: true,
              secretSet: webhookSet,
              note: "Value hidden. Without it the webhook refuses events and top-ups are off. Leave blank to keep the current secret.",
            },
          ),
          env(
            "stripe.secret_key",
            "Stripe API key",
            stripeKeySet ? "set" : "not set",
            "",
            "STRIPE_SECRET_KEY",
            "secret",
            {
              secret: true,
              secretSet: stripeKeySet,
              note: "Value hidden. Optional; lets the webhook confirm a subscription with Stripe. Leave blank to keep the current secret.",
            },
          ),
        ],
      },
    ],
  };

  const apiLimits: SiteConfigPart = {
    key: "api-limits",
    description: "What each plan may use. Daily limits reset at 00:00 UTC and count per account, or per IP address when signed out.",
    groups: [
      ...(Object.keys(TIER_LIMITS) as TierId[]).map((tier) => ({
        title: TIER_NAMES[tier],
        items: TIER_LIMIT_ROWS.map(({ label, key, unit }) => {
          const value = TIER_LIMITS[tier][key];
          return code(
            `limits.${tier}.${key}`,
            label,
            `${limitOrUnlimited(value)}${unit && value !== null ? ` ${unit}` : ""}`,
            value === null ? "null" : String(value),
            `${LIMITS_FILE} · TIER_LIMITS[${tier}].${key}`,
            "number",
            { nullLabel: "unlimited" },
          );
        }),
      })),
      {
        title: "Other caps",
        items: [
          code(
            "limits.max_api_keys",
            "API keys per account",
            String(MAX_API_KEYS),
            String(MAX_API_KEYS),
            `${API_KEYS_FILE} · MAX_API_KEYS`,
            "number",
          ),
          code(
            "limits.api_key_lifetime_days",
            "API key lifetime (days)",
            `${API_KEY_LIFETIME_DAYS} days`,
            String(API_KEY_LIFETIME_DAYS),
            `${API_KEYS_FILE} · API_KEY_LIFETIME_DAYS`,
            "number",
          ),
          code(
            "limits.guest_video_limit",
            "Videos a signed-out visitor may open",
            String(GUEST_VIDEO_LIMIT),
            String(GUEST_VIDEO_LIMIT),
            `${GUEST_FILE} · GUEST_VIDEO_LIMIT`,
            "number",
            { note: "Counted in the visitor's browser before the app asks them to sign in." },
          ),
        ],
      },
    ],
  };

  const rateLimits: SiteConfigPart = {
    key: "rate-limits",
    description: "How often one sender may repeat an action. These are separate from the daily plan limits.",
    groups: [
      {
        title: "Public forms",
        items: [
          code(
            "rate.feedback_cooldown",
            "Feedback cooldown (seconds)",
            `1 message per ${duration(FEEDBACK_COOLDOWN_SECONDS)}`,
            String(FEEDBACK_COOLDOWN_SECONDS),
            `${FEEDBACK_FILE} · FEEDBACK_COOLDOWN_SECONDS`,
            "number",
            { note: "Per address, account and email." },
          ),
          code(
            "rate.suggestion_per_hour",
            "Reference suggestions per hour",
            String(SUGGESTION_RATE_LIMIT.perHour),
            String(SUGGESTION_RATE_LIMIT.perHour),
            `${SUGGESTIONS_FILE} · SUGGESTION_RATE_LIMIT.perHour`,
            "number",
            { note: "Per sender." },
          ),
          code(
            "rate.suggestion_per_day",
            "Reference suggestions per day",
            String(SUGGESTION_RATE_LIMIT.perDay),
            String(SUGGESTION_RATE_LIMIT.perDay),
            `${SUGGESTIONS_FILE} · SUGGESTION_RATE_LIMIT.perDay`,
            "number",
            { note: "Per sender." },
          ),
          code(
            "rate.max_pending_per_reference",
            "Pending suggestions per reference",
            String(MAX_PENDING_PER_REFERENCE),
            String(MAX_PENDING_PER_REFERENCE),
            `${SUGGESTIONS_FILE} · MAX_PENDING_PER_REFERENCE`,
            "number",
            { note: "New ones wait until an admin clears some." },
          ),
        ],
      },
      {
        title: "Load shedding",
        items: [
          code(
            "rate.busy_retry_after",
            "Retry-After on a busy database (seconds)",
            `${BUSY_RETRY_AFTER_SECONDS} seconds`,
            String(BUSY_RETRY_AFTER_SECONDS),
            `${ROUTE_ERRORS_FILE} · BUSY_RETRY_AFTER_SECONDS`,
            "number",
            { note: "Sent with the 503 when D1 is overloaded; card search also holds off for this long." },
          ),
        ],
      },
    ],
  };

  const parts = [site, stripe, apiLimits, rateLimits];
  return { readOnly: false, needsSetup: needsFirstRunSetup(parts), parts };
}
