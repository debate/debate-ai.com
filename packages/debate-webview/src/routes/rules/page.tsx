import { Scale } from "lucide-react"

import { FormatsRulesGuide } from "../../components/rules/FormatsRulesGuide"
import { ToolPage, ToolPageHeader } from "../../components/tools/ToolPageHeader"

/**
 * `/practice/rules` — Formats & Rules: the reference for the common
 * high-school debate formats and the research, evidence and format-specific
 * rules behind them. The Glossary of debate terms is its own page at
 * `/practice/glossary`; the docs sidebar lists both under Argument Overviews.
 *
 * Like `/news`, this is a destination in the sidebar tree rather than an
 * entry in the `/tools` catalog — it is reading material, not a tool — so the
 * header's title, description and icon are passed explicitly.
 */
export default function RulesPage() {
  return (
    <ToolPage className="max-w-5xl">
      <ToolPageHeader
        href="/practice/rules"
        backHref="/debate"
        backLabel="round workspace"
        title="Formats & Rules"
        description="A reference for the most common high-school debate formats and the rules behind them."
        icon={Scale}
        guide="practice-tools"
      />
      <FormatsRulesGuide />
    </ToolPage>
  )
}
