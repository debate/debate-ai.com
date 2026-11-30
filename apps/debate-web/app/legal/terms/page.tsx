import type { Metadata } from "next"
import { APP_NAME } from "@debate-ai/webview/lib/config/site"

export const metadata: Metadata = {
    title: `${APP_NAME} Terms of Service & AI Ethical Use Policy`,
    description: `Terms of Service & AI Ethical Use Policy for ${APP_NAME}`,
};

export { default } from "@debate-ai/webview/routes/legal/terms/page"
