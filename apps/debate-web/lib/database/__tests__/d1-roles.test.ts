import { describe, expect, it } from "vite-plus/test";
import {
  CORPUS_TABLES,
  D1_APP_DATABASE_NAME,
  D1_CORPUS_DATABASE_NAME,
  d1DatabaseNamesForMigrate,
  isCorpusRoutingEnabled,
  isCorpusTable,
  resolveD1Binding,
} from "../d1-roles";

describe("isCorpusRoutingEnabled", () => {
  it.each(["1", "true", "TRUE", "yes", "on", " On "])("accepts %j", (value) => {
    expect(isCorpusRoutingEnabled({ D1_USE_CORPUS: value })).toBe(true);
  });

  it.each([undefined, null, "", "0", "false", "no", "off"])("rejects %j", (value) => {
    expect(isCorpusRoutingEnabled({ D1_USE_CORPUS: value as string | null | undefined })).toBe(false);
  });
});

describe("resolveD1Binding", () => {
  const app = { tag: "app" } as unknown as D1Database;
  const corpus = { tag: "corpus" } as unknown as D1Database;

  it("always returns the app binding for the app role", () => {
    expect(
      resolveD1Binding({ debate_db: app, debate_db_corpus: corpus, D1_USE_CORPUS: "true" }, "app"),
    ).toBe(app);
  });

  it("keeps corpus traffic on the app DB until cutover is enabled", () => {
    expect(resolveD1Binding({ debate_db: app, debate_db_corpus: corpus }, "corpus")).toBe(app);
  });

  it("routes corpus traffic after D1_USE_CORPUS is set", () => {
    expect(
      resolveD1Binding({ debate_db: app, debate_db_corpus: corpus, D1_USE_CORPUS: "1" }, "corpus"),
    ).toBe(corpus);
  });

  it("falls back to the app DB when the corpus binding is missing", () => {
    expect(resolveD1Binding({ debate_db: app, D1_USE_CORPUS: "true" }, "corpus")).toBe(app);
  });
});

describe("corpus table allowlist", () => {
  it("includes the content backup tables and card FTS satellites", () => {
    expect(isCorpusTable("debate_cards")).toBe(true);
    expect(isCorpusTable("videos")).toBe(true);
    expect(isCorpusTable("debate_cards_fts")).toBe(true);
    expect(isCorpusTable("user")).toBe(false);
    expect(CORPUS_TABLES.length).toBeGreaterThan(10);
  });
});

describe("d1DatabaseNamesForMigrate", () => {
  it("defaults to both production database names", () => {
    const prevName = process.env.D1_DATABASE_NAME;
    const prevNames = process.env.D1_DATABASE_NAMES;
    delete process.env.D1_DATABASE_NAME;
    delete process.env.D1_DATABASE_NAMES;
    try {
      expect(d1DatabaseNamesForMigrate()).toEqual([D1_APP_DATABASE_NAME, D1_CORPUS_DATABASE_NAME]);
    } finally {
      if (prevName === undefined) delete process.env.D1_DATABASE_NAME;
      else process.env.D1_DATABASE_NAME = prevName;
      if (prevNames === undefined) delete process.env.D1_DATABASE_NAMES;
      else process.env.D1_DATABASE_NAMES = prevNames;
    }
  });

  it("honours D1_DATABASE_NAMES for a one-off migrate", () => {
    const prev = process.env.D1_DATABASE_NAMES;
    process.env.D1_DATABASE_NAMES = "only-one-db, another";
    try {
      expect(d1DatabaseNamesForMigrate()).toEqual(["only-one-db", "another"]);
    } finally {
      if (prev === undefined) delete process.env.D1_DATABASE_NAMES;
      else process.env.D1_DATABASE_NAMES = prev;
    }
  });
});
