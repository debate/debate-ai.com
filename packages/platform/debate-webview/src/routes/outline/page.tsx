import { Suspense } from "react"
import { ArgumentTreePanel } from "@debate-ai/practice-rounds"
import { ToolPage, ToolPageHeader } from "../../components/tools/ToolPageHeader"

export default function OutlinePage() {
  return (
    <ToolPage>
      <ToolPageHeader href="/outline" backHref="/debate" backLabel="round workspace" guide="training-tools" />
      <Suspense>
        <ArgumentTreePanel />
      </Suspense>
    </ToolPage>
  )
}
