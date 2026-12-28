/**
 * @fileoverview A small start/pause/reset countdown for flow2's speech and
 * prep timers, measured against the wall clock so a throttled background tab
 * doesn't slow it down.
 *
 * @module debate-flow2/lib/use-countdown
 */

import { useCallback, useEffect, useRef, useState } from "react"

/** "4:00", "0:07", "-0:03" (overtime). */
export function formatClock(seconds: number): string {
  const sign = seconds < 0 ? "-" : ""
  const whole = Math.ceil(Math.abs(seconds) - 1e-9)
  const m = Math.floor(whole / 60)
  const s = whole % 60
  return `${sign}${m}:${String(s).padStart(2, "0")}`
}

/** A countdown from `totalSeconds`; it stops at zero and calls `onDone` once. */
export function useCountdown(totalSeconds: number, onDone?: () => void) {
  const [remaining, setRemaining] = useState(totalSeconds)
  const [running, setRunning] = useState(false)
  const endsAt = useRef(0)
  const doneRef = useRef(onDone)
  doneRef.current = onDone

  useEffect(() => {
    if (!running) return
    const tick = () => {
      const left = (endsAt.current - Date.now()) / 1000
      if (left <= 0) {
        setRemaining(0)
        setRunning(false)
        doneRef.current?.()
      } else {
        setRemaining(left)
      }
    }
    const handle = setInterval(tick, 200)
    return () => clearInterval(handle)
  }, [running])

  const remainingRef = useRef(remaining)
  remainingRef.current = remaining

  const start = useCallback(() => {
    if (remainingRef.current <= 0) return
    endsAt.current = Date.now() + remainingRef.current * 1000
    setRunning(true)
  }, [])
  const pause = useCallback(() => setRunning(false), [])
  const reset = useCallback(
    (to: number = totalSeconds) => {
      setRunning(false)
      setRemaining(to)
    },
    [totalSeconds],
  )
  const toggle = useCallback(() => (running ? pause() : start()), [running, pause, start])

  return { remaining, running, start, pause, reset, toggle }
}

/** A short two-note chime when time runs out; silent where audio is blocked. */
export function playChime(): void {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctx) return
    const ctx = new Ctx()
    ;[660, 880].forEach((freq, i) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.frequency.value = freq
      const t = ctx.currentTime + i * 0.22
      gain.gain.setValueAtTime(0.0001, t)
      gain.gain.exponentialRampToValueAtTime(0.2, t + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.2)
      osc.connect(gain).connect(ctx.destination)
      osc.start(t)
      osc.stop(t + 0.22)
    })
    setTimeout(() => void ctx.close(), 800)
  } catch {
    // Audio is a nicety; the timer still shows 0:00.
  }
}
