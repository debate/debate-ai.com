/**
 * Unit coverage for vendored Tabroom RFC7807 problem helpers used on every
 * public API error path.
 */
import { describe, expect, it } from "vitest";
import {
  sendProblem,
  BadRequest,
  Unauthorized,
  Forbidden,
  NotFound,
  Conflict,
  UnprocessableEntity,
  UnexpectedError,
  NotImplemented,
  ServiceUnavailable,
  RateLimitExceeded,
} from "../vendor/tabroom-build/indexcards/api/helpers/problem.js";

function mockRes() {
  const state: { status?: number; type?: string; body?: unknown } = {};
  const res = {
    status(code: number) {
      state.status = code;
      return res;
    },
    type(value: string) {
      state.type = value;
      return res;
    },
    json(body: unknown) {
      state.body = body;
      return res;
    },
  };
  return { res, state };
}

const req = { originalUrl: "/rest/tourns/9" } as any;

describe("sendProblem and status helpers", () => {
  it("writes an application/problem+json body with defaults", () => {
    const { res, state } = mockRes();
    sendProblem(req, res as any, { title: "Nope", status: 418, detail: "teapot" });
    expect(state).toMatchObject({
      status: 418,
      type: "application/problem+json",
      body: {
        type: "about:blank",
        title: "Nope",
        status: 418,
        detail: "teapot",
        instance: "/rest/tourns/9",
      },
    });
  });

  it.each([
    ["BadRequest", BadRequest, 400, "Request Validation Failed"],
    ["Unauthorized", Unauthorized, 401, "Invalid or Missing Credentials"],
    ["Forbidden", Forbidden, 403, "You Do Not Have Access to This Resource"],
    ["NotFound", NotFound, 404, "The specified resource was not found."],
    ["Conflict", Conflict, 409, "The request conflicts with the current state of the resource."],
    ["UnexpectedError", UnexpectedError, 500, "The Server has encountered an unexpected error."],
    ["NotImplemented", NotImplemented, 501, "This function is not yet implemented."],
    ["ServiceUnavailable", ServiceUnavailable, 503, "The Server is temporarily unable to handle the request."],
    ["RateLimitExceeded", RateLimitExceeded, 429, "Rate limit exceeded"],
  ] as const)("%s returns %s", (_name, fn, status, title) => {
    const { res, state } = mockRes();
    fn(req, res as any, "detail");
    expect(state.status).toBe(status);
    expect((state.body as any).title).toBe(title);
    expect((state.body as any).detail).toBe("detail");
  });

  it("attaches validation issues and processing errors", () => {
    const bad = mockRes();
    BadRequest(req, bad.res as any, "bad", { field: "required" });
    expect((bad.state.body as any).issues).toEqual({ field: "required" });

    const unprocessable = mockRes();
    UnprocessableEntity(req, unprocessable.res as any, "nope", [{ code: "BallotError" }]);
    expect(unprocessable.state.status).toBe(422);
    expect((unprocessable.state.body as any).errors).toEqual([{ code: "BallotError" }]);
  });
});
