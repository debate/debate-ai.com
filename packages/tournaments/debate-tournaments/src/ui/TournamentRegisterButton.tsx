"use client";

/**
 * Site-side Register control for tournament detail / invite surfaces (not the
 * main upcoming list). Opens a large registration modal where a school can
 * register teams for the tournament, sign up judges on Debate AI, and complete
 * official entry on the tournament's Tabroom registration page.
 * Signed-out visitors are pointed at `/login`.
 *
 * Saving either form replaces the whole stored row, so a form is only shown
 * once what is already stored has loaded. If that load fails, **Try again**
 * takes the form's place: a blank form would overwrite a saved school and note.
 */

import { useCallback, useEffect, useId, useState, type FormEvent, type MouseEvent } from "react";
import { Check, ClipboardPen, X } from "lucide-react";
import { buttonVariants, cn, Input, Label, Textarea } from "./primitives";
import { TabroomTournamentPage } from "./pages/TabroomTournamentPage";
import type { TournamentSource } from "./client";

const API = "/api/tournament-registrations";
const JUDGE_API = "/api/tournament-judge-signups";

const FORMAT_OPTIONS = [
  { id: "pf", label: "Public Forum" },
  { id: "ld", label: "Lincoln-Douglas" },
  { id: "policy", label: "Policy" },
  { id: "parli", label: "Parliamentary / BP" },
  { id: "worlds", label: "World Schools" },
  { id: "congress", label: "Congress" },
] as const;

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

interface JudgeSignup {
  school: string;
  volunteer: boolean;
  paid: boolean;
  formats: string[];
  note: string;
}

interface JudgeBoard {
  signedIn: boolean;
  mine: (JudgeSignup & { id: string }) | null;
}

async function readStatus(tournId: number, signal?: AbortSignal): Promise<{ status: Status; school: string; note: string; error?: string }> {
  const res = await fetch(`${API}?tournId=${tournId}`, { credentials: "include", signal });
  if (res.status === 401) return { status: "signed-out", school: "", note: "" };
  const data = (await res.json().catch(() => null)) as RegistrationPayload | null;
  // A 200 whose body can't be read says nothing about whether they are registered.
  if (!res.ok || typeof data?.registered !== "boolean") {
    return { status: "error", school: "", note: "", error: data?.error || "Could not load registration." };
  }
  if (data.registered) {
    return { status: "registered", school: data.registration?.school ?? "", note: data.registration?.note ?? "" };
  }
  return { status: "ready", school: "", note: "" };
}

async function readJudgeBoard(tournId: number, signal?: AbortSignal): Promise<JudgeBoard | null> {
  const res = await fetch(`${JUDGE_API}?tournId=${tournId}`, { credentials: "include", signal });
  if (!res.ok) return null;
  const data = (await res.json().catch(() => null)) as JudgeBoard | null;
  if (typeof data?.signedIn !== "boolean") return null;
  return { signedIn: data.signedIn, mine: data.mine ?? null };
}

/** Stands in for a form until what is already stored has loaded. */
function FormPlaceholder({ error, onRetry }: { error: string | null; onRetry: () => void }) {
  if (!error) {
    return (
      <p role="status" className="mt-2 text-xs text-muted-foreground">
        Loading…
      </p>
    );
  }
  return (
    <div className="mt-2 space-y-3">
      <p role="alert" className="text-xs text-destructive">
        {error}
      </p>
      <button type="button" className={buttonVariants({ variant: "outline", size: "sm" })} onClick={onRetry}>
        Try again
      </button>
    </div>
  );
}

