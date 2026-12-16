"use client"
/**
 * @file synergy-slayer-remote-body.tsx
 * @description Runs `@fumadocs/mdx-remote` output compiled on the Worker with
 * `compileFile` (no AsyncFunction) through `executeMdxSync` in the browser —
 * the same split Shared Cites uses, so journal papers can live in D1 without
 * shipping their MDX in the Vite/RSC Worker bundle.
 */
import { useMemo } from "react"
import { executeMdxSync } from "@fumadocs/mdx-remote/client"
import { getMDXComponents } from "../../mdx-components"

export function SynergySlayerRemoteBody({
  compiled,
  fallback = null,
}: {
  /** String from {@link compileSynergySlayerMdxFile}. */
  compiled: string
  fallback?: React.ReactNode
}) {
  const executed = useMemo(() => {
    try {
      return executeMdxSync(compiled)
    } catch {
      return null
    }
  }, [compiled])

  if (!executed) {
    return (
      fallback ?? (
        <p className="text-sm text-fd-muted-foreground" role="status">
          Could not render this journal page.
        </p>
      )
    )
  }

  const Body = executed.default
  return <Body components={getMDXComponents()} />
}
