/**
 * @fileoverview Sends one batch of a bulk email to a slice of a saved list,
 * through Resend or a Cloudflare Worker `send_email` binding.
 *
 * Every message carries the signed unsubscribe link (the layout's footer
 * placeholder, swapped per recipient) and a `List-Unsubscribe` header, and
 * addresses that have unsubscribed are skipped, never sent to.
 */

import { Resend } from "resend";
import { UNSUBSCRIBE_URL_PLACEHOLDER, applyUnsubscribeUrl, unsubscribeUrlFor } from "./unsubscribe";
import { getCloudflareContext } from "@/lib/database/context";
import type { RenderedEmail } from "@debate-ai/emails";
import { APP_EMAIL, APP_NAME } from "@debate-ai/webview/lib/config/site";
import { RESEND_BATCH_SIZE, type SendResult, chunk } from "./bulk";

export interface OutgoingMessage {
  from: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  headers: Record<string, string>;
}

/** Sends messages and reports each one's outcome, in the same order. */
export type Transport = (messages: OutgoingMessage[]) => Promise<Array<{ ok: boolean; id?: string; error?: string }>>;

export const SKIPPED_UNSUBSCRIBED = "Unsubscribed from Debate AI emails";

/** The `send_email` binding's name in wrangler.jsonc. */
export const CLOUDFLARE_EMAIL_BINDING = "EMAIL";

export const CLOUDFLARE_EMAIL_WORKER_HINT =
  "Production serves two Workers: debate-ai.com and ss.ebate.app use debate-ai-com; d.ebate.app and ebate.app use d-ebate-app. The EMAIL send_email binding must be declared on the Worker that handles this hostname (see wrangler.jsonc), then redeployed.";

export const CLOUDFLARE_EMAIL_BINDING_MISSING =
  "The Cloudflare provider needs the Worker's EMAIL send_email binding (see wrangler.jsonc). Redeploy both debate-ai-com and d-ebate-app after the binding is declared, then Retest.";

/** Dashboard deep links the admin checklist shows (account-relative paths in CF). */
export const CLOUDFLARE_EMAIL_DASHBOARD = {
  emailSending: "https://dash.cloudflare.com/?to=/:account/email-service/sending",
  destinationAddresses: "https://dash.cloudflare.com/?to=/:account/email/routing/addresses",
  docsSendBindings: "https://developers.cloudflare.com/email-service/configuration/send-bindings/",
  docsWorkersApi: "https://developers.cloudflare.com/email-service/api/send-emails/workers-api/",
} as const;

/** The part of Cloudflare's Email Service binding this sender uses. */
export interface CloudflareEmailBinding {
  send(message: {
    from: string;
    to: string;
    subject: string;
    html: string;
    text: string;
    headers?: Record<string, string>;
  }): Promise<{ messageId?: string } | void>;
}

export type CloudflareEmailBindingPresence = "bound" | "missing" | "invalid";
export type CloudflareEmailStepStatus = "ok" | "missing" | "manual" | "failed" | "unknown";

export type CloudflareEmailCheckId =
  | "worker-context"
  | "binding-present"
  | "binding-send"
  | "from-address"
  | "onboard-domain"
  | "test-send";

export interface CloudflareEmailSetupStep {
  id: CloudflareEmailCheckId;
  label: string;
  detail: string;
  status: CloudflareEmailStepStatus;
  /** What to do when this step is not ok. */
  fix?: string;
  docsUrl?: string;
}

export type CloudflareEmailFailureKind =
  | "binding-missing"
  | "binding-invalid"
  | "domain-not-onboarded"
  | "domain-not-ready"
  | "sender-not-allowed"
  | "recipient-not-allowed"
  | "plan-restricted"
  | "rate-limited"
  | "validation"
  | "other";

/**
 * Admin debug for the Cloudflare Worker email provider: whether this Worker
 * has the `EMAIL` send_email binding, the From address campaigns would use,
 * and a short setup checklist. Never probes Email Service until an admin
 * asks for a test send.
 */
export interface CloudflareEmailStatus {
  binding: {
    name: string;
    status: CloudflareEmailBindingPresence;
    /** True when `env.EMAIL.send` is a function. */
    hasSend: boolean;
    /** True when the Worker request context published an `env` object. */
    contextPresent: boolean;
  };
  from: { address: string; display: string; domain: string };
  /** Binding is present and callable — domain onboarding is still verified by a test send. */
  ready: boolean;
  steps: CloudflareEmailSetupStep[];
  workerHint: string;
  dashboard: typeof CLOUDFLARE_EMAIL_DASHBOARD;
}

