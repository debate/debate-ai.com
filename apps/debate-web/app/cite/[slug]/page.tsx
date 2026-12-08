import type { Metadata } from "next"

interface PageProps {
  params: Promise<{ slug: string }>
}

/** Names the tab after the cite slug when one is present. */
export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params
  const label = slug?.trim()
  return {
    title: label ? `${label} — Cite` : "Cite",
    description: "Shared evidence card citation",
  }
}

export { default } from "@debate-ai/webview/routes/cite/[slug]/page"
