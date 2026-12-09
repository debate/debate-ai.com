"use client"
/**
 * @file page-ask-ai.tsx
 * @description The docs toolbar's Ask AI tools sidebar under the topbar
 * button grid: the message box and chat/search buttons (`AskAIPanel` from
 * `ask-ai-button`), plus the page's suggested questions (`QuestionsPanel`)
 * when offered. On Synergy Slayer pages the panel's bottom action row also
 * gets PDF / Word / Markdown / Google Doc export icons after "Copy page".
 *
 * A switch, "Auto-Suggest", decides whether the questions load as soon as
 * the panel opens. It is kept in this browser (`useSuggestQuestionsSetting`).
 * With it off a button shows them for this opening, so no AI request is made
 * unasked.
 *
 * Questions are only offered where the page has text to read them from
 * (`getText`), which today is the Synergy Slayer pages.
 *
 * Opened once, the panel stays mounted (hidden) while closed, so closing and
 * reopening doesn't ask the AI for new questions.
 */
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react"
import { createPortal } from "react-dom"
import { AskAIPanel, useAskAIStyles, type AskAIPanelProps } from "ask-ai-button"
import { ChevronDown, MessageCircleQuestion, Sparkles } from "lucide-react"
import { cn } from "../../lib/utils"
import {
  DocsToolsSidebarPanel,
  useExclusiveDocsToolsPanel,
} from "../fumadocs/layout/docs-tools-sidebar"
import { ToolbarItem } from "../fumadocs/layout/header-toolbar"
import { readableText } from "./docs-ai"
import { PageExportActions } from "./export-menu"
import { savedAnswersPageKey } from "./saved-answers"
import { QuestionsPanel, useSuggestQuestionsSetting } from "./suggest-questions"

/** The page content questions are about (`SYNERGY_SLAYER_CLASS` in routes/docs-page.tsx). */
const PAGE_CONTENT_SELECTOR = ".synergy-slayer-doc"

export interface PageAskAIProps extends Pick<AskAIPanelProps, "markdownUrl" | "title" | "githubUrl" | "providers"> {
  /** Offer the page's suggested questions beside the message box. */
  questions?: boolean
  /**
   * Put PDF / Word / Markdown / Google Doc export icons after the panel's
   * "Copy page" action (Synergy Slayer pages).
   */
  exports?: boolean
}

/** Portals `children` into the Ask AI panel's bottom action row when it mounts. */
function AskAIActionsSlot({ root, children }: { root: HTMLElement | null; children: ReactNode }) {
  const [host, setHost] = useState<HTMLElement | null>(null)
  useEffect(() => {
    if (!root) {
      setHost(null)
      return
    }
    const actions = root.querySelector<HTMLElement>(".aai-actions")
    setHost(actions)
    if (actions) return
    const observer = new MutationObserver(() => {
      const next = root.querySelector<HTMLElement>(".aai-actions")
      if (next) {
        setHost(next)
        observer.disconnect()
      }
    })
    observer.observe(root, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [root])
  return host ? createPortal(children, host) : null
}

/** The Ask AI toolbar button and its two-column tools sidebar (see the module doc). */
export function PageAskAI({ questions = false, exports = false, ...panelProps }: PageAskAIProps) {
  useAskAIStyles()
  const [open, setOpen] = useState(false)
  useExclusiveDocsToolsPanel("ask-ai", open, setOpen)
  // Mounted on first open and kept, so the questions survive closing.
  const [opened, setOpened] = useState(false)
  const [auto, setAuto] = useSuggestQuestionsSetting()
  const [revealed, setRevealed] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const switchId = useId()

  const setOpenState = useCallback((next: boolean) => {
    setOpen(next)
    if (next) setOpened(true)
    else setRevealed(false)
  }, [])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node
      if (root.current?.contains(target)) return
      if ((target as Element).closest?.("[data-docs-tools-sidebar-panel='Ask AI']")) return
      setOpenState(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return
      setOpenState(false)
      trigger.current?.focus()
    }
    document.addEventListener("mousedown", onPointerDown)
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("mousedown", onPointerDown)
      document.removeEventListener("keydown", onKey)
    }
  }, [open, setOpenState])

  // Reopening a kept panel puts the cursor back in the message box.
  const firstOpen = useRef(true)
  useEffect(() => {
    if (!open) return
    if (firstOpen.current) {
      firstOpen.current = false
      return
    }
    root.current?.querySelector<HTMLTextAreaElement>("textarea.aai-input")?.focus()
  }, [open])

  const getText = useCallback(() => readableText(document.querySelector(PAGE_CONTENT_SELECTOR)), [])
  const showQuestions = questions && (auto || revealed)

  return (
    <ToolbarItem label="Ask AI" tip="Ask an AI about this page" suppressTip={open}>
      <div ref={root} className={cn("aai-root", open && "aai-open")}>
        <button
          ref={trigger}
          type="button"
          className="aai-btn"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpenState(!open)}
        >
          <Sparkles className="size-3.5" aria-hidden />
          Ask AI
          <ChevronDown className="aai-chevron" aria-hidden />
        </button>
        {opened && (
          <DocsToolsSidebarPanel
            open={open}
            label="Ask AI"
            keepMounted
            className={cn("page-ask-ai-panel", questions && "page-ask-ai-panel--questions")}
            dataAttrs={{
              "data-page-ask-ai": "",
              ...(questions ? { "data-questions": "" } : {}),
            }}
          >
            <div className="page-ask-ai-main">
              <AskAIPanel {...panelProps} heading={null} inline autoFocus injectStyles={false} />
              {exports && panelProps.title ? (
                <AskAIActionsSlot root={root.current}>
                  <PageExportActions title={panelProps.title} />
                </AskAIActionsSlot>
              ) : null}
            </div>
            {questions && (
              <div className="page-ask-ai-questions" data-suggested-questions="">
                <label htmlFor={switchId} className="page-ask-ai-switch">
                  <input
                    id={switchId}
                    type="checkbox"
                    role="switch"
                    checked={auto}
                    onChange={(event) => setAuto(event.target.checked)}
                  />
                  <span>Auto-Suggest</span>
                </label>
                {showQuestions ? (
                  <QuestionsPanel
                    heading="Suggested questions"
                    getText={getText}
                    savedAnswersKey={savedAnswersPageKey(window.location.pathname)}
                    showAskBox={false}
                    className="border-0 bg-transparent p-0"
                  />
                ) : (
                  <button type="button" className="page-ask-ai-reveal" onClick={() => setRevealed(true)}>
                    <MessageCircleQuestion aria-hidden />
                    Show suggested questions
                  </button>
                )}
              </div>
            )}
          </DocsToolsSidebarPanel>
        )}
      </div>
    </ToolbarItem>
  )
}