export interface CloudflareEmailProbeSuccess {
  ok: true;
  to: string;
  messageId?: string;
  steps: CloudflareEmailSetupStep[];
}

export interface CloudflareEmailProbeFailure {
  ok: false;
  error: string;
  code?: string;
  kind: CloudflareEmailFailureKind;
  fix: string;
  docsUrl?: string;
  steps: CloudflareEmailSetupStep[];
}

export type CloudflareEmailProbeResult = CloudflareEmailProbeSuccess | CloudflareEmailProbeFailure;

/** Inspect `env.EMAIL` without requiring a working `send()`. */
export function inspectCloudflareEmailBinding(): {
  contextPresent: boolean;
  rawPresent: boolean;
  hasSend: boolean;
  binding: CloudflareEmailBinding | null;
} {
  const env = getCloudflareContext()?.env;
  const contextPresent = Boolean(env);
  const raw = env?.[CLOUDFLARE_EMAIL_BINDING];
  const rawPresent = raw != null;
  const hasSend = Boolean(raw && typeof (raw as { send?: unknown }).send === "function");
  return {
    contextPresent,
    rawPresent,
    hasSend,
    binding: hasSend ? (raw as CloudflareEmailBinding) : null,
  };
}

/** The Worker's `EMAIL` binding, or `null` when it is missing or not callable. */
export function getCloudflareEmailBinding(): CloudflareEmailBinding | null {
  return inspectCloudflareEmailBinding().binding;
}

export function defaultFrom(): string {
  return `${APP_NAME} <${APP_EMAIL}>`;
}

export function sendingDomainFor(address: string = APP_EMAIL): string {
  const at = address.lastIndexOf("@");
  return at >= 0 ? address.slice(at + 1) : address;
}

/** Map Email Service `error.code` values to an actionable failure kind. */
export function classifyCloudflareEmailError(
  caught: unknown,
): Pick<CloudflareEmailProbeFailure, "kind" | "code" | "error" | "fix" | "docsUrl"> {
  const error = caught as Error & { code?: string };
  const code = typeof error?.code === "string" ? error.code : undefined;
  const message = error?.message ?? String(caught);
  const domain = sendingDomainFor();

  switch (code) {
    case "E_SENDER_DOMAIN_NOT_AVAILABLE":
    case "E_SENDER_DOMAIN_NOT_CONFIGURED":
      return {
        kind: "domain-not-onboarded",
        code,
        error: message,
        fix: `In the Cloudflare dashboard open Email Service → Email Sending → Onboard domain for ${domain}, then finish SPF/DKIM/DMARC (usually on cf-bounce).`,
        docsUrl: CLOUDFLARE_EMAIL_DASHBOARD.emailSending,
      };
    case "E_EMAIL_SENDING_NOT_READY":
      return {
        kind: "domain-not-ready",
        code,
        error: message,
        fix: `Domain onboarding for ${domain} is still propagating. Wait a few minutes, confirm DNS in Email Service, then Send test again.`,
        docsUrl: CLOUDFLARE_EMAIL_DASHBOARD.emailSending,
      };
    case "E_SENDER_NOT_VERIFIED":
      return {
        kind: "sender-not-allowed",
        code,
        error: message,
        fix: `${APP_EMAIL} is not allowed by this binding. Either onboard ${domain} for Email Sending, or add the address under the binding's allowed_sender_addresses.`,
        docsUrl: CLOUDFLARE_EMAIL_DASHBOARD.docsSendBindings,
      };
    case "E_RECIPIENT_NOT_ALLOWED":
      return {
        kind: "recipient-not-allowed",
        code,
        error: message,
        fix: "Before the sending domain is onboarded, Cloudflare only delivers to verified destination addresses. Add/verify your inbox under Email Routing → Destination addresses, or finish Onboard domain.",
        docsUrl: CLOUDFLARE_EMAIL_DASHBOARD.destinationAddresses,
      };
    case "E_RECIPIENT_PLAN_RESTRICTED":
      return {
        kind: "plan-restricted",
        code,
        error: message,
        fix: "This account can only send to verified destination addresses on the current plan. Verify the recipient under Email Routing → Destination addresses, or upgrade to Workers Paid for arbitrary recipients after onboarding the domain.",
        docsUrl: CLOUDFLARE_EMAIL_DASHBOARD.destinationAddresses,
      };
    case "E_RATE_LIMIT_EXCEEDED":
    case "E_DAILY_LIMIT_EXCEEDED":
      return {
        kind: "rate-limited",
        code,
        error: message,
        fix: "Email Sending hit a rate or daily quota. Wait and retry, or request a higher limit in the Cloudflare dashboard.",
        docsUrl: CLOUDFLARE_EMAIL_DASHBOARD.emailSending,
      };
    case "E_VALIDATION_ERROR":
    case "E_FIELD_MISSING":
    case "E_TOO_MANY_RECIPIENTS":
    case "E_HEADER_NOT_ALLOWED":
    case "E_HEADER_USE_API_FIELD":
    case "E_HEADER_VALUE_INVALID":
      return {
        kind: "validation",
        code,
        error: message,
        fix: "Email Service rejected the message shape. Check From/To and that both text and html are set.",
        docsUrl: CLOUDFLARE_EMAIL_DASHBOARD.docsWorkersApi,
      };
    default:
      break;
  }

  const lower = message.toLowerCase();
  if (/not verified|domain not|not onboard|not configured|sender domain/i.test(lower)) {
    return {
      kind: "domain-not-onboarded",
      code,
      error: message,
      fix: `In the Cloudflare dashboard open Email Service → Email Sending → Onboard domain for ${domain}, then finish SPF/DKIM/DMARC.`,
      docsUrl: CLOUDFLARE_EMAIL_DASHBOARD.emailSending,
    };
  }
  if (/recipient.*(not allowed|verified)|destination address/i.test(lower)) {
    return {
      kind: "recipient-not-allowed",
      code,
      error: message,
      fix: "Verify the recipient under Email Routing → Destination addresses, or finish onboarding the sending domain.",
      docsUrl: CLOUDFLARE_EMAIL_DASHBOARD.destinationAddresses,
    };
  }
  return {
    kind: "other",
    code,
    error: message,
    fix: "See the Email Service Workers API error codes, fix the reported issue, then Send test again.",
    docsUrl: CLOUDFLARE_EMAIL_DASHBOARD.docsWorkersApi,
  };
}

