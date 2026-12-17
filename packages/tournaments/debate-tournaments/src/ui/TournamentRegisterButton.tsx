"use client";

/**
 * Site-side Register control for tournament detail / invite surfaces (not the
 * main upcoming list). Posts interest to Debate AI
 * (`/api/tournament-registrations`), distinct from Tabroom entry registration.
 * Signed-out visitors are pointed at `/login`.
 */

import { useCallback, useEffect, useId, useState, type FormEvent, type MouseEvent } from "react";
import { Check, ClipboardPen } from "lucide-react";
import { buttonVariants, cn, Input } from "./primitives";
import type { TournamentSource } from "./client";

const API = "/api/tournament-registrations";

export interface TournamentRegisterTarget {
  tournId: number;
  tournName: string;
  tournSource?: TournamentSource;
}

type Status = "loading" | "signed-out" | "ready" | "registered" | "error";

interface RegistrationPayload {
  registered: boolean;
  registration?: { id: string; school: string; note: string } | null;
  error?: string;
}

async function readStatus(tournId: number, signal?: AbortSignal): Promise<{ status: Status; school: string; note: string; error?: string }> {
  const res = await fetch(`${API}?tournId=${tournId}`, { credentials: "include", signal });
  if (res.status === 401) return { status: "signed-out", school: "", note: "" };
  const data = (await res.json().catch(() => ({}))) as RegistrationPayload;
  if (!res.ok) return { status: "error", school: "", note: "", error: data.error || "Could not load registration." };
  if (data.registered) {
    return { status: "registered", school: data.registration?.school ?? "", note: data.registration?.note ?? "" };
  }
  return { status: "ready", school: "", note: "" };
}

/**
 * Compact Register / Registered button. Pass `stopRowNavigate` when nested
 * inside a parent link so clicks do not navigate away. Opens a small form for
 * optional school and note, then saves to Debate AI.
 */
export function TournamentRegisterButton({
  target,
  className,
  size = "sm",
  stopRowNavigate = false,
}: {
  target: TournamentRegisterTarget;
  className?: string;
  size?: "sm" | "default";
  /** When true, clicks do not bubble (for use inside a listing `<a>`/`Link`). */
  stopRowNavigate?: boolean;
}) {
  const formId = useId();
  const [status, setStatus] = useState<Status>("loading");
  const [school, setSchool] = useState("");
  const [note, setNote] = useState("");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const next = await readStatus(target.tournId, signal);
        if (signal?.aborted) return;
        setStatus(next.status);
        setSchool(next.school);
        setNote(next.note);
        setError(next.error ?? null);
      } catch (err) {
        if (signal?.aborted) return;
        setStatus("error");
        setError((err as Error).message || "Could not load registration.");
      }
    },
    [target.tournId],
  );

  useEffect(() => {
    const ac = new AbortController();
    void refresh(ac.signal);
    return () => ac.abort();
  }, [refresh]);

  const onOpen = (event: MouseEvent) => {
    if (stopRowNavigate) {
      event.preventDefault();
      event.stopPropagation();
    }
    if (status === "signed-out") return;
    setOpen((was) => !was);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (stopRowNavigate) event.stopPropagation();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(API, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          tournId: target.tournId,
          tournName: target.tournName,
          tournSource: target.tournSource ?? "tabroom",
          school,
          note,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as RegistrationPayload;
      if (res.status === 401) {
        setStatus("signed-out");
        setOpen(false);
        return;
      }
      if (!res.ok) throw new Error(data.error || "Could not register.");
      setStatus("registered");
      setOpen(false);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const withdraw = async (event: MouseEvent) => {
    if (stopRowNavigate) {
      event.preventDefault();
      event.stopPropagation();
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`${API}?tournId=${target.tournId}`, { method: "DELETE", credentials: "include" });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Could not withdraw.");
      setStatus("ready");
      setSchool("");
      setNote("");
      setOpen(false);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const loginHref = `/login?callbackURL=${encodeURIComponent(typeof window !== "undefined" ? window.location.pathname : "/tournament")}`;

  if (status === "signed-out") {
    return (
      <a
        href={loginHref}
        className={cn(buttonVariants({ variant: "outline", size }), className)}
        onClick={stopRowNavigate ? (e) => e.stopPropagation() : undefined}
      >
        <ClipboardPen aria-hidden />
        Register
      </a>
    );
  }

  return (
    <div className={cn("relative", className)} onClick={stopRowNavigate ? (e) => e.stopPropagation() : undefined}>
      <button
        type="button"
        className={buttonVariants({
          variant: status === "registered" ? "outline" : "default",
          size,
        })}
        aria-expanded={open}
        aria-controls={open ? formId : undefined}
        disabled={status === "loading" || busy}
        onClick={onOpen}
      >
        {status === "registered" ? <Check aria-hidden /> : <ClipboardPen aria-hidden />}
        {status === "loading" ? "…" : status === "registered" ? "Registered" : "Register"}
      </button>

      {open && (
        <form
          id={formId}
          onSubmit={submit}
          className="absolute right-0 z-20 mt-2 w-[18rem] space-y-3 rounded-lg border bg-card p-3 text-left text-sm shadow-md"
        >
          <p className="text-xs text-muted-foreground">
            Register your interest on Debate AI for <span className="font-medium text-foreground">{target.tournName}</span>.
            Official Tabroom entry is separate.
          </p>
          <label className="block space-y-1">
            <span className="text-xs text-muted-foreground">School / team (optional)</span>
            <Input value={school} onChange={(e) => setSchool(e.target.value)} maxLength={200} placeholder="School or team" />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-muted-foreground">Note (optional)</span>
            <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} placeholder="Events, division…" />
          </label>
          {error && (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            {status === "registered" && (
              <button type="button" className={buttonVariants({ variant: "ghost", size: "sm" })} disabled={busy} onClick={withdraw}>
                Withdraw
              </button>
            )}
            <button type="button" className={buttonVariants({ variant: "outline", size: "sm" })} disabled={busy} onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button type="submit" className={buttonVariants({ size: "sm" })} disabled={busy}>
              {busy ? "Saving…" : status === "registered" ? "Update" : "Register"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
