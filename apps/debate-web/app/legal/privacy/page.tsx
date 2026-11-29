import type { Metadata } from "next"
import { APP_NAME } from "@debate-ai/webview/lib/config/site"

export const metadata: Metadata = {
    title: `${APP_NAME} Privacy Policy`,
    description: `Privacy Policy for ${APP_NAME}`,
};

export { default } from "@debate-ai/webview/routes/legal/privacy/page"