function buildCloudflareEmailSteps(options: {
  contextPresent: boolean;
  rawPresent: boolean;
  hasSend: boolean;
  domainStatus?: CloudflareEmailStepStatus;
  testSendStatus?: CloudflareEmailStepStatus;
  domainDetail?: string;
  testSendDetail?: string;
}): CloudflareEmailSetupStep[] {
  const domain = sendingDomainFor();
  const { contextPresent, rawPresent, hasSend } = options;
  return [
    {
      id: "worker-context",
      label: "Worker request context",
      detail: contextPresent
        ? "This request is running inside the Worker with an env object."
        : "No Worker env is published for this request, so bindings cannot be read.",
      status: contextPresent ? "ok" : "missing",
      fix: contextPresent
        ? undefined
        : "Hit Admin on the live Worker hostname (not a local Node server). The Worker entry must call runWithContext(env, …).",
    },
    {
      id: "binding-present",
      label: "EMAIL binding present on this Worker",
      detail: rawPresent
        ? `env.${CLOUDFLARE_EMAIL_BINDING} is set on the Worker handling this hostname.`
        : CLOUDFLARE_EMAIL_BINDING_MISSING,
      status: rawPresent ? "ok" : "missing",
      fix: rawPresent
        ? undefined
        : 'Confirm wrangler.jsonc has `send_email: [{ "name": "EMAIL" }]` (top-level and env.production), then redeploy debate-ai-com and d-ebate-app.',
      docsUrl: CLOUDFLARE_EMAIL_DASHBOARD.docsSendBindings,
    },
    {
      id: "binding-send",
      label: "EMAIL.send() is callable",
      detail: hasSend
        ? "env.EMAIL.send is a function (Email Service Workers API)."
        : rawPresent
          ? "env.EMAIL exists but has no send() — wrong binding type or a stale Email Routing-only setup."
          : "Skipped until the EMAIL binding is present.",
      status: hasSend ? "ok" : rawPresent ? "failed" : "missing",
      fix: hasSend
        ? undefined
        : 'Redeploy with wrangler `send_email: [{ "name": "EMAIL" }]` so Cloudflare attaches the Email Service send binding.',
      docsUrl: CLOUDFLARE_EMAIL_DASHBOARD.docsWorkersApi,
    },
    {
      id: "from-address",
      label: "Campaign From address",
      detail: `Campaigns and the test send use ${APP_NAME} <${APP_EMAIL}> (domain ${domain}).`,
      status: "ok",
    },
    {
      id: "onboard-domain",
      label: "Onboard the sending domain",
      detail:
        options.domainDetail ??
        `Dashboard only: Email Service → Email Sending → Onboard domain for ${domain}, then wait for SPF/DKIM/DMARC. Code cannot finish this step.`,
      status: options.domainStatus ?? "manual",
      fix: `Open Email Service → Email Sending and onboard ${domain}. Until that finishes, sends may only reach verified destination addresses.`,
      docsUrl: CLOUDFLARE_EMAIL_DASHBOARD.emailSending,
    },
    {
      id: "test-send",
      label: "Send a test email through EMAIL",
      detail:
        options.testSendDetail ??
        "Use “Send test to me” to prove the binding, From domain, and recipient rules together.",
      status: options.testSendStatus ?? (hasSend ? "unknown" : "missing"),
      fix: hasSend
        ? "Click Send test to me. If it fails, follow the error’s fix (domain, destination address, or plan)."
        : "Fix the EMAIL binding steps above, Retest, then Send test to me.",
      docsUrl: CLOUDFLARE_EMAIL_DASHBOARD.docsWorkersApi,
    },
  ];
}

