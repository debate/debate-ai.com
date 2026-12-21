import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Tournament Results",
  description: "Log or import your teams' tournament results and rank teams, schools and tournaments by tournament points",
}

export { default } from "@debate-ai/webview/routes/standings/page"
