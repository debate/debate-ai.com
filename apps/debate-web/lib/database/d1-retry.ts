/** Re-export: D1 retry/timeout wrapper lives in `@debate-ai/webview`. */
export {
  D1TimeoutError,
  backoffDelayMs,
  isD1Timeout,
  isRetryableD1Error,
  withD1Retry,
  withD1Timeout,
  type D1RetryOptions,
} from "@debate-ai/webview/lib/database/d1-retry";