/** Live checklist for Admin → Emails when diagnosing the Cloudflare provider. */
export function getCloudflareEmailStatus(): CloudflareEmailStatus {
  const { contextPresent, rawPresent, hasSend } = inspectCloudflareEmailBinding();
  const bindingStatus: CloudflareEmailBindingPresence = hasSend
    ? "bound"
    : rawPresent
      ? "invalid"
      : "missing";
  return {
    binding: {
      name: CLOUDFLARE_EMAIL_BINDING,
      status: bindingStatus,
      hasSend,
      contextPresent,
    },
    from: { address: APP_EMAIL, display: defaultFrom(), domain: sendingDomainFor() },
    ready: hasSend,
    steps: buildCloudflareEmailSteps({ contextPresent, rawPresent, hasSend }),
    workerHint: CLOUDFLARE_EMAIL_WORKER_HINT,
    dashboard: CLOUDFLARE_EMAIL_DASHBOARD,
  };
}

/**
 * Sends a one-off diagnostic message through the Worker's `EMAIL` binding to
 * `to`. Returns `{ ok, messageId? }` on success, or a classified failure when
 * the binding is missing or Email Service rejects the send (for example the
 * domain is not onboarded yet). Always includes an updated `steps` checklist.
 */
export async function probeCloudflareEmail(to: string): Promise<CloudflareEmailProbeResult> {
  const inspected = inspectCloudflareEmailBinding();
  if (!inspected.binding) {
    const kind: CloudflareEmailFailureKind = inspected.rawPresent ? "binding-invalid" : "binding-missing";
    const error = inspected.rawPresent
      ? "This Worker’s EMAIL binding exists but has no send() method. Redeploy with wrangler send_email."
      : CLOUDFLARE_EMAIL_BINDING_MISSING;
    return {
      ok: false,
      error,
      kind,
      fix: inspected.rawPresent
        ? 'Redeploy with `send_email: [{ "name": "EMAIL" }]` so Email Service attaches send().'
        : 'Declare `send_email: [{ "name": "EMAIL" }]` in wrangler.jsonc and redeploy debate-ai-com and d-ebate-app.',
      docsUrl: CLOUDFLARE_EMAIL_DASHBOARD.docsSendBindings,
      steps: buildCloudflareEmailSteps({
        contextPresent: inspected.contextPresent,
        rawPresent: inspected.rawPresent,
        hasSend: false,
        testSendStatus: "failed",
        testSendDetail: error,
      }),
    };
  }

  const from = defaultFrom();
  try {
    const sent = await inspected.binding.send({
      from,
      to,
      subject: "[Debate AI] Cloudflare email binding test",
      html: `<p>The Worker&apos;s <code>${CLOUDFLARE_EMAIL_BINDING}</code> send_email binding can deliver mail from <strong>${from}</strong>.</p>`,
      text: `The Worker's ${CLOUDFLARE_EMAIL_BINDING} send_email binding can deliver mail from ${from}.`,
    });
    return {
      ok: true,
      to,
      messageId: sent?.messageId,
      steps: buildCloudflareEmailSteps({
        contextPresent: inspected.contextPresent,
        rawPresent: true,
        hasSend: true,
        domainStatus: "ok",
        domainDetail: `Email Service accepted a send from ${from}, so ${sendingDomainFor()} is usable for this account (or the recipient is a verified destination).`,
        testSendStatus: "ok",
        testSendDetail: sent?.messageId
          ? `Test delivered to ${to} (messageId ${sent.messageId}).`
          : `Test delivered to ${to}.`,
      }),
    };
  } catch (caught) {
    const classified = classifyCloudflareEmailError(caught);
    const domainFailed =
      classified.kind === "domain-not-onboarded" ||
      classified.kind === "domain-not-ready" ||
      classified.kind === "sender-not-allowed";
    return {
      ok: false,
      ...classified,
      steps: buildCloudflareEmailSteps({
        contextPresent: inspected.contextPresent,
        rawPresent: true,
        hasSend: true,
        domainStatus: domainFailed ? "failed" : "manual",
        domainDetail: domainFailed ? classified.error : undefined,
        testSendStatus: "failed",
        testSendDetail: classified.code
          ? `${classified.code}: ${classified.error}`
          : classified.error,
      }),
    };
  }
}

