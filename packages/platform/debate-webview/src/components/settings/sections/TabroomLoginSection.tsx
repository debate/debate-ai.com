"use client"

/**
 * @fileoverview Settings → Debate Account → Tabroom login: save, update, or
 * clear the signed-in user's Tabroom email and password so Debate AI can
 * control and submit Tabroom ballots for them.
 *
 * Talks to `/api/settings/tabroom`. Responses never include the password —
 * only status (email + "password set" / connected flags), matching Admin →
 * Service logins.
 */

import { useCallback, useEffect, useState, type FormEvent } from "react"
import { ExternalLink, KeyRound } from "lucide-react"
import { Button } from "../../../ui/primitives/button"
import { Input } from "../../../ui/primitives/input"
import { Label } from "../../../ui/primitives/label"
import { HighlightedSettingText } from "../HighlightedSettingText"

/** Status from `GET /api/settings/tabroom` — never the password or token. */
export interface UserTabroomLoginStatus {
  configured: boolean
  email: string | null
  connected: boolean
  lastLoginAt: number | null
  expiresAt: number | null
  lastError: string | null
  lastFailureAt: number | null
  updatedAt: number | null
}

const ENDPOINT = "/api/settings/tabroom"

const when = (ms: number | null) => (ms ? new Date(ms).toLocaleString() : "—")

/**
 * Tabroom email + password for ballot control/submit. Rendered in Settings →
 * Debate Account when the visitor is signed in.
 */
export function TabroomLoginSection({ signedIn }: { signedIn: boolean }) {
  const [status, setStatus] = useState<UserTabroomLoginStatus | null>(null)
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [busy, setBusy] = useState<"save" | "signin" | "remove" | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null)

  const load = useCallback(async () => {
    setLoadError(null)
    try {
      const res = await fetch(ENDPOINT, { credentials: "include", cache: "no-store" })
      const data = (await res.json().catch(() => ({}))) as { status?: UserTabroomLoginStatus; error?: string }
      if (!res.ok) throw new Error(data.error || "Could not load your Tabroom login.")
      setStatus(data.status ?? null)
      setEmail(data.status?.email ?? "")
    } catch (error) {
      setLoadError((error as Error).message)
    }
  }, [])

  useEffect(() => {
    if (!signedIn) {
      setStatus(null)
      return
    }
    void load()
  }, [signedIn, load])

  const send = useCallback(
    async (kind: "save" | "signin" | "remove") => {
      setBusy(kind)
      setMessage(null)
      try {
        const res =
          kind === "remove"
            ? await fetch(ENDPOINT, { method: "DELETE", credentials: "include" })
            : await fetch(ENDPOINT, {
                method: "POST",
                credentials: "include",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(kind === "save" ? { email, password } : { action: "signin" }),
              })
        const data = (await res.json().catch(() => ({}))) as {
          error?: string | null
          status?: UserTabroomLoginStatus
        }
        if (data.status) {
          setStatus(data.status)
          setEmail(data.status.email ?? "")
        }
        if (kind === "save") setPassword("")
        if (kind === "remove") {
          setEmail("")
          setPassword("")
        }
        if (!res.ok) throw new Error(data.error || "The request failed.")
        setMessage({
          kind: "ok",
          text: kind === "remove" ? "Tabroom login removed." : "Signed in to Tabroom.",
        })
      } catch (error) {
        setMessage({ kind: "error", text: (error as Error).message })
      } finally {
        setBusy(null)
      }
    },
    [email, password],
  )

  if (!signedIn) {
    return (
      <section id="settings-tabroom" aria-labelledby="tabroom-login-heading" className="mb-4 rounded-lg border border-border p-4">
        <h4 id="tabroom-login-heading" className="mb-2 flex items-center gap-2 text-sm font-semibold text-foreground">
          <KeyRound className="h-4 w-4" aria-hidden="true" />
          <HighlightedSettingText text="Tabroom login" />
        </h4>
        <p className="text-sm text-muted-foreground">
          <a href="/login" className="underline text-foreground">
            Sign in
          </a>{" "}
          to save your Tabroom email and password for ballot control and submit.
        </p>
      </section>
    )
  }

  return (
    <section id="settings-tabroom" aria-labelledby="tabroom-login-heading" className="mb-4 rounded-lg border border-border p-4 space-y-3">
      <h4 id="tabroom-login-heading" className="flex items-center gap-2 text-sm font-semibold text-foreground">
        <KeyRound className="h-4 w-4" aria-hidden="true" />
        <HighlightedSettingText text="Tabroom login" />
      </h4>
      <HighlightedSettingText
        text="Save the Tabroom email and password Debate AI should use to control and submit your Tabroom ballots. The password is stored encrypted on the server and never shown again — only that a password is set."
        as="p"
        className="text-sm text-muted-foreground"
      />
      {loadError ? (
        <p className="text-sm text-destructive" role="alert">
          {loadError}
        </p>
      ) : !status ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : (
        <>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="text-muted-foreground">Status</dt>
            <dd>
              {status.configured
                ? status.connected
                  ? "Password set · signed in"
                  : status.lastError
                    ? "Password set · login failing"
                    : "Password set"
                : "Not saved"}
            </dd>
            <dt className="text-muted-foreground">Tabroom email</dt>
            <dd>{status.email ?? "—"}</dd>
            <dt className="text-muted-foreground">Last login</dt>
            <dd>{when(status.lastLoginAt)}</dd>
          </dl>
          {status.lastError ? (
            <p className="text-sm text-destructive" role="alert">
              Last login failed{status.lastFailureAt ? ` (${when(status.lastFailureAt)})` : ""}: {status.lastError}
            </p>
          ) : null}
          <form
            className="flex flex-col gap-3 sm:max-w-md"
            onSubmit={(event: FormEvent) => {
              event.preventDefault()
              void send("save")
            }}
            autoComplete="off"
          >
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="tabroom-login-email">Tabroom email</Label>
              <Input
                id="tabroom-login-email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="off"
                required
                aria-label="Tabroom email"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="tabroom-login-password">Tabroom password</Label>
              <Input
                id="tabroom-login-password"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder={status.configured ? "Password set — enter a new one to replace it" : ""}
                autoComplete="new-password"
                required
                aria-label="Tabroom password"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" size="sm" disabled={busy !== null || !email.trim() || !password}>
                {busy === "save" ? "Saving…" : "Save and sign in"}
              </Button>
              {status.configured ? (
                <>
                  <Button type="button" variant="outline" size="sm" disabled={busy !== null} onClick={() => void send("signin")}>
                    {busy === "signin" ? "Signing in…" : "Sign in again"}
                  </Button>
                  <Button type="button" variant="ghost" size="sm" disabled={busy !== null} onClick={() => void send("remove")}>
                    {busy === "remove" ? "Removing…" : "Clear"}
                  </Button>
                </>
              ) : null}
            </div>
          </form>
          {message ? (
            <p className={message.kind === "error" ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{message.text}</p>
          ) : null}
          <p className="text-xs text-muted-foreground">
            <a href="https://www.tabroom.com/user/login/login.mhtml" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline">
              Open Tabroom login
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          </p>
        </>
      )}
    </section>
  )
}
