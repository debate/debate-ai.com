"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { BookOpen, Check, Copy, Eye, EyeOff, KeyRound, Plug, RefreshCw, Trash2 } from "lucide-react"
import { Button } from "../../../ui/primitives/button"
import { Input } from "../../../ui/primitives/input"
import { HighlightedSettingText } from "../HighlightedSettingText"

/** The setup guide in the help docs (packages/debate-help-docs, features/ui-navigation/index.mdx, the "MCP server" section). */
export const MCP_SETUP_DOCS_URL = "/docs/features/app-ui#mcp-server"

interface ApiKeySummary {
  id: string
  name: string
  hint: string
  createdAt: string
  expiresAt: string
}

interface KeysAnswer {
  ok: boolean
  /** HTTP status, or 0 when no answer arrived — the server may still have done the work. */
  status: number
  body: { key?: string; summary?: ApiKeySummary; keys?: ApiKeySummary[]; error?: string }
}

/** Calls `/api/mcp/keys`. Never throws: a request that got no answer is status 0. */
async function callKeysApi(method: "GET" | "POST" | "PATCH" | "DELETE", id?: string, body?: unknown): Promise<KeysAnswer> {
  try {
    const res = await fetch(id ? `/api/mcp/keys?id=${encodeURIComponent(id)}` : "/api/mcp/keys", {
      method,
      credentials: "same-origin",
      ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    })
    return { ok: res.ok, status: res.status, body: (await res.json().catch(() => null)) ?? {} }
  } catch {
    return { ok: false, status: 0, body: {} }
  }
}

/**
 * Whether a failed change may have happened anyway: the answer was lost, or
 * the server failed at a point we can't see. A 4xx is a definite "no".
 */
function mayHaveHappened({ ok, status }: KeysAnswer): boolean {
  return !ok && (status === 0 || status >= 500)
}

function failureReason({ status, body }: KeysAnswer): string {
  if (status === 0) return "The server didn't answer. Check your connection."
  return body.error ?? `Something went wrong (HTTP ${status}).`
}

function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      aria-label={label}
      onClick={() => {
        void navigator.clipboard?.writeText(value).then(() => {
          setCopied(true)
          window.setTimeout(() => setCopied(false), 1500)
        })
      }}
    >
      {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
    </Button>
  )
}

type KeyAction = "reset" | "revoke"

const CONFIRM_COPY: Record<KeyAction, { question: (name: string) => string; confirm: string }> = {
  reset: { question: (name) => `Reset “${name}”? The old key stops working right away.`, confirm: "Reset key" },
  revoke: {
    question: (name) => `Revoke “${name}”? Apps using it lose access right away, and it can't be restored.`,
    confirm: "Revoke key",
  },
}

