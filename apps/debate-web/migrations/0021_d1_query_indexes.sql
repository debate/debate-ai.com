-- Indexes whose absence made hot reads scan.
--
-- `/api/caselist-documents` compares school and team with COLLATE NOCASE.
-- The existing BINARY indexes cannot serve that predicate: EXPLAIN QUERY PLAN
-- is `SCAN caselist_documents`. These indexes match the query collation.
--
-- `/source/{slug}` SEARCHEs `source_url` by prefix. Without
-- `idx_debate_cards_source_url` that inner query SCANs `debate_cards`.
-- `schema.ts` already declares the index; a populated production database
-- skips schema bootstrap, so the deploy migration creates it when missing.
-- IF NOT EXISTS is a no-op when the index is already there.

CREATE INDEX IF NOT EXISTS "idx_caselist_documents_school_nocase" ON "caselist_documents" ("school" COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS "idx_caselist_documents_team_nocase" ON "caselist_documents" ("team" COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS "idx_debate_cards_source_url" ON "debate_cards" ("source_url");
