import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Tournament Results",
  description: "Log or import your teams' tournament results and rank the teams by qualification points",
}

export { default } from "@debate-ai/webview/routes/standings/page"
