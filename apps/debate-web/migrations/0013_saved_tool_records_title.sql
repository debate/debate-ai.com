-- Stored display title for synced tool records, written by
-- `PUT /api/tool-records/<collection>[/<id>]` and the saved-data restore.
-- The Ctrl/Cmd-K "Tool data" search narrows records older than its newest
-- scan on this column, so a word only the title builder adds (a judge's
-- "4 rounds", a team's "3-1") still finds them. Nullable: existing rows get a
-- title the next time their tool syncs them. Safe to re-run (the migrate
-- runner isolates column adds and ignores "duplicate column").
ALTER TABLE `saved_tool_records` ADD COLUMN `title` text;
