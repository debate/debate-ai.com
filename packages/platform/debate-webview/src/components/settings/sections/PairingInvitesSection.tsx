"use client"

/**
 * @fileoverview Settings → Debate Account → Pairing invites: the team name
 * this account is registered under. The hourly pairing watcher reads this
 * value and, when the tournaments API publishes a pairing for that team,
 * invites every participant to a debate.
 */

import { useCallback, useEffect, useState, type FormEvent } from "react"
import { Button } from "../../../ui/primitives/button"
import { Input } from "../../../ui/primitives/input"
import { Label } from "../../../ui/primitives/label"
import { HighlightedSettingText } from "../HighlightedSettingText"

const ENDPOINT = "/api/settings"

export function PairingInvitesSection({ signedIn }: { signedIn: boolean }) {
  const [teamName, setTeamName] = useState("")
  const [saved, setSaved] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null)

  const load = useCallback(async () => {
    setLoadError(null)
    try {
      const res = await fetch(ENDPOINT, { credentials: "include", cache: "no-store" })
      const data = (await res.json().catch(() => ({}))) as { registeredTeamName?: string | null; error?: string }
      if (!res.ok) throw new Error(data.error || "Could not load your registered team name.")
      const name = data.registeredTeamName ?? null
      setSaved(name)
      setTeamName(name ?? "")
    } catch (error) {
      setLoadError((error as Error).message)
    }
  }, [])

  useEffect(() => {
    if (!signedIn) {
      setSaved(null)
      setTeamName("")
      return
    }
    void load()
  }, [signedIn, load])

  const save = useCallback(async (value: string | null) => {
    setBusy(true)
    setMessage(null)
    try {
      const res = await fetch(ENDPOINT, {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ registeredTeamName: value }),
      })
      const data = (await res.json().catch(() => ({}))) as { registeredTeamName?: string | null; error?: string }
      if (!res.ok) throw new Error(data.error || "Could not save your registered team name.")
      const name = data.registeredTeamName ?? null
      setSaved(name)
      setTeamName(name ?? "")
      setMessage({ kind: "ok", text: name ? "Saved. Pairings for this team will send debate invites." : "Cleared. Pairing invites are off." })
    } catch (error) {
      setMessage({ kind: "error", text: (error as Error).message })
    } finally {
      setBusy(false)
    }
  }, [])

  if (!signedIn) {
    return (
      <p className="text-sm text-muted-foreground">
        Sign in to save the team name you are registered under and get pairing invites.
      </p>
    )
  }

  return (
    <div className="flex flex-col gap-3 sm:max-w-md">
      <HighlightedSettingText
        text="When tournament pairings are published for this team, Debate AI invites every participant in that pairing to a debate and emails anyone whose address is available."
        as="p"
        className="text-sm text-muted-foreground"
      />
      {loadError ? (
        <p className="text-sm text-destructive" role="alert">
          {loadError}
        </p>
      ) : null}
      <form
        className="flex flex-col gap-3"
        onSubmit={(event: FormEvent) => {
          event.preventDefault()
          void save(teamName)
        }}
      >
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="registered-team-name">Registered team name</Label>
          <Input
            id="registered-team-name"
            value={teamName}
            onChange={(event) => setTeamName(event.target.value)}
            placeholder="School AB"
            autoComplete="off"
            aria-label="Registered team name"
          />
        </div>
        <div className="flex gap-2">
          <Button type="submit" disabled={busy}>
            Save team name
          </Button>
          {saved ? (
            <Button type="button" variant="outline" disabled={busy} onClick={() => void save(null)}>
              Clear
            </Button>
          ) : null}
        </div>
      </form>
      {message ? (
        <p className={message.kind === "error" ? "text-sm text-destructive" : "text-sm text-muted-foreground"} role={message.kind === "error" ? "alert" : undefined}>
          {message.text}
        </p>
      ) : null}
    </div>
  )
}
