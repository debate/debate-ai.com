import type { Metadata } from "next"
import { OrgManager } from "@debate-ai/webview/components/organizations/OrgManager"

export const metadata: Metadata = {
  title: "Manage organization page | Debate AI",
  robots: { index: false, follow: false },
}

export default async function ManageOrganizationPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  return <OrgManager slug={slug} />
}
