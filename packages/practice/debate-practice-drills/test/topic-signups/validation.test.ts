/**
 * @fileoverview Topic Sign-ups request validation beyond the basics: topic
 * targets, each action's fields, caps and the error messages.
 */
import { describe, expect, it } from "vite-plus/test";

import { cleanUrl, parseTopicAction, parseTopicTarget } from "../../src/topic-signups/validation";

const TOPIC = { topic: "Resolved: Society should go nuclear." };

describe("parseTopicTarget", () => {
  it("cleans the text, keys it, and trims format and source", () => {
    expect(parseTopicTarget({ topic: "  Resolved:   Nuclear   power. ", format: " LD ", source: "  2024 " })).toEqual({
      ok: true,
      value: { key: "nuclear power", text: "Resolved: Nuclear power.", format: "LD", source: "2024" },
    });
  });

  it("defaults format and source to null, and caps them", () => {
    const parsed = parseTopicTarget({ topic: "T", format: "f".repeat(100), source: "s".repeat(500), });
    expect(parsed).toMatchObject({ ok: true, value: { format: "f".repeat(40), source: "s".repeat(120) } });
    expect(parseTopicTarget({ topic: "T", format: 5 })).toMatchObject({ ok: true, value: { format: null, source: null } });
  });

  it("needs a resolution that survives keying", () => {
    expect(parseTopicTarget({})).toEqual({ ok: false, error: "Name a resolution." });
    expect(parseTopicTarget({ topic: 7 })).toEqual({ ok: false, error: "Name a resolution." });
    expect(parseTopicTarget({ topic: "  ?! " })).toEqual({ ok: false, error: "Name a resolution." });
  });
});

describe("cleanUrl", () => {
  it("accepts http and https, normalising, and caps length", () => {
    expect(cleanUrl(" http://example.com ")).toBe("http://example.com/");
    expect(cleanUrl(`https://example.com/${"a".repeat(600)}`)).toHaveLength(500);
  });

  it("rejects empties, non-strings, junk and other protocols", () => {
    for (const value of [undefined, 5, "", "   ", "not a url", "ftp://x.com", "javascript:alert(1)"]) {
      expect(cleanUrl(value)).toBeNull();
    }
  });
});

describe("parseTopicAction", () => {
  it("rejects bodies that are not objects", () => {
    for (const body of [null, undefined, "x", 3]) {
      expect(parseTopicAction(body)).toEqual({ ok: false, error: "Invalid request." });
    }
  });

  it("passes a topic error through", () => {
    expect(parseTopicAction({ action: "withdraw" })).toEqual({ ok: false, error: "Name a resolution." });
  });

  it("reads a sign-up, keeping valid role and side and collapsing note whitespace", () => {
    expect(parseTopicAction({ ...TOPIC, action: "signup", role: "research", side: "neg", note: " a \n  b " })).toMatchObject({
      ok: true,
      value: { action: { action: "signup", role: "research", side: "neg", note: "a b" } },
    });
    expect(parseTopicAction({ ...TOPIC, action: "signup", note: "x".repeat(400) })).toMatchObject({
      ok: true,
      value: { action: { note: "x".repeat(280), role: "debate", side: "either" } },
    });
    expect(parseTopicAction({ ...TOPIC, action: "signup", note: 4 })).toMatchObject({ value: { action: { note: "" } } });
  });

  it("reads a withdrawal", () => {
    expect(parseTopicAction({ ...TOPIC, action: "withdraw" })).toMatchObject({ ok: true, value: { action: { action: "withdraw" } } });
  });

  it("creates a squad with a trimmed, capped name and optional about", () => {
    expect(parseTopicAction({ ...TOPIC, action: "create-squad", name: "  Red  Team ", about: " research " })).toMatchObject({
      ok: true,
      value: { action: { action: "create-squad", name: "Red Team", about: "research" } },
    });
    expect(parseTopicAction({ ...TOPIC, action: "create-squad", name: "n".repeat(100) })).toMatchObject({
      value: { action: { name: "n".repeat(60), about: "" } },
    });
    expect(parseTopicAction({ ...TOPIC, action: "create-squad", name: "   " })).toEqual({ ok: false, error: "Give the squad a name." });
  });

  it("joins and leaves squads by id", () => {
    expect(parseTopicAction({ ...TOPIC, action: "join-squad", squadId: " s1 " })).toMatchObject({
      value: { action: { action: "join-squad", squadId: "s1" } },
    });
    expect(parseTopicAction({ ...TOPIC, action: "leave-squad", squadId: "s2" })).toMatchObject({
      value: { action: { action: "leave-squad", squadId: "s2" } },
    });
    for (const action of ["join-squad", "leave-squad"]) {
      expect(parseTopicAction({ ...TOPIC, action })).toEqual({ ok: false, error: "Which squad?" });
    }
  });

  it("adds a note with a kind, title, link and body", () => {
    expect(
      parseTopicAction({ ...TOPIC, action: "add-note", kind: "link", title: " T ", url: "https://a.example/x", body: " line1\r\nline2 " }),
    ).toEqual({
      ok: true,
      value: {
        topic: expect.objectContaining({ text: TOPIC.topic }),
        action: { action: "add-note", kind: "link", title: "T", url: "https://a.example/x", body: "line1\nline2" },
      },
    });
  });

  it("defaults the note kind, and accepts a link-only or body-only note", () => {
    expect(parseTopicAction({ ...TOPIC, action: "add-note", kind: "nonsense", body: "b" })).toMatchObject({
      value: { action: { kind: "argument", title: "", url: null, body: "b" } },
    });
    expect(parseTopicAction({ ...TOPIC, action: "add-note", url: "http://x.example" })).toMatchObject({ ok: true });
  });

  it("refuses a bad link and an empty note", () => {
    expect(parseTopicAction({ ...TOPIC, action: "add-note", url: "ftp://x", body: "b" })).toEqual({
      ok: false,
      error: "Links must start with http:// or https://.",
    });
    expect(parseTopicAction({ ...TOPIC, action: "add-note", url: "   ", title: "  " })).toEqual({
      ok: false,
      error: "Write something to add.",
    });
  });

  it("deletes a note by id", () => {
    expect(parseTopicAction({ ...TOPIC, action: "delete-note", noteId: " n1 " })).toMatchObject({
      value: { action: { action: "delete-note", noteId: "n1" } },
    });
    expect(parseTopicAction({ ...TOPIC, action: "delete-note" })).toEqual({ ok: false, error: "Which note?" });
  });

  it("rejects unknown actions", () => {
    expect(parseTopicAction({ ...TOPIC, action: "explode" })).toEqual({ ok: false, error: "Unknown action." });
    expect(parseTopicAction({ ...TOPIC })).toEqual({ ok: false, error: "Unknown action." });
  });
});
