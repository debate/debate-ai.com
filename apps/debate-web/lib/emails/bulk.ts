/** Re-export: bulk email batching helpers live in `@debate-ai/webview`. */
export {
  CLOUDFLARE_BATCH_SIZE,
  EMAIL_PROVIDERS,
  RESEND_BATCH_SIZE,
  batchSizeFor,
  chunk,
  isEmailProvider,
  tallyResults,
  type EmailProvider,
  type SendResult,
  type SendTotals,
} from "@debate-ai/webview/lib/emails/bulk";
