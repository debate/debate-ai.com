"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { X } from "lucide-react";
import type { InviteEvent } from "./client";
import { Button, Input, Label, Select, Textarea, buttonVariants } from "./primitives";
import { Empty, Loading } from "./shared";

const FORMAT_OPTIONS = [
  { id: "pf", label: "Public Forum" },
  { id: "ld", label: "Lincoln-Douglas" },
  { id: "policy", label: "Policy" },
  { id: "parli", label: "Parliamentary / BP" },
  { id: "worlds", label: "World Schools" },
  { id: "congress", label: "Congress" },
] as const;

interface BoardSignup {
  name: string;
  school: string;
  volunteer: boolean;
  paid: boolean;
  formats: string[];
  note: string;
}

interface BoardNeed {
  school: string;
  event: string;
  judgesNeeded: number;
  kind: string;
  offer: string;
  note: string;
}

interface Board {
  signedIn: boolean;
  signups: BoardSignup[];
  needs: BoardNeed[];
  mine: (BoardSignup & { id: string }) | null;
  myNeed: (BoardNeed & { id: string }) | null;
}

interface PoolJudge {
  judge: { id: string; name: string };
  weekends: string[];
  formats: string[];
  states: string[];
  canTravel: boolean;
}

/** Saturday ISO key for the weekend a tournament starts on. */
export function tournamentWeekendKey(start: string | null | undefined): string | null {
  if (!start) return null;
  const day = start.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const date = new Date(`${day}T00:00:00Z`);
  const dow = date.getUTCDay();
  const delta = dow === 6 ? 0 : dow === 0 ? -1 : 6 - dow;
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
}

function formatsFromEvents(events: readonly InviteEvent[]): string[] {
  const ids = new Set<string>();
  for (const event of events) {
    const abbr = event.abbr.toUpperCase();
    const type = event.type.toLowerCase();
    if (type.includes("congress") || abbr.includes("CONG") || abbr === "CON") ids.add("congress");
    else if (abbr.includes("PF") || abbr.includes("PFR")) ids.add("pf");
    else if (abbr.includes("LD")) ids.add("ld");
    else if (abbr.includes("PARLI")) ids.add("parli");
    else if (abbr.includes("WSD") || abbr.includes("WORLD")) ids.add("worlds");
    else if (type === "debate" || abbr.includes("CX") || abbr.includes("POLICY")) ids.add("policy");
  }
  return [...ids];
}

const LOAD_FAILED = "Could not load judge signups.";

async function fetchJson(url: string, init?: RequestInit) {
  const res = await fetch(url, { credentials: "include", ...init });
  const body = await res.json().catch(() => ({}));
  return { res, body };
}

/** Reads the board, throwing unless the answer really says what is stored. */
async function fetchBoard(tournId: number): Promise<Board> {
  const { res, body } = await fetchJson(`/api/tournament-judge-signups?tournId=${tournId}`);
  if (!res.ok) throw new Error(body?.error || LOAD_FAILED);
  if (typeof body?.signedIn !== "boolean" || !Array.isArray(body.signups) || !Array.isArray(body.needs)) throw new Error(LOAD_FAILED);
  return body as Board;
}

/** Judge Pool listings for the weekend. They are an extra, so a failure is just `null`. */
async function fetchPool(weekend: string | null): Promise<PoolJudge[] | null> {
  try {
    const { res, body } = await fetchJson("/api/judge-pool");
    if (!res.ok) return null;
    const entries = (body.pool ?? []) as PoolJudge[];
    return weekend ? entries.filter((entry) => entry.weekends.includes(weekend)) : entries;
  } catch {
    return null;
  }
}

/**
 * Sign up to judge, take paid jobs, and post school judge needs for one tournament.
 *
 * Saving either form replaces the whole stored row, so the forms only appear once
 * what is already stored has loaded. If that fails, **Try again** takes their place:
 * a blank form would overwrite a saved signup or school post.
 */
