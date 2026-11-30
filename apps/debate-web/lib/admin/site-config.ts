/**
 * @fileoverview The read-only "Config" report on the admin page: the site name
 * and domain, the Stripe links, the per-plan API limits and the rate limits,
 * each with the file (or environment variable) it is read from.
 *
 * This repo has no `config.json`: these values are constants in source, so
 * they change by editing the named file and redeploying. The only values that
 * can change without a code change are environment variables, and those say
 * so and point at Settings → Environment. Nothing here is editable, and no
 * secret value is ever returned — secrets report only whether they are set.
 */
import { FEEDBACK_COOLDOWN_SECONDS } from "@debate-ai/webview/lib/feedback/feedback";
import { APP_EMAIL, APP_NAME, APP_ORIGIN } from "@debate-ai/webview/lib/config/site";
import { PLANS } from "@debate-ai/webview/lib/stripe/plans";
import { TIER_LIMITS, type TierId, type TierLimits } from "@debate-ai/webview/lib/stripe/limits";
import { GUEST_VIDEO_LIMIT } from "@debate-ai/webview/lib/videos/guest-video-limit";
import { TOP_UPS } from "@debate-ai/file-market";
import { MAX_PENDING_PER_REFERENCE, SUGGESTION_RATE_LIMIT } from "@debate-ai/help-docs/lib/reference-suggestions";
import { BUSY_RETRY_AFTER_SECONDS } from "@/lib/api/route-errors";
import { API_KEY_LIFETIME_DAYS, MAX_API_KEYS } from "@/lib/mcp/api-keys";

export type SiteConfigPartKey = "site" | "stripe" | "api-limits" | "rate-limits";

export interface SiteConfigItem {
  label: string;
  value: string;
  /** Where the value comes from: a file and symbol, or an environment variable. */
  source: string;
  /** `code` values change by editing the file and redeploying; `env` ones in Settings → Environment. */
  origin: "code" | "env";
  note?: string;
}

export interface SiteConfigGroup {
  title: string;
  items: SiteConfigItem[];
}

export interface SiteConfigPart {
  key: SiteConfigPartKey;
  description: string;
  groups: SiteConfigGroup[];
}

export interface SiteConfigReport {
  readOnly: true;
  parts: SiteConfigPart[];
}

const SITE_FILE = "packages/debate-webview/src/lib/config/site.ts";
const PLANS_FILE = "packages/debate-webview/src/lib/stripe/plans.ts";
const TOPUPS_FILE = "packages/debate-file-market/src/topups.ts";
const LIMITS_FILE = "packages/debate-webview/src/lib/stripe/limits.ts";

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

const code = (label: string, value: string, source: string, note?: string): SiteConfigItem => ({
  label,
  value,
  source,
  origin: "code",
  ...(note ? { note } : {}),
});

const env = (label: string, value: string, variable: string, note?: string): SiteConfigItem => ({
  label,
  value,
  source: `environment variable ${variable}`,
  origin: "env",
  ...(note ? { note } : {}),
});

/** One row per tier limit, labelled the way the plan picker words them. */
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
  const isSet = (key: string) => (readEnv(key) ? "set" : "not set");

  const site: SiteConfigPart = {
    key: "site",
    description: "The site name and domain the app uses in its pages, emails and sign-in.",
    groups: [
      {
        title: "Identity",
        items: [
          code("Site name", APP_NAME, `${SITE_FILE} · APP_NAME`),
          code("Domain (canonical origin)", APP_ORIGIN, `${SITE_FILE} · APP_ORIGIN`, "Also the server-side fallback for auth requests."),
          code("Support email", APP_EMAIL, `${SITE_FILE} · APP_EMAIL`),
        ],
      },
      {
        title: "Overrides",
        items: [
          env(
            "Base URL override",
            baseUrl || "not set",
            "NEXT_PUBLIC_APP_URL (or NEXT_PUBLIC_BASE_URL)",
            "Build-time. When unset, the browser derives the origin from the page it is on.",
          ),
          env("Docs site URL", docsUrl || "not set (docs are served from this site)", "NEXT_PUBLIC_DOCS_URL", "Build-time."),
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
          code(`${plan.name} · price`, `${dollars(plan.amount)} / month`, `${PLANS_FILE} · PLANS[${plan.id}].amount`),
          code(`${plan.name} · Payment Link`, plan.paymentLink, `${PLANS_FILE} · PLANS[${plan.id}].paymentLink`),
          code(`${plan.name} · price id`, plan.priceId, `${PLANS_FILE} · PLANS[${plan.id}].priceId`, "Maps a Stripe subscription back to the plan."),
        ]),
      },
      {
        title: "Wallet top-ups",
        items: TOP_UPS.flatMap((option) => [
          code(`${option.label} top-up · Payment Link`, option.paymentLink, `${TOPUPS_FILE} · TOP_UPS[${option.id}].paymentLink`),
        ]),
      },
      {
        title: "Webhook keys",
        items: [
          env("Webhook signing secret", isSet("STRIPE_WEBHOOK_SECRET"), "STRIPE_WEBHOOK_SECRET", "Value hidden. Without it the webhook refuses events and top-ups are off."),
          env("Stripe API key", isSet("STRIPE_SECRET_KEY"), "STRIPE_SECRET_KEY", "Value hidden. Optional; lets the webhook confirm a subscription with Stripe."),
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
            label,
            `${limitOrUnlimited(value)}${unit && value !== null ? ` ${unit}` : ""}`,
            `${LIMITS_FILE} · TIER_LIMITS[${tier}].${key}`,
          );
        }),
      })),
      {
        title: "Other caps",
        items: [
          code("API keys per account", String(MAX_API_KEYS), "apps/debate-web/lib/mcp/api-keys.ts · MAX_API_KEYS"),
          code("API key lifetime", `${API_KEY_LIFETIME_DAYS} days`, "apps/debate-web/lib/mcp/api-keys.ts · API_KEY_LIFETIME_DAYS"),
          code(
            "Videos a signed-out visitor may open",
            String(GUEST_VIDEO_LIMIT),
            "packages/debate-webview/src/lib/videos/guest-video-limit.ts · GUEST_VIDEO_LIMIT",
            "Counted in the visitor's browser before the app asks them to sign in.",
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
            "Feedback",
            `1 message per ${duration(FEEDBACK_COOLDOWN_SECONDS)}`,
            "packages/debate-webview/src/lib/feedback/feedback.ts · FEEDBACK_COOLDOWN_SECONDS",
            "Per address, account and email.",
          ),
          code(
            "Reference text suggestions",
            `${SUGGESTION_RATE_LIMIT.perHour} per hour, ${SUGGESTION_RATE_LIMIT.perDay} per day`,
            "packages/debate-help-docs/lib/reference-suggestions.ts · SUGGESTION_RATE_LIMIT",
            "Per sender.",
          ),
          code(
            "Pending suggestions per reference",
            String(MAX_PENDING_PER_REFERENCE),
            "packages/debate-help-docs/lib/reference-suggestions.ts · MAX_PENDING_PER_REFERENCE",
            "New ones wait until an admin clears some.",
          ),
        ],
      },
      {
        title: "Load shedding",
        items: [
          code(
            "Retry-After on a busy database",
            `${BUSY_RETRY_AFTER_SECONDS} seconds`,
            "apps/debate-web/lib/api/route-errors.ts · BUSY_RETRY_AFTER_SECONDS",
            "Sent with the 503 when D1 is overloaded; card search also holds off for this long.",
          ),
        ],
      },
    ],
  };

  return { readOnly: true, parts: [site, stripe, apiLimits, rateLimits] };
}
