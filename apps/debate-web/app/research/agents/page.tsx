import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Research Agents",
  description: "Quick-search research agents: research chat and the document editor, beside the main sidebar",
}

export { default } from "@debate-ai/webview/routes/research/agents/page"