/**
 * Compact Register / Registered button. Pass `stopRowNavigate` when nested
 * inside a parent link so clicks do not navigate away. Opens a large modal to
 * register teams, sign up judges, and complete Tabroom entry.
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
  const titleId = useId();
  const [status, setStatus] = useState<Status>("loading");
  const [school, setSchool] = useState("");
  const [note, setNote] = useState("");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [judgeBoard, setJudgeBoard] = useState<JudgeBoard | null>(null);
  const [judgeLoadError, setJudgeLoadError] = useState<string | null>(null);
  // Bumped by "Try again" to repeat a load that failed.
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [judgeLoadAttempt, setJudgeLoadAttempt] = useState(0);
  const [judgeVolunteer, setJudgeVolunteer] = useState(true);
  const [judgePaid, setJudgePaid] = useState(false);
  const [judgeFormats, setJudgeFormats] = useState<string[]>([]);
  const [judgeSchool, setJudgeSchool] = useState("");
  const [judgeNote, setJudgeNote] = useState("");
  const [judgeBusy, setJudgeBusy] = useState(false);
  const [judgeError, setJudgeError] = useState<string | null>(null);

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
  }, [refresh, loadAttempt]);

  useEffect(() => {
    if (!open) return;
    const ac = new AbortController();
    void readJudgeBoard(target.tournId, ac.signal)
      .then((board) => {
        if (ac.signal.aborted) return;
        if (!board) throw new Error("Could not load your judge signup.");
        setJudgeBoard(board);
        if (board.mine) {
          setJudgeVolunteer(Boolean(board.mine.volunteer));
          setJudgePaid(Boolean(board.mine.paid));
          setJudgeFormats(board.mine.formats ?? []);
          setJudgeSchool(board.mine.school ?? "");
          setJudgeNote(board.mine.note ?? "");
        }
      })
      .catch(() => {
        if (!ac.signal.aborted) setJudgeLoadError("Could not load your judge signup.");
      });
    return () => {
      ac.abort();
      setJudgeLoadError(null);
    };
  }, [open, target.tournId, judgeLoadAttempt]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const retryLoad = () => {
    setStatus("loading");
    setError(null);
    setLoadAttempt((n) => n + 1);
  };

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
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const submitJudge = async (event: FormEvent) => {
    event.preventDefault();
    if (stopRowNavigate) event.stopPropagation();
    setJudgeBusy(true);
    setJudgeError(null);
    try {
      const res = await fetch(JUDGE_API, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          kind: "signup",
          tournId: target.tournId,
          tournName: target.tournName,
          volunteer: judgeVolunteer,
          paid: judgePaid,
          school: judgeSchool,
          formats: judgeFormats,
          note: judgeNote,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (res.status === 401) {
        setJudgeError("Sign in to sign up to judge.");
        return;
      }
      if (!res.ok) throw new Error(data.error || "Could not save your judge signup.");
      const board = await readJudgeBoard(target.tournId);
      if (board) setJudgeBoard(board);
      else setJudgeBoard({ signedIn: true, mine: { id: "mine", school: judgeSchool, volunteer: judgeVolunteer, paid: judgePaid, formats: judgeFormats, note: judgeNote } });
    } catch (err) {
      setJudgeError((err as Error).message);
    } finally {
      setJudgeBusy(false);
    }
  };

  const withdrawJudge = async (event: MouseEvent) => {
    if (stopRowNavigate) {
      event.preventDefault();
      event.stopPropagation();
    }
    setJudgeBusy(true);
    setJudgeError(null);
    try {
      const res = await fetch(`${JUDGE_API}?tournId=${target.tournId}&kind=signup`, { method: "DELETE", credentials: "include" });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Could not withdraw your judge signup.");
      setJudgeBoard((board) => (board ? { ...board, mine: null } : board));
    } catch (err) {
      setJudgeError((err as Error).message);
    } finally {
      setJudgeBusy(false);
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
          variant: "outline",
          size,
        })}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={open ? titleId : undefined}
        disabled={status === "loading" || busy}
        onClick={onOpen}
      >
        {status === "registered" ? <Check aria-hidden /> : <ClipboardPen aria-hidden />}
        {status === "loading" ? "…" : status === "registered" ? "Registered" : "Register"}
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4" onClick={() => setOpen(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            className="relative my-4 w-full max-w-5xl rounded-xl border bg-background p-4 text-left text-sm shadow-lg"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 id={titleId} className="text-lg font-semibold">
                Register for {target.tournName}
              </h2>
              <button
                type="button"
                className={buttonVariants({ variant: "ghost", size: "sm" })}
                onClick={() => setOpen(false)}
                aria-label="Close registration"
              >
                <X aria-hidden />
              </button>
            </div>

            <div className="grid gap-4 lg:grid-cols-[1fr_24rem]">
              <section className="min-w-0 rounded-lg border">
                <h3 className="border-b px-3 py-2 font-semibold">Tabroom registration page</h3>
                <div className="p-3">
                  <TabroomTournamentPage tournId={target.tournId} name={target.tournName} />
                </div>
              </section>

              <div className="space-y-4">
                <section className="rounded-lg border p-3">
                  <h3 className="font-semibold">Register teams</h3>
                  {status === "loading" || status === "error" ? (
                    <FormPlaceholder error={error} onRetry={retryLoad} />
                  ) : (
                    <form onSubmit={submit} className="mt-2 space-y-3">
                      <p className="text-xs text-muted-foreground">
                        Register your interest on Debate AI for <span className="font-medium text-foreground">{target.tournName}</span>.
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
                        <button type="submit" className={buttonVariants({ size: "sm" })} disabled={busy}>
                          {busy ? "Saving…" : status === "registered" ? "Update" : "Register"}
                        </button>
                      </div>
                    </form>
                  )}
                </section>

                <section className="rounded-lg border p-3">
                  <h3 className="font-semibold">Sign up to judge</h3>
                  {!judgeBoard ? (
                    <FormPlaceholder error={judgeLoadError} onRetry={() => setJudgeLoadAttempt((n) => n + 1)} />
                  ) : (
                    <form onSubmit={submitJudge} className="mt-2 space-y-3">
                      <label className="flex items-center gap-2">
                        <input type="checkbox" checked={judgeVolunteer} onChange={(e) => setJudgeVolunteer(e.target.checked)} />
                        Volunteer
                      </label>
                      <label className="flex items-center gap-2">
                        <input type="checkbox" checked={judgePaid} onChange={(e) => setJudgePaid(e.target.checked)} />
                        Available for paid jobs
                      </label>
                      <div className="flex flex-wrap gap-2">
                        {FORMAT_OPTIONS.map((format) => (
                          <label key={format.id} className="flex items-center gap-1 text-xs">
                            <input
                              type="checkbox"
                              checked={judgeFormats.includes(format.id)}
                              onChange={(e) =>
                                setJudgeFormats((current) => (e.target.checked ? [...current, format.id] : current.filter((id) => id !== format.id)))
                              }
                            />
                            {format.label}
                          </label>
                        ))}
                      </div>
                      <Label htmlFor={`${titleId}-judge-school`}>School (optional)</Label>
                      <Input
                        id={`${titleId}-judge-school`}
                        value={judgeSchool}
                        onChange={(e) => setJudgeSchool(e.target.value)}
                        maxLength={200}
                      />
                      <Label htmlFor={`${titleId}-judge-note`}>Note (optional)</Label>
                      <Textarea id={`${titleId}-judge-note`} value={judgeNote} onChange={(e) => setJudgeNote(e.target.value)} maxLength={1000} />
                      {judgeError && (
                        <p role="alert" className="text-xs text-destructive">
                          {judgeError}
                        </p>
                      )}
                      <div className="flex flex-wrap justify-end gap-2">
                        {judgeBoard?.mine && (
                          <button
                            type="button"
                            className={buttonVariants({ variant: "ghost", size: "sm" })}
                            disabled={judgeBusy}
                            onClick={withdrawJudge}
                          >
                            Withdraw
                          </button>
                        )}
                        <button type="submit" className={buttonVariants({ size: "sm" })} disabled={judgeBusy || (!judgeVolunteer && !judgePaid)}>
                          {judgeBusy ? "Saving…" : judgeBoard?.mine ? "Update judge signup" : "Sign up to judge"}
                        </button>
                      </div>
                    </form>
                  )}
                </section>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
