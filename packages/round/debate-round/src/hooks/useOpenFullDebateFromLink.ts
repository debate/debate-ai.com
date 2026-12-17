/**
 * @fileoverview Opens a caselist Aff+Neg "full debate" from homepage marquee
 * query params (`?affDoc=&negDoc=&style=…`): fetches both stored speech docs,
 * maps block titles into FIAT speech slots, and builds a local round.
 *
 * @module hooks/useOpenFullDebateFromLink
 */

"use client"

import { useEffect, useRef, useState } from "react"
import { useSearchParams } from "next/navigation"
import { toast } from "sonner"
import { useFlowStore } from "../state/store"
import { settings } from "../state/settings"
import {
  buildCaselistFullDebateRound,
  findLocalFullDebateRound,
  fullDebateSpeechDocsMissingMessage,
  fullDebateStyleIndex,
  loadCaselistFullDebateSpeechDocs,
  parseFullDebateOpenParams,
} from "../round/caselist-full-debate-round"

/**
 * When `/debate?affDoc=&negDoc=` is present and IndexedDB flows have loaded,
 * open (or reopen) that caselist full debate in FIAT.
 *
 * @param storedFlowsLoaded - True after `useInitialLoad` finishes.
 */
export function useOpenFullDebateFromLink(storedFlowsLoaded: boolean) {
  const searchParams = useSearchParams()
  const createRound = useFlowStore((s) => s.createRound)
  const setFlows = useFlowStore((s) => s.setFlows)
  const setSelected = useFlowStore((s) => s.setSelected)
  const [loading, setLoading] = useState(false)
  const openedKeyRef = useRef<string | null>(null)

  const params = parseFullDebateOpenParams(searchParams)

  useEffect(() => {
    if (!storedFlowsLoaded || !params || loading) return
    if (openedKeyRef.current === params.debateKey) return

    const { rounds, flows } = useFlowStore.getState()
    const existing = findLocalFullDebateRound(params.debateKey, rounds, flows)
    if (existing) {
      openedKeyRef.current = params.debateKey
      const firstFlowIndex = flows.findIndex((f) => existing.flowIds.includes(f.id))
      if (firstFlowIndex >= 0) {
        setFlows(flows.map((f) => ({ ...f, archived: !existing.flowIds.includes(f.id) })))
        setSelected(firstFlowIndex)
      }
      return
    }

    openedKeyRef.current = params.debateKey
    setLoading(true)
    settings.setValue("debateStyle", fullDebateStyleIndex(params.debateStyle))
    settings.saveToLocalStorage()

    void (async () => {
      try {
        const { docs, missing } = await loadCaselistFullDebateSpeechDocs(params)
        const latestFlows = useFlowStore.getState().flows
        const { flow, round: roundData } = buildCaselistFullDebateRound(
          params,
          docs,
          latestFlows.length,
        )
        const round = createRound(roundData)
        const nextFlows = [
          ...latestFlows.map((f) => ({ ...f, archived: true })),
          { ...flow, roundId: round.id },
        ]
        setFlows(nextFlows)
        setSelected(nextFlows.length - 1)
        const notice = fullDebateSpeechDocsMissingMessage(params.title, missing)
        if (notice) toast(notice)
      } catch (error) {
        openedKeyRef.current = null
        toast(error instanceof Error ? error.message : String(error))
      } finally {
        setLoading(false)
      }
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- open once per debateKey when ready
  }, [storedFlowsLoaded, params?.debateKey])

  return { loadingFullDebate: loading }
}
