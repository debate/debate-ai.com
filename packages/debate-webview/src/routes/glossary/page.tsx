import { BookOpen } from "lucide-react"
import { DictionaryPanel } from "@debate-ai/videos/panels/dictionary/DictionaryPanel"

import { ToolPage, ToolPageHeader } from "../../components/tools/ToolPageHeader"

/**
 * `/practice/glossary` — Glossary: definitions of 200+ debate terms, with a
 * search that matches both the term and its definition. It shares a sidebar
 * folder (Argument Overviews) with Formats & Rules at `/practice/rules`, but
 * is a page of its own; the old `/practice/rules?section=glossary` address
 * redirects here.
 *
 * Reading material rather than a tool, so the header's title, description and
 * icon are passed explicitly (as on `/practice/rules`).
 */
export default function GlossaryPage() {
  return (
    <ToolPage className="max-w-5xl">
      <ToolPageHeader
        href="/practice/glossary"
        backHref="/debate"
        backLabel="round workspace"
        title="Glossary"
        description="Definitions of 200+ debate terms. Search matches both the term and its definition."
        icon={BookOpen}
        guide="practice-tools"
      />
      <DictionaryPanel />
    </ToolPage>
  )
}
