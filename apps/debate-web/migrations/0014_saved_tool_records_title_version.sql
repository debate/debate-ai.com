-- Which title builder wrote `saved_tool_records.title`
-- (`TOOL_RECORD_TITLE_VERSION` in `lib/saved-data/saved-tool-record-items.ts`),
-- written with the title by `PUT /api/tool-records/<collection>[/<id>]` and the
-- saved-data restore. Nullable: a titled row without one was written by
-- version 1. The Ctrl/Cmd-K "Tool data" backfill (`backfillToolRecordTitles`)
-- rewrites titles older than the current version, a batch per search. Safe to
-- re-run (the migrate runner isolates column adds and ignores "duplicate column").
ALTER TABLE `saved_tool_records` ADD COLUMN `title_version` integer;