export function TournamentJudgeSignupDialog({
  open,
  tournId,
  tournName,
  start,
  state,
  events,
  onClose,
}: {
  open: boolean;
  tournId: number;
  tournName: string;
  start?: string | null;
  state?: string | null;
  events?: readonly InviteEvent[];
  onClose: () => void;
}) {
  const titleId = useId();
  const weekend = tournamentWeekendKey(start);
  const defaultFormats = formatsFromEvents(events ?? []);
  const [board, setBoard] = useState<Board | null>(null);
  const [pool, setPool] = useState<PoolJudge[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [school, setSchool] = useState("");
  const [note, setNote] = useState("");
  const [volunteer, setVolunteer] = useState(true);
  const [paid, setPaid] = useState(false);
  const [formats, setFormats] = useState<string[]>(defaultFormats);
  const [needSchool, setNeedSchool] = useState("");
  const [needEvent, setNeedEvent] = useState("");
  const [needCount, setNeedCount] = useState("1");
  const [needKind, setNeedKind] = useState("either");
  const [needOffer, setNeedOffer] = useState("");
  const [needNote, setNeedNote] = useState("");
  const [hireOffer, setHireOffer] = useState("");

  const [loadAttempt, setLoadAttempt] = useState(0);
  // The current opening of the dialog; answers that arrive after it ends are dropped.
  const session = useRef<object | null>(null);

  const fillSignup = (mine: Board["mine"]) => {
    if (!mine) return;
    setSchool(mine.school ?? "");
    setNote(mine.note ?? "");
    setVolunteer(Boolean(mine.volunteer));
    setPaid(Boolean(mine.paid));
    setFormats(mine.formats ?? []);
  };

  const fillNeed = (myNeed: Board["myNeed"]) => {
    if (!myNeed) return;
    setNeedSchool(myNeed.school ?? "");
    setNeedEvent(myNeed.event ?? "");
    setNeedCount(String(myNeed.judgesNeeded ?? 1));
    setNeedKind(myNeed.kind ?? "either");
    setNeedOffer(myNeed.offer ?? "");
    setNeedNote(myNeed.note ?? "");
  };

  /**
   * After a write: `own` is what the server now holds for the viewer. Only the lists
   * are re-read, so anything typed in the other form stays.
   */
  const afterWrite = async (own: Partial<Pick<Board, "mine" | "myNeed">>) => {
    const current = session.current;
    if (!current) return;
    setBoard((prev) => prev && { ...prev, ...own });
    // Volunteering can also list the viewer in the Judge Pool.
    void fetchPool(weekend).then((entries) => {
      if (entries && session.current === current) setPool(entries);
    });
    try {
      const next = await fetchBoard(tournId);
      if (session.current === current) setBoard(next);
    } catch {
      if (session.current === current) setError("Your change was saved, but the lists could not be refreshed.");
    }
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const current = {};
    session.current = current;
    setError(null);
    setBoard(null);
    fetchBoard(tournId).then(
      (next) => {
        if (session.current !== current) return;
        fillSignup(next.mine);
        fillNeed(next.myNeed);
        setBoard(next);
      },
      (cause: unknown) => {
        if (session.current === current) setError(cause instanceof Error ? cause.message : LOAD_FAILED);
      },
    );
    void fetchPool(weekend).then((entries) => {
      if (session.current === current) setPool(entries ?? []);
    });
    return () => {
      session.current = null;
    };
  }, [open, tournId, weekend, loadAttempt]);

  if (!open) return null;

  const loginHref = `/login?callbackURL=${encodeURIComponent(typeof window !== "undefined" ? window.location.pathname : "/tournament")}`;

  const saveSignup = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { res, body } = await fetchJson("/api/tournament-judge-signups", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          kind: "signup",
          tournId,
          tournName,
          volunteer,
          paid,
          school,
          formats,
          note,
          weekend,
          state: state && /^[A-Z]{2}$/.test(state) ? state : null,
        }),
      });
      if (res.status === 401) {
        setError("Sign in to sign up to judge.");
        return;
      }
      if (!res.ok) throw new Error(body.error || "Could not save your judge signup.");
      await afterWrite(body.signup ? { mine: body.signup } : {});
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save your judge signup.");
    } finally {
      setBusy(false);
    }
  };

  const saveNeed = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { res, body } = await fetchJson("/api/tournament-judge-signups", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          kind: "need",
          tournId,
          tournName,
          school: needSchool,
          event: needEvent,
          judgesNeeded: Number(needCount),
          needKind,
          offer: needOffer,
          note: needNote,
        }),
      });
      if (res.status === 401) {
        setError("Sign in to post that your school needs judges.");
        return;
      }
      if (!res.ok) throw new Error(body.error || "Could not save the school post.");
      await afterWrite(body.need ? { myNeed: body.need } : {});
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save the school post.");
    } finally {
      setBusy(false);
    }
  };

  const hire = async (judgeId: string) => {
    if (!weekend) return;
    setBusy(true);
    setError(null);
    try {
      const { res, body } = await fetchJson("/api/judge-pool/hires", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          judgeId,
          tournamentName: tournName,
          weekend,
          offer: hireOffer,
          message: `Hiring for ${tournName}.`,
        }),
      });
      if (res.status === 401) {
        setError("Sign in to hire a judge.");
        return;
      }
      if (!res.ok) throw new Error(body.error || "Could not send the hire request.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not send the hire request.");
    } finally {
      setBusy(false);
    }
  };

  const withdraw = async (kind: "signup" | "need") => {
    setBusy(true);
    setError(null);
    try {
      const { res, body } = await fetchJson(`/api/tournament-judge-signups?tournId=${tournId}&kind=${kind}`, { method: "DELETE" });
      if (!res.ok) throw new Error(body.error || "Could not withdraw.");
      await afterWrite(kind === "need" ? { myNeed: null } : { mine: null });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not withdraw.");
    } finally {
      setBusy(false);
    }
  };

  const volunteers = board?.signups.filter((row) => row.volunteer) ?? [];
  const paidJobs = board?.signups.filter((row) => row.paid) ?? [];

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative my-4 w-full max-w-3xl rounded-xl border bg-background p-4 shadow-lg"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 id={titleId} className="text-lg font-semibold">
            Sign up to judge
          </h2>
          <button type="button" className={buttonVariants({ variant: "ghost", size: "sm" })} onClick={onClose} aria-label="Close judge signup">
            <X aria-hidden />
          </button>
        </div>
        <p className="mb-4 text-sm text-muted-foreground">
          Volunteer to judge {tournName}, take a paid job, or post that your school needs judges for its entries. Pay is agreed directly; nothing is charged on the site.
        </p>
        {board && !board.signedIn ? (
          <p className="mb-4 text-sm">
            <a href={loginHref} className="font-medium underline">
              Sign in
            </a>{" "}
            to volunteer, take a paid job, or post a school need.
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="mb-3 text-sm text-destructive">
            {error}
          </p>
        ) : null}

        {!board ? (
          error ? (
            <Button variant="outline" onClick={() => setLoadAttempt((n) => n + 1)}>
              Try again
            </Button>
          ) : (
            <Loading />
          )
        ) : (
          <>
            <section className="mb-5 space-y-3">
              <h3 className="text-sm font-semibold">Volunteer</h3>
              {volunteers.length === 0 ? <Empty>No volunteer judges have signed up yet.</Empty> : (
                <ul className="space-y-2 text-sm">
                  {volunteers.map((row, index) => (
                    <li key={`${row.name}-${index}`} className="rounded-lg border p-2">
                      <span className="font-medium">{row.name}</span>
                      {row.school ? <span className="text-muted-foreground"> · {row.school}</span> : null}
                      {row.formats.length ? <span className="text-muted-foreground"> · {row.formats.join(", ")}</span> : null}
                      {row.note ? <p className="text-muted-foreground">{row.note}</p> : null}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="mb-5 space-y-3">
              <h3 className="text-sm font-semibold">Paid jobs</h3>
              {paidJobs.length === 0 && pool.length === 0 ? <Empty>No paid judge jobs posted yet.</Empty> : null}
              {paidJobs.length > 0 ? (
                <ul className="space-y-2 text-sm">
                  {paidJobs.map((row, index) => (
                    <li key={`paid-${row.name}-${index}`} className="rounded-lg border p-2">
                      <span className="font-medium">{row.name}</span>
                      {row.school ? <span className="text-muted-foreground"> · {row.school}</span> : null}
                      <span className="text-muted-foreground"> · available for paid rounds</span>
                      {row.note ? <p className="text-muted-foreground">{row.note}</p> : null}
                    </li>
                  ))}
                </ul>
              ) : null}
              {pool.length > 0 ? (
                <div className="space-y-2">
                  <p className="text-sm text-muted-foreground">Judges listed in the Judge Pool for this weekend:</p>
                  <Label htmlFor="judge-hire-offer">Pay offer</Label>
                  <Input id="judge-hire-offer" value={hireOffer} onChange={(e) => setHireOffer(e.target.value)} maxLength={80} placeholder="$250 + hotel" />
                  <ul className="space-y-2 text-sm">
                    {pool.map((entry) => (
                      <li key={entry.judge.id} className="flex items-center justify-between gap-2 rounded-lg border p-2">
                        <span>
                          {entry.judge.name}
                          {entry.formats.length ? <span className="text-muted-foreground"> · {entry.formats.join(", ")}</span> : null}
                        </span>
                        <Button variant="outline" disabled={busy || !board.signedIn} onClick={() => void hire(entry.judge.id)}>
                          Hire
                        </Button>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </section>

            <form className="mb-5 space-y-3 rounded-lg border p-3" onSubmit={saveSignup}>
              <h3 className="text-sm font-semibold">Your signup</h3>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={volunteer} onChange={(e) => setVolunteer(e.target.checked)} />
                Volunteer
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} />
                Available for paid jobs
              </label>
              <div className="flex flex-wrap gap-2">
                {FORMAT_OPTIONS.map((format) => (
                  <label key={format.id} className="flex items-center gap-1 text-xs">
                    <input
                      type="checkbox"
                      checked={formats.includes(format.id)}
                      onChange={(e) =>
                        setFormats((current) => (e.target.checked ? [...current, format.id] : current.filter((id) => id !== format.id)))
                      }
                    />
                    {format.label}
                  </label>
                ))}
              </div>
              <Label htmlFor="judge-signup-school">School (optional)</Label>
              <Input id="judge-signup-school" value={school} onChange={(e) => setSchool(e.target.value)} maxLength={200} />
              <Label htmlFor="judge-signup-note">Note (optional)</Label>
              <Textarea id="judge-signup-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
              <div className="flex flex-wrap gap-2">
                <Button type="submit" disabled={busy || (!volunteer && !paid)}>
                  {board.mine ? "Update signup" : "Sign up to judge"}
                </Button>
                {board.mine ? (
                  <Button type="button" variant="outline" disabled={busy} onClick={() => void withdraw("signup")}>
                    Withdraw signup
                  </Button>
                ) : null}
              </div>
            </form>

            <section className="space-y-3">
              <h3 className="text-sm font-semibold">Schools that need judges</h3>
              {board.needs.length === 0 ? <Empty>No school has posted a judge need yet.</Empty> : (
                <ul className="space-y-2 text-sm">
                  {board.needs.map((need, index) => (
                    <li key={`${need.school}-${index}`} className="rounded-lg border p-2">
                      <span className="font-medium">{need.school}</span>
                      <span className="text-muted-foreground">
                        {" "}
                        needs {need.judgesNeeded} {need.judgesNeeded === 1 ? "judge" : "judges"}
                        {need.event ? ` for ${need.event}` : ""}
                        {need.kind !== "either" ? ` (${need.kind})` : ""}
                      </span>
                      {need.offer ? <p className="text-muted-foreground">Offer: {need.offer}</p> : null}
                      {need.note ? <p className="text-muted-foreground">{need.note}</p> : null}
                    </li>
                  ))}
                </ul>
              )}
              <form className="space-y-3 rounded-lg border p-3" onSubmit={saveNeed}>
                <Label htmlFor="judge-need-school">School</Label>
                <Input id="judge-need-school" value={needSchool} onChange={(e) => setNeedSchool(e.target.value)} maxLength={200} required />
                <Label htmlFor="judge-need-event">Event / entry (optional)</Label>
                <Input id="judge-need-event" value={needEvent} onChange={(e) => setNeedEvent(e.target.value)} maxLength={80} placeholder="Varsity LD" />
                <Label htmlFor="judge-need-count">Judges needed</Label>
                <Input id="judge-need-count" type="number" min={1} max={40} value={needCount} onChange={(e) => setNeedCount(e.target.value)} />
                <Label htmlFor="judge-need-kind">Looking for</Label>
                <Select id="judge-need-kind" value={needKind} onChange={(e) => setNeedKind(e.target.value)}>
                  <option value="either">Volunteer or paid</option>
                  <option value="volunteer">Volunteers</option>
                  <option value="paid">Paid judges</option>
                </Select>
                <Label htmlFor="judge-need-offer">Pay offer (optional)</Label>
                <Input id="judge-need-offer" value={needOffer} onChange={(e) => setNeedOffer(e.target.value)} maxLength={80} />
                <Label htmlFor="judge-need-note">Note (optional)</Label>
                <Textarea id="judge-need-note" value={needNote} onChange={(e) => setNeedNote(e.target.value)} maxLength={1000} />
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" disabled={busy}>
                    {board.myNeed ? "Update school post" : "Post that we need judges"}
                  </Button>
                  {board.myNeed ? (
                    <Button type="button" variant="outline" disabled={busy} onClick={() => void withdraw("need")}>
                      Remove school post
                    </Button>
                  ) : null}
                </div>
              </form>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