/** Asks before a change that kills a key. Focus starts on Cancel; Escape cancels too. */
function ConfirmKeyAction({
  action,
  name,
  busy,
  onConfirm,
  onCancel,
}: {
  action: KeyAction
  name: string
  busy: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  const { question, confirm } = CONFIRM_COPY[action]
  return (
    <div
      role="alertdialog"
      aria-label={question(name)}
      className="flex flex-wrap items-center gap-2 rounded-md border border-destructive/40 p-2"
      onKeyDown={(e) => {
        if (e.key === "Escape" && !busy) onCancel()
      }}
    >
      <span className="min-w-0 flex-1 break-words">{question(name)}</span>
      <Button type="button" variant="destructive" size="sm" disabled={busy} onClick={onConfirm}>
        {confirm}
      </Button>
      <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={onCancel} autoFocus>
        Cancel
      </Button>
    </div>
  )
}

/**
 * Settings → MCP server & API: the hosted MCP server's URL, a link to the
 * setup guide, and the account's API keys (create, show and copy, reset, revoke) — the
 * keys an MCP client sends as `Authorization: Bearer <key>`. Talks to
 * `/api/mcp/keys` (apps/debate-web/app/api/mcp/keys/route.ts).
 */
export function McpServerSection({ signedIn }: { signedIn: boolean }) {
  const [endpoint, setEndpoint] = useState("https://debate-ai.com/api/mcp")
  const [keys, setKeys] = useState<ApiKeySummary[] | null>(null)
  const [label, setLabel] = useState("")
  const [created, setCreated] = useState<{ id?: string; key: string } | null>(null)
  // What went wrong with the last create, show, reset or revoke.
  const [error, setError] = useState<string | null>(null)
  // Why the list couldn't be read. Kept apart so a retry of the list can't hide a failed revoke.
  const [loadError, setLoadError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // Keys shown in full, by id (fetched on Show, or returned by a reset).
  const [revealed, setRevealed] = useState<Record<string, string>>({})
  // The reset or revoke waiting on a yes, and the button that asked for it.
  const [confirming, setConfirming] = useState<{ id: string; action: KeyAction } | null>(null)
  const confirmOpener = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    setEndpoint(`${window.location.origin}/api/mcp`)
  }, [])

  // Only the newest read may fill the list: an older one can predate a change made since.
  const latestLoad = useRef(0)
  const load = useCallback(async () => {
    const thisLoad = ++latestLoad.current
    setLoadError(null)
    const answer = await callKeysApi("GET")
    if (thisLoad !== latestLoad.current) return
    if (!answer.ok) {
      setLoadError(`Couldn't load your API keys. ${failureReason(answer)}`)
      return
    }
    setKeys(answer.body.keys ?? [])
  }, [])

  useEffect(() => {
    if (signedIn) void load()
  }, [signedIn, load])

  /** Drops every on-screen copy of a key's secret, because it changed or may have. */
  const forgetSecret = (id: string) => {
    setRevealed(({ [id]: _stale, ...rest }) => rest)
    setCreated((current) => (current?.id === id ? null : current))
  }

  const create = async () => {
    setBusy(true)
    setError(null)
    try {
      const answer = await callKeysApi("POST", undefined, { name: label })
      const { key, summary } = answer.body
      if (answer.ok && typeof key === "string") {
        setCreated({ id: summary?.id, key })
        setLabel("")
      } else if (mayHaveHappened(answer)) {
        setError(`Couldn't confirm the key was created. ${failureReason(answer)} Check the list before creating another.`)
      } else {
        setError(`Couldn't create the key. ${failureReason(answer)}`)
      }
      await load()
    } finally {
      setBusy(false)
    }
  }

  const toggleShow = async (id: string) => {
    setError(null)
    if (revealed[id]) {
      setRevealed(({ [id]: _hidden, ...rest }) => rest)
      return
    }
    const answer = await callKeysApi("GET", id)
    const { key } = answer.body
    if (!answer.ok || typeof key !== "string") {
      setError(`Couldn't show the key. ${failureReason(answer)}`)
      return
    }
    setRevealed((current) => ({ ...current, [id]: key }))
  }

  const askToConfirm = (id: string, action: KeyAction, opener: HTMLButtonElement) => {
    confirmOpener.current = opener
    setConfirming({ id, action })
  }

  const cancelConfirm = () => {
    setConfirming(null)
    confirmOpener.current?.focus()
  }

  const reset = async (id: string) => {
    setError(null)
    setBusy(true)
    try {
      const answer = await callKeysApi("PATCH", id)
      const { key } = answer.body
      if (answer.ok && typeof key === "string") {
        forgetSecret(id)
        setRevealed((current) => ({ ...current, [id]: key }))
        setConfirming(null)
      } else if (mayHaveHappened(answer)) {
        // The old secret may already be dead, so don't leave it up to be copied.
        forgetSecret(id)
        setConfirming(null)
        setError(`Couldn't confirm the key was reset. ${failureReason(answer)} Choose Show to see the current key.`)
      } else {
        setError(`Couldn't reset the key. ${failureReason(answer)}`)
      }
      await load()
    } finally {
      setBusy(false)
    }
  }

  const revoke = async ({ id, name }: ApiKeySummary) => {
    setError(null)
    setBusy(true)
    try {
      const answer = await callKeysApi("DELETE", id)
      // 404: already gone, e.g. an earlier try whose answer was lost.
      if (answer.ok || answer.status === 404) {
        forgetSecret(id)
        setConfirming(null)
        setKeys((current) => current?.filter((key) => key.id !== id) ?? null)
      } else {
        setError(`Couldn't confirm “${name}” was revoked, so it may still work. ${failureReason(answer)} Revoke it again.`)
      }
      await load()
    } finally {
      setBusy(false)
    }
  }

  const claudeConfig = JSON.stringify(
    {
      mcpServers: {
        "debate-ai": {
          type: "http",
          url: endpoint,
          headers: { Authorization: `Bearer ${created?.key ?? "YOUR_API_KEY"}` },
        },
      },
    },
    null,
    2,
  )

  return (
    <div className="space-y-4 text-sm">
      <section aria-labelledby="mcp-endpoint-heading" className="rounded-lg border border-border p-4 space-y-2">
        <h4 id="mcp-endpoint-heading" className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Plug className="h-4 w-4" aria-hidden="true" />
          MCP server
        </h4>
        <HighlightedSettingText
          text="Connect Claude, ChatGPT, Cursor or any other MCP client to Debate AI to search evidence cards, browse round videos and transcripts, and read or update your saved rounds, flows and documents. Add this URL as a remote (Streamable HTTP) MCP server:"
          as="p"
          className="text-muted-foreground"
        />
        <div className="flex items-center gap-2">
          <code className="flex-1 truncate rounded-md bg-muted px-2 py-1.5">{endpoint}</code>
          <CopyButton value={endpoint} label="Copy MCP server URL" />
        </div>
        <a href={MCP_SETUP_DOCS_URL} className="inline-flex items-center gap-1.5 underline text-foreground">
          <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
          Setup guide for Claude, ChatGPT, Cursor and VS Code
        </a>
      </section>

      <section aria-labelledby="mcp-keys-heading" className="rounded-lg border border-border p-4 space-y-3">
        <h4 id="mcp-keys-heading" className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <KeyRound className="h-4 w-4" aria-hidden="true" />
          API keys
        </h4>
        <p className="text-muted-foreground">
          Search and the video library work without a key. Tools that touch your account (saved rounds, flows,
          documents, settings) need one: create a key here and send it as{" "}
          <code>Authorization: Bearer &lt;key&gt;</code>. A key acts as you, so keep it private, and reset or revoke it
          if it leaks. Keys also work with the REST API at <a href="/api" className="underline">/api</a>.
        </p>

        {!signedIn ? (
          <p className="text-foreground">
            <a href="/login" className="underline">
              Sign in
            </a>{" "}
            to create an API key.
          </p>
        ) : (
          <>
            <form
              className="flex flex-wrap gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                void create()
              }}
            >
              <Input
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Key name, e.g. Claude Desktop"
                aria-label="API key name"
                maxLength={60}
                className="flex-1 min-w-[14rem]"
              />
              <Button type="submit" size="sm" disabled={busy}>
                Create API key
              </Button>
            </form>

            {created && (
              <div role="status" className="rounded-md border border-border bg-muted/50 p-3 space-y-2">
                <p className="font-medium text-foreground">Your new key. You can show and copy it again from the list below.</p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 break-all rounded-md bg-background px-2 py-1.5">{created.key}</code>
                  <CopyButton value={created.key} label="Copy API key" />
                </div>
                <p className="text-muted-foreground">
                  Config with this key for Claude Code (<code>.mcp.json</code>), Cursor (<code>mcp.json</code>) and other
                  clients that take a URL and headers:
                </p>
                <div className="flex items-start gap-2">
                  <pre className="flex-1 overflow-x-auto rounded-md bg-background px-2 py-1.5 text-xs">{claudeConfig}</pre>
                  <CopyButton value={claudeConfig} label="Copy MCP config" />
                </div>
              </div>
            )}

            {keys && keys.length > 0 && (
              <ul className="divide-y divide-border rounded-md border border-border">
                {keys.map((key) => (
                  <li key={key.id} className="space-y-2 px-3 py-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate font-medium text-foreground">{key.name}</div>
                        <div className="text-xs text-muted-foreground">
                          …{key.hint} · created {new Date(key.createdAt).toLocaleDateString()} · expires{" "}
                          {new Date(key.expiresAt).toLocaleDateString()}
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => void toggleShow(key.id)}
                          aria-label={`${revealed[key.id] ? "Hide" : "Show"} ${key.name}`}
                          aria-pressed={Boolean(revealed[key.id])}
                        >
                          {revealed[key.id] ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                          {revealed[key.id] ? "Hide" : "Show"}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={busy}
                          onClick={(e) => askToConfirm(key.id, "reset", e.currentTarget)}
                          aria-label={`Reset ${key.name}`}
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          Reset
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={busy}
                          onClick={(e) => askToConfirm(key.id, "revoke", e.currentTarget)}
                          aria-label={`Revoke ${key.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Revoke
                        </Button>
                      </div>
                    </div>
                    {revealed[key.id] && (
                      <div className="flex items-center gap-2">
                        <code className="flex-1 break-all rounded-md bg-muted px-2 py-1.5 text-xs">{revealed[key.id]}</code>
                        <CopyButton value={revealed[key.id]} label={`Copy ${key.name}`} />
                      </div>
                    )}
                    {confirming?.id === key.id && (
                      <ConfirmKeyAction
                        // Remount when switching between the two, so focus moves to the new question.
                        key={confirming.action}
                        action={confirming.action}
                        name={key.name}
                        busy={busy}
                        onConfirm={() => void (confirming.action === "reset" ? reset(key.id) : revoke(key))}
                        onCancel={cancelConfirm}
                      />
                    )}
                  </li>
                ))}
              </ul>
            )}
            {keys && keys.length === 0 && !created && <p className="text-muted-foreground">No API keys yet.</p>}
            {!keys && !loadError && <p className="text-muted-foreground">Loading your API keys…</p>}
            {loadError && (
              <div role="alert" className="flex flex-wrap items-center gap-2">
                <p className="flex-1 text-destructive">{loadError}</p>
                <Button type="button" variant="outline" size="sm" onClick={() => void load()}>
                  Try again
                </Button>
              </div>
            )}
          </>
        )}
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
      </section>
    </div>
  )
}
