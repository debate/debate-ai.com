import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Debate Glossary",
  description: "A searchable glossary of 200+ debate terms; search matches both the term and its definition.",
}

export { default } from "@debate-ai/webview/routes/glossary/page"
