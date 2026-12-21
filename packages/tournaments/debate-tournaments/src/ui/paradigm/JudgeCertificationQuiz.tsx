"use client";

/**
 * @fileoverview The judge certification quiz on `/practice/paradigm`
 * (`#certify`). A judge answers every question in
 * {@link CERTIFICATION_QUESTIONS}; the server grades the attempt and, on a
 * pass, lists them as a certified judge in the judge dialog's Qualifications
 * (once their Tabroom link is verified).
 *
 * @module debate-tournaments/ui/paradigm/JudgeCertificationQuiz
 */

import { useEffect, useState } from "react";
import { Award, CheckCircle2, Loader2, XCircle } from "lucide-react";
import { Badge } from "./primitives/badge";
import { Button } from "./primitives/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./primitives/card";
import { cn } from "./cn";
import { fetchOwnCertification, submitCertification } from "../../judge-paradigms/client";
import {
  CERTIFICATION_LABEL,
  CERTIFICATION_QUESTIONS,
  passMark,
  type CertificationAttemptResult,
  type CertificationStatus,
} from "../../judge-paradigms/certification";

export interface JudgeCertificationQuizProps {
  /** Tests: skip the initial status fetch and start from this. */
  initialStatus?: CertificationStatus | null;
  /** Tests: grade with this instead of the API. */
  submit?: (answers: Record<string, number>) => Promise<CertificationAttemptResult>;
}

export function JudgeCertificationQuiz({ initialStatus, submit = submitCertification }: JudgeCertificationQuizProps = {}) {
  const [status, setStatus] = useState<CertificationStatus | null | undefined>(initialStatus);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [result, setResult] = useState<CertificationAttemptResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialStatus !== undefined) return;
    let live = true;
    fetchOwnCertification().then(
      (value) => live && setStatus(value),
      (e: Error) => live && (setStatus(null), setError(e.message)),
    );
    return () => {
      live = false;
    };
  }, [initialStatus]);

  const total = CERTIFICATION_QUESTIONS.length;
  const answered = CERTIFICATION_QUESTIONS.filter((q) => answers[q.id] !== undefined).length;
  const outcome = result ? new Map(result.results.map((r) => [r.id, r])) : null;

  const onSubmit = async () => {
    setBusy(true);
    setError(null);
    try {
      const graded = await submit(answers);
      setResult(graded);
      setStatus(graded.status);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const retry = () => {
    setResult(null);
    setAnswers({});
  };

  if (status === undefined) {
    return (
      <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground" role="status">
        <Loader2 className="size-4 animate-spin" aria-hidden />
        Loading certification…
      </div>
    );
  }

  return (
    <Card id="certify" data-judge-certification="">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>Judge certification</CardTitle>
          {status?.passed ? (
            <Badge variant="secondary" className="gap-1">
              <Award className="size-3.5" aria-hidden /> {CERTIFICATION_LABEL}
            </Badge>
          ) : null}
        </div>
        <CardDescription>
          Answer {total} questions on flowing, decisions, speaker points, evidence ethics and conduct. Get {passMark(total)} of {total} right to be
          certified; your certification then shows in your qualifications when debaters click your name in pairings.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {status === null ? (
          <p className="text-sm text-muted-foreground">
            {error ?? "Sign in to take the certification quiz."}{" "}
            <a href="/login?callbackURL=%2Fpractice%2Fparadigm%23certify" className="font-medium text-primary underline underline-offset-4">
              Sign in
            </a>
          </p>
        ) : (
          <>
            {status.passed ? (
              <p className="text-sm text-muted-foreground" data-certification-status="">
                Certified{status.certifiedAt ? ` on ${new Date(status.certifiedAt).toLocaleDateString()}` : ""}
                {status.score != null && status.total ? ` · last score ${status.score}/${status.total}` : ""}.{" "}
                {status.shownInPairings ? "It shows in your qualifications in pairings." : "Verify your Tabroom judge above so it shows in pairings."}
              </p>
            ) : status.attempts > 0 ? (
              <p className="text-sm text-muted-foreground" data-certification-status="">
                Not certified yet · last score {status.score}/{status.total} · {status.attempts} attempt{status.attempts === 1 ? "" : "s"}.
              </p>
            ) : null}

            <ol className="space-y-4">
              {CERTIFICATION_QUESTIONS.map((q, i) => {
                const graded = outcome?.get(q.id);
                return (
                  <li key={q.id} className="space-y-2 rounded-lg border p-3" data-certification-question={q.id}>
                    <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                      {i + 1}. {q.topic}
                    </p>
                    <fieldset className="space-y-1.5">
                      <legend className="text-sm font-medium">{q.prompt}</legend>
                      {q.options.map((option, j) => {
                        const chosen = answers[q.id] === j;
                        const right = graded && graded.answer === j;
                        const wrongPick = graded && chosen && !graded.correct;
                        return (
                          <label
                            key={j}
                            className={cn(
                              "flex cursor-pointer items-start gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted/60",
                              right && "bg-emerald-500/10",
                              wrongPick && "bg-red-500/10",
                              graded && "cursor-default",
                            )}
                          >
                            <input
                              type="radio"
                              name={`cert-${q.id}`}
                              className="mt-0.5"
                              checked={chosen}
                              disabled={Boolean(graded) || busy}
                              onChange={() => setAnswers((prev) => ({ ...prev, [q.id]: j }))}
                            />
                            <span>{option}</span>
                          </label>
                        );
                      })}
                    </fieldset>
                    {graded ? (
                      <p className={cn("flex items-start gap-1.5 text-xs", graded.correct ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400")}>
                        {graded.correct ? <CheckCircle2 className="mt-px size-3.5 shrink-0" aria-hidden /> : <XCircle className="mt-px size-3.5 shrink-0" aria-hidden />}
                        {graded.correct ? "Correct." : graded.explanation}
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ol>

            <div className="flex flex-wrap items-center gap-3">
              {result ? (
                <>
                  <p role="status" className={cn("text-sm font-medium", result.passed ? "text-emerald-700 dark:text-emerald-400" : "text-destructive")}>
                    {result.passed ? `Passed with ${result.score}/${result.total}. You are certified.` : `${result.score}/${result.total}. You need ${passMark(result.total)} to pass.`}
                  </p>
                  <Button type="button" variant="outline" onClick={retry}>
                    {result.passed ? "Take it again" : "Try again"}
                  </Button>
                </>
              ) : (
                <>
                  <Button type="button" onClick={onSubmit} disabled={busy || answered < total}>
                    {busy ? <Loader2 className="animate-spin" aria-hidden /> : null}
                    Submit answers
                  </Button>
                  <span role="status" className={cn("text-sm", error ? "text-destructive" : "text-muted-foreground")}>
                    {error ?? `${answered} of ${total} answered`}
                  </span>
                </>
              )}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
