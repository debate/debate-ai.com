"use client"
/**
 * @file shared-cites-mdx-viewer.tsx
 * @description Fumadocs MDX body for a Shared Cites card: compiles Markdown
 * through `/api/shared-cites/compile` (same `@fumadocs/mdx-remote` stack as
 * Synergy), then {@link executeMdxSync} + {@link getMDXComponents}. Wraps the
 * article in `synergy-slayer-doc` so Marks / Voice / References match Synergy.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { executeMdxSync } from "@fumadocs/mdx-remote/client"
import type { TOCItemType } from "fumadocs-core/toc"
import { getMDXComponents } from "../../mdx-components"
import { SYNERGY_SLAYER_CLASS } from "../../lib/mdx/remark-debate-highlight"
import { SentenceSelect } from "./sentence-select"

/** Outline row shape {@link PageNavigationMenu} expects. */
export type SharedCitesOutlineItem = {
  title: ReactNode
  url: string
  depth: number
}

export type SharedCitesMdxContentMode = "show-all" | "highlighted" | "underlined"

export interface SharedCitesMdxViewerProps {
  /** Card body Markdown (`==highlights==`, optional `<u>`). */
  markdown: string
  /** Embiggen CSS mode (same classes as the legacy HTML `.editor` pane). */
  contentMode?: SharedCitesMdxContentMode
  /** Fires when the compiled TOC changes (Navigation → On this page). */
  onOutlineChange?: (outline: SharedCitesOutlineItem[]) => void
  /** Shown while the compile request is in flight. */
  fallback?: ReactNode
}

type CompiledState =
  | { status: "idle" | "loading" }
  | { status: "ready"; compiled: string }
  | { status: "error"; message: string }

const compileCache = new Map<string, string>()

async function fetchCompiled(markdown: string): Promise<string> {
  const cached = compileCache.get(markdown)
  if (cached) return cached
  const res = await fetch("/api/shared-cites/compile", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ markdown }),
  })
  if (!res.ok) {
    const text = await res.text().catch(() => "")
    throw new Error(text || `Compile failed (${res.status})`)
  }
  const data = (await res.json()) as { compiled?: string; error?: string }
  if (!data.compiled) throw new Error(data.error || "Compile returned no body")
  compileCache.set(markdown, data.compiled)
  return data.compiled
}

function tocToOutline(toc: TOCItemType[] | undefined): SharedCitesOutlineItem[] {
  if (!toc?.length) return []
  return toc.map((item) => ({
    title: item.title,
    url: item.url,
    depth: item.depth,
  }))
}

/**
 * Renders card Markdown with the fumadocs MDX component map (Synergy path).
 */
export function SharedCitesMdxViewer({
  markdown,
  contentMode = "show-all",
  onOutlineChange,
  fallback = null,
}: SharedCitesMdxViewerProps) {
  const [state, setState] = useState<CompiledState>({ status: "idle" })
  const onOutlineRef = useRef(onOutlineChange)
  onOutlineRef.current = onOutlineChange

  useEffect(() => {
    if (!markdown.trim()) {
      setState({ status: "idle" })
      onOutlineRef.current?.([])
      return
    }
    let cancelled = false
    setState({ status: "loading" })
    void fetchCompiled(markdown)
      .then((compiled) => {
        if (!cancelled) setState({ status: "ready", compiled })
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setState({
            status: "error",
            message: err instanceof Error ? err.message : "Compile failed",
          })
          onOutlineRef.current?.([])
        }
      })
    return () => {
      cancelled = true
    }
  }, [markdown])

  const executed = useMemo(() => {
    if (state.status !== "ready") return null
    try {
      return executeMdxSync(state.compiled)
    } catch {
      return null
    }
  }, [state])

  useEffect(() => {
    if (!executed) return
    onOutlineRef.current?.(tocToOutline(executed.toc))
  }, [executed])

  if (!markdown.trim()) return null
  if (state.status === "loading" || state.status === "idle") return <>{fallback}</>
  if (state.status === "error" || !executed) {
    return (
      <p className="text-sm text-muted-foreground" data-testid="shared-cites-mdx-error">
        Could not render this card as MDX.
      </p>
    )
  }

  const MdxContent = executed.default
  return (
    <div
      className={`prose prose-sm dark:prose-invert max-w-none editor ${contentMode}`}
      data-testid="shared-cites-mdx-body"
    >
      <SentenceSelect />
      <div className={SYNERGY_SLAYER_CLASS}>
        <MdxContent components={getMDXComponents()} />
      </div>
    </div>
  )
}
