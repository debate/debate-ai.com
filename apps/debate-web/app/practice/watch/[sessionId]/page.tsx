import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Group Lesson",
  description: "Watch a round or lecture with your team and discuss it together.",
}

export { default } from "@debate-ai/webview/routes/practice/watch/[sessionId]/page"