/** Resend's batch endpoint, with permissive validation so one bad address doesn't fail the rest. */
export function resendTransport(apiKey: string): Transport {
  const resend = new Resend(apiKey);
  return async (messages) => {
    const out: Awaited<ReturnType<Transport>> = [];
    for (const group of chunk(messages, RESEND_BATCH_SIZE)) {
      try {
        const { data, error } = await resend.batch.send(
          group.map(({ from, to, subject, html, text, headers }) => ({ from, to: [to], subject, html, text, headers })),
          { batchValidation: "permissive" },
        );
        if (error || !data) {
          const message = error?.message || "Resend refused the batch.";
          for (const _ of group) out.push({ ok: false, error: message });
          continue;
        }
        const failed = new Map((data.errors ?? []).map(({ index, message }) => [index, message]));
        const ids = data.data ?? [];
        let next = 0;
        group.forEach((_, index) => {
          const message = failed.get(index);
          if (message !== undefined) out.push({ ok: false, error: message });
          else out.push({ ok: true, id: ids[next++]?.id });
        });
      } catch (caught) {
        const message = (caught as Error)?.message ?? String(caught);
        for (const _ of group) out.push({ ok: false, error: message });
      }
    }
    return out;
  };
}

/** One `send` call per message, a few at a time. */
export function cloudflareTransport(binding: CloudflareEmailBinding, concurrency = 5): Transport {
  return async (messages) => {
    const out: Awaited<ReturnType<Transport>> = new Array(messages.length);
    for (let start = 0; start < messages.length; start += concurrency) {
      await Promise.all(
        messages.slice(start, start + concurrency).map(async (message, offset) => {
          try {
            const sent = await binding.send(message);
            out[start + offset] = { ok: true, id: sent?.messageId };
          } catch (caught) {
            const classified = classifyCloudflareEmailError(caught);
            out[start + offset] = {
              ok: false,
              error: classified.code ? `${classified.code}: ${classified.error}` : classified.error,
            };
          }
        }),
      );
    }
    return out;
  };
}

export interface DeliverBatchOptions {
  recipients: readonly string[];
  rendered: RenderedEmail;
  /** Origin the unsubscribe link points at. */
  origin: string;
  from?: string;
  transport: Transport;
  /** Returns the addresses that may be mailed. Defaults to dropping none. */
  filterSubscribed?: (emails: readonly string[]) => Promise<string[]>;
}

/**
 * Sends `rendered` to each recipient as its own email. Refuses a template
 * whose HTML lacks the unsubscribe placeholder, since every bulk email must
 * link to the opt-out.
 */
export async function deliverBatch(options: DeliverBatchOptions): Promise<SendResult[]> {
  const { recipients, rendered, origin, transport } = options;
  if (!rendered.html.includes(UNSUBSCRIBE_URL_PLACEHOLDER)) {
    throw new Error("This email has no unsubscribe link, so it can't be sent to a list.");
  }
  const from = options.from ?? defaultFrom();
  const allowed = new Set(options.filterSubscribed ? await options.filterSubscribed(recipients) : recipients);

  const toSend = recipients.filter((email) => allowed.has(email));
  const messages = toSend.map((email): OutgoingMessage => {
    const unsubscribe = unsubscribeUrlFor(email, origin);
    return {
      from,
      to: email,
      subject: rendered.subject,
      html: applyUnsubscribeUrl(rendered.html, unsubscribe),
      text: applyUnsubscribeUrl(rendered.text, unsubscribe),
      headers: { "List-Unsubscribe": `<${unsubscribe}>` },
    };
  });
  const outcomes = messages.length > 0 ? await transport(messages) : [];

  const byEmail = new Map<string, SendResult>();
  toSend.forEach((email, index) => {
    const outcome = outcomes[index] ?? { ok: false, error: "The provider returned no result." };
    byEmail.set(
      email,
      outcome.ok ? { email, status: "sent", id: outcome.id } : { email, status: "failed", error: outcome.error || "Send failed." },
    );
  });
  return recipients.map(
    (email) => byEmail.get(email) ?? { email, status: "skipped" as const, error: SKIPPED_UNSUBSCRIBED },
  );
}
