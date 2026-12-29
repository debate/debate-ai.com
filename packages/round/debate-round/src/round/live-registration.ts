/**
 * @fileoverview Sends a round's Live stream settings from the Round Editor and
 * says so when a change that limits who can listen didn't reach the server.
 *
 * Switching the stream off, or making its round private, only takes effect on
 * the server. If that request fails, the editor shows the new setting while
 * the stream stays as it was, so the host has to be told. A failed switch
 * **on** of a public round stays quiet: nothing is exposed, and
 * `useLiveRoundBroadcast` registers the stream again before it uploads.
 *
 * @module round/live-registration
 */

import { toast } from "sonner"
import {
  sendLiveRegistration,
  type LiveRegistrationFailure,
  type LiveRoundRegistration,
} from "@debate-ai/timer/src/recorder/live-radio"

/** What to tell the host, or null when the failed change didn't limit who can listen. */
export function describeLiveRegistrationFailure(
  registration: Pick<LiveRoundRegistration, "enabled" | "isPrivate">,
  reason: LiveRegistrationFailure,
): string | null {
  const { enabled, isPrivate } = registration
  if (enabled && !isPrivate) return null
  const problem = enabled
    ? "Couldn't confirm this round's live stream is private, so anyone may still be able to listen."
    : isPrivate
      ? "Couldn't confirm this round's live stream is off and private, so it may still be on and open to anyone."
      : "Couldn't confirm this round's live stream is off, so it may still be on."
  switch (reason) {
    case "signed-out":
      return `${problem} Sign in, then try again.`
    case "not-allowed":
      return `${problem} Only the person who started the stream or a debater in the round can change it.`
    default:
      return `${problem} Check your connection, then try again.`
  }
}

/** The newest change per round slug, with the message on screen about it. */
const latestChange = new Map<string, { toastId?: string | number }>()

/**
 * Sends the change without blocking the editor. A problem stays on screen until
 * it is dismissed, retried or replaced by a newer change to the same round, so
 * **Try again** can never put older settings back. `quiet` reports nothing.
 */
export function dispatchLiveRegistration(
  registration: LiveRoundRegistration,
  { quiet = false, retry = false }: { quiet?: boolean; retry?: boolean } = {},
): void {
  const { slug } = registration
  const shown = latestChange.get(slug)?.toastId
  if (shown !== undefined) toast.dismiss(shown)
  const change: { toastId?: string | number } = {}
  latestChange.set(slug, change)

  void sendLiveRegistration(registration).then((outcome) => {
    if (latestChange.get(slug) !== change) return
    if (outcome.ok) {
      latestChange.delete(slug)
      if (retry) toast.success(registration.enabled ? "The live stream is private." : "The live stream is off.")
      return
    }
    const message = quiet ? null : describeLiveRegistrationFailure(registration, outcome.reason)
    if (!message) {
      latestChange.delete(slug)
      return
    }
    change.toastId = toast.error(message, {
      duration: Infinity,
      ...(outcome.reason === "not-allowed"
        ? {}
        : { action: { label: "Try again", onClick: () => dispatchLiveRegistration(registration, { retry: true }) } }),
    })
  })
}
