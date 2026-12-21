// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import {
  CERTIFICATION_QUESTIONS,
  gradeCertification,
  parseCertificationAnswers,
  passMark,
  type CertificationAttemptResult,
  type CertificationStatus,
} from "../src/judge-paradigms/certification";
import { JudgeCertificationQuiz } from "../src/ui/paradigm/JudgeCertificationQuiz";
import { byText, click, render, settle, text, unmountAll } from "./helpers/dom";

afterEach(() => {
  unmountAll();
  vi.unstubAllGlobals();
});

const allRight = () => Object.fromEntries(CERTIFICATION_QUESTIONS.map((q) => [q.id, q.answer]));

describe("certification grading", () => {
  it("has well-formed questions", () => {
    const ids = new Set(CERTIFICATION_QUESTIONS.map((q) => q.id));
    expect(ids.size).toBe(CERTIFICATION_QUESTIONS.length);
    for (const q of CERTIFICATION_QUESTIONS) {
      expect(q.options.length).toBeGreaterThanOrEqual(2);
      expect(q.answer).toBeGreaterThanOrEqual(0);
      expect(q.answer).toBeLessThan(q.options.length);
    }
  });

  it("passes at the pass mark and fails below it", () => {
    const total = CERTIFICATION_QUESTIONS.length;
    expect(gradeCertification(allRight())).toMatchObject({ score: total, total, passed: true });
    const wrong = (n: number) => {
      const answers = allRight();
      CERTIFICATION_QUESTIONS.slice(0, n).forEach((q) => (answers[q.id] = (q.answer + 1) % q.options.length));
      return gradeCertification(answers);
    };
    expect(wrong(total - passMark(total)).passed).toBe(true);
    expect(wrong(total - passMark(total) + 1).passed).toBe(false);
    expect(wrong(1).results[0]).toMatchObject({ correct: false, answer: CERTIFICATION_QUESTIONS[0].answer });
  });

  it("needs every question answered with a valid option", () => {
    expect(parseCertificationAnswers({ answers: allRight() })).toMatchObject({ ok: true });
    expect(parseCertificationAnswers({})).toMatchObject({ ok: false });
    expect(parseCertificationAnswers({ answers: { ...allRight(), flow: 9 } })).toMatchObject({ ok: false });
    const { flow: _drop, ...partial } = allRight();
    expect(parseCertificationAnswers({ answers: partial })).toMatchObject({ ok: false });
  });
});

const status = (over: Partial<CertificationStatus> = {}): CertificationStatus => ({
  passed: false,
  score: null,
  total: null,
  version: null,
  attempts: 0,
  certifiedAt: null,
  shownInPairings: false,
  ...over,
});

describe("JudgeCertificationQuiz", () => {
  it("asks signed-out visitors to sign in", async () => {
    const el = await render(<JudgeCertificationQuiz initialStatus={null} />);
    expect(text(el)).toContain("Sign in to take the certification quiz");
  });

  it("submits once every question is answered and shows the result", async () => {
    const submit = vi.fn(async (answers: Record<string, number>): Promise<CertificationAttemptResult> => {
      const graded = gradeCertification(answers);
      return { ...graded, status: status({ passed: graded.passed, score: graded.score, total: graded.total, attempts: 1, certifiedAt: "2026-12-21T00:00:00.000Z" }) };
    });
    const el = await render(<JudgeCertificationQuiz initialStatus={status()} submit={submit} />);
    const submitButton = () => byText(el, "button", /Submit answers/) as HTMLButtonElement;
    expect(submitButton().disabled).toBe(true);
    for (const q of CERTIFICATION_QUESTIONS) {
      await click(el.querySelectorAll<HTMLInputElement>(`input[name="cert-${q.id}"]`)[q.answer]);
    }
    expect(submitButton().disabled).toBe(false);
    await click(submitButton());
    await settle();
    expect(submit).toHaveBeenCalledWith(allRight());
    expect(text(el)).toContain(`Passed with ${CERTIFICATION_QUESTIONS.length}/${CERTIFICATION_QUESTIONS.length}`);
    expect(text(el)).toContain("Debate AI certified judge");
  });

  it("loads the standing from the API", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json(status({ passed: true, score: 11, total: 12, attempts: 2, certifiedAt: "2026-12-01T00:00:00.000Z", shownInPairings: true }))),
    );
    const el = await render(<JudgeCertificationQuiz />);
    await settle(10);
    expect(el.querySelector("[data-certification-status]")?.textContent).toContain("shows in your qualifications");
  });
});
