"use client"
/**
 * @file page-ask-ai.tsx
 * @description The docs toolbar's Ask AI dropdown, in two columns: the
 * message box and the chat/search buttons (`AskAIPanel` from `ask-ai-button`)
 * on the left, the page's suggested questions (`QuestionsPanel`) on the
 * right. The columns stack on a narrow screen. On Synergy Slayer pages the
 * panel's bottom action row also gets PDF / Word / Markdown / Google Doc
 * export icons after "Copy page".
 *
 * A switch under the left column, "Show suggested questions automatically",
 * decides whether the questions load as soon as the dropdown opens. It is
 * kept in this browser (`useSuggestQuestionsSetting`). With it off the right
 * column offers a button to show them for this opening, so no AI request is
 * made unasked.
 *
 * Questions are only offered where the page has text to read them from
 * (`getText`), which today is the Synergy Slayer pages. Elsewhere the
 * dropdown is just the left column.
 *
 * Opened once, the panel stays mounted (hidden) while closed, so closing and
 * reopening doesn't ask the AI for new questions.
 */
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react"
import { createPortal } from "react-dom"
import { AskAIPanel, useAskAIStyles, type AskAIPanelProps } from "ask-ai-button"
import { ChevronDown, MessageCircleQuestion, Sparkles } from "lucide-react"
import { cn } from "../../lib/utils"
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

/** The Ask AI toolbar button and its two-column dropdown (see the module doc). */
export function PageAskAI({ questions = false, exports = false, ...panelProps }: PageAskAIProps) {
  useAskAIStyles()
  const [open, setOpen] = useState(false)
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
      if (!root.current?.contains(event.target as Node)) setOpenState(false)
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
          <div
            role="dialog"
            aria-label="Ask AI"
            hidden={!open}
            data-page-ask-ai=""
            data-questions={questions ? "" : undefined}
            className="page-ask-ai-panel"
          >
            <div className="page-ask-ai-main">
              <AskAIPanel {...panelProps} heading={null} inline autoFocus injectStyles={false} />
              {exports && panelProps.title ? (
                <AskAIActionsSlot root={root.current}>
                  <PageExportActions title={panelProps.title} />
                </AskAIActionsSlot>
              ) : null}
              {questions && (
                <label htmlFor={switchId} className="page-ask-ai-switch">
                  <input
                    id={switchId}
                    type="checkbox"
                    role="switch"
                    checked={auto}
                    onChange={(event) => setAuto(event.target.checked)}
                  />
                  <span>Show suggested questions automatically</span>
                </label>
              )}
            </div>
            {questions && (
              <div className="page-ask-ai-questions" data-suggested-questions="">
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
          </div>
        )}
      </div>
    </ToolbarItem>
  )
}
