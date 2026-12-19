/**
 * ValidateRequest middleware: per-method OpenAPI lookup, params/query/body
 * validation + coercion, and error handling. Schemas are duck-typed
 * ({ safeParse }) which is exactly what the middleware checks for.
 */
import { describe, expect, it, vi } from "vite-plus/test";
import { ValidateRequest } from "../src/indexcards/api/middleware/validation.js";

const ok = (data: unknown) => ({ safeParse: vi.fn(() => ({ success: true, data })) });
const fail = (issues: unknown[] = [{ message: "bad" }]) => ({
  safeParse: vi.fn(() => ({ success: false, error: { issues } })),
});

function makeRes() {
  const res: any = { statusCode: 0, body: undefined, contentType: undefined };
  res.status = (c: number) => ((res.statusCode = c), res);
  res.type = (t: string) => ((res.contentType = t), res);
  res.json = (b: unknown) => ((res.body = b), res);
  return res;
}

function makeReq(openapi: any, over: Record<string, unknown> = {}) {
  return {
    method: "POST",
    originalUrl: "/v1/thing",
    params: { id: "1" },
    query: { q: "x" },
    body: { a: 1 },
    route: { openapi },
    ...over,
  } as any;
}

const bodyOp = (schema: unknown) => ({
  requestBody: { content: { "application/json": { schema } } },
});

describe("ValidateRequest", () => {
  it("calls next when there is no openapi config at all", async () => {
    const next = vi.fn();
    const res = makeRes();
    await ValidateRequest(makeReq(undefined), res, next);
    expect(next).toHaveBeenCalledTimes(1);
    expect(res.statusCode).toBe(0);
  });

  it("ignores non-object openapi values", async () => {
    const next = vi.fn();
    await ValidateRequest(makeReq("nope"), makeRes(), next);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it("replaces req.params and req.body with parsed data", async () => {
    const params = ok({ id: 1 });
    const body = ok({ a: 1, b: "default" });
    const req = makeReq({ requestParams: { path: params }, ...bodyOp(body) });
    const next = vi.fn();
    await ValidateRequest(req, makeRes(), next);
    expect(req.params).toEqual({ id: 1 });
    expect(req.body).toEqual({ a: 1, b: "default" });
    expect(params.safeParse).toHaveBeenCalledWith({ id: "1" });
    expect(next).toHaveBeenCalledTimes(1);
  });

  it("redefines query (a getter on Express 5) with coerced data", async () => {
    const req = makeReq({ requestParams: { query: ok({ q: 42 }) } });
    Object.defineProperty(req, "query", { get: () => ({ q: "42" }), configurable: true });
    const next = vi.fn();
    await ValidateRequest(req, makeRes(), next);
    expect(req.query).toEqual({ q: 42 });
    expect(next).toHaveBeenCalledTimes(1);
  });

  it("responds 400 problem+json for invalid params and does not call next", async () => {
    const issues = [{ message: "id must be number" }];
    const req = makeReq({ requestParams: { path: fail(issues) } });
    const res = makeRes();
    const next = vi.fn();
    await ValidateRequest(req, res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(400);
    expect(res.contentType).toBe("application/problem+json");
    expect(res.body).toMatchObject({
      status: 400,
      detail: "Invalid request parameters",
      issues,
      instance: "/v1/thing",
    });
  });

  it("responds 400 for invalid query", async () => {
    const res = makeRes();
    const next = vi.fn();
    await ValidateRequest(makeReq({ requestParams: { query: fail() } }), res, next);
    expect(res.body.detail).toBe("Invalid request query");
    expect(next).not.toHaveBeenCalled();
  });

  it("responds 400 for invalid body and leaves req.body untouched", async () => {
    const req = makeReq(bodyOp(fail()));
    const res = makeRes();
    const next = vi.fn();
    await ValidateRequest(req, res, next);
    expect(res.body.detail).toBe("Invalid request body");
    expect(req.body).toEqual({ a: 1 });
    expect(next).not.toHaveBeenCalled();
  });

  it("validates params before query before body, stopping at the first failure", async () => {
    const body = ok({});
    const query = ok({});
    const req = makeReq({ requestParams: { path: fail(), query }, ...bodyOp(body) });
    await ValidateRequest(req, makeRes(), vi.fn());
    expect(query.safeParse).not.toHaveBeenCalled();
    expect(body.safeParse).not.toHaveBeenCalled();
  });

  it("skips values that aren't schema-like (no safeParse function)", async () => {
    const req = makeReq({
      requestParams: { path: { safeParse: "nope" }, query: null },
      ...bodyOp("string"),
    });
    const next = vi.fn();
    await ValidateRequest(req, makeRes(), next);
    expect(req.params).toEqual({ id: "1" });
    expect(req.body).toEqual({ a: 1 });
    expect(next).toHaveBeenCalledTimes(1);
  });

  describe("per-method openapi", () => {
    const openapi = {
      requestParams: { path: ok({ shared: true }) },
      get: { requestParams: { path: ok({ from: "get" }) } },
      post: bodyOp(ok({ from: "post" })),
    };

    it("merges method-specific operation over shared keys (case-insensitive)", async () => {
      const req = makeReq(openapi, { method: "GET" });
      await ValidateRequest(req, makeRes(), vi.fn());
      expect(req.params).toEqual({ from: "get" });
      expect(req.body).toEqual({ a: 1 }); // get has no body schema
    });

    it("inherits shared config when the method override lacks it", async () => {
      const req = makeReq(openapi, { method: "post" });
      await ValidateRequest(req, makeRes(), vi.fn());
      expect(req.params).toEqual({ shared: true });
      expect(req.body).toEqual({ from: "post" });
    });

    it("falls back to the whole object for methods with no override", async () => {
      const req = makeReq(openapi, { method: "DELETE" });
      await ValidateRequest(req, makeRes(), vi.fn());
      expect(req.params).toEqual({ shared: true });
    });

    it("handles a missing method gracefully", async () => {
      const next = vi.fn();
      await ValidateRequest(makeReq(openapi, { method: undefined }), makeRes(), next);
      expect(next).toHaveBeenCalledTimes(1);
    });
  });

  it("returns a 500 problem when a schema throws unexpectedly", async () => {
    const boom = { safeParse: () => { throw new Error("kaboom"); } };
    const res = makeRes();
    const next = vi.fn();
    await ValidateRequest(makeReq(bodyOp(boom)), res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(500);
  });
});
