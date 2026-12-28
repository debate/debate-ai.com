import {
  sqliteTable,
  text,
  integer,
  index,
  uniqueIndex,
  primaryKey,
  real,
  type AnySQLiteColumn,
} from "drizzle-orm/sqlite-core";
import { asc, desc, sql } from "drizzle-orm";

export const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" }).notNull().default(false),
  image: text("image"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  // Required by better-auth's `anonymous` plugin, which reads and writes this
  // column on every sign-in/sign-up/callback path (one-tap included) to
  // detect and clean up anonymous sessions once they resolve to a real user.
  // Without this column the drizzle adapter throws — "field does not exist in
  // the schema" — inside that plugin's post-sign-in hook, which fails every
  // first-time sign-in through those paths (verified with a local repro:
  // magic-link and anonymous sign-in both throw this on the pre-fix schema).
  isAnonymous: integer("is_anonymous", { mode: "boolean" }).notNull().default(false),
  // better-auth `admin` plugin (lib/auth/impersonation.ts). Admins still come
  // from the ADMIN_EMAILS allowlist: `role` only mirrors it, and is rewritten
  // from that list before every impersonation, so editing it here grants
  // nothing. The ban fields exist because the plugin reads them on every
  // session it creates; this app exposes no ban endpoint. All nullable or
  // defaulted so `ensureTableColumns` can add them to a live D1.
  role: text("role"),
  banned: integer("banned", { mode: "boolean" }).default(false),
  banReason: text("ban_reason"),
  banExpires: integer("ban_expires", { mode: "timestamp" }),
  // better-auth `twoFactor` plugin (lib/auth/security-plugins.ts): set once the
  // user has verified an authenticator app in Settings → Debate Account.
  // Defaulted so `ensureTableColumns` can add it to a live D1.
  twoFactorEnabled: integer("two_factor_enabled", { mode: "boolean" }).default(false),
});

export const session = sqliteTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
    token: text("token").notNull().unique(),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    // better-auth `organization` plugin: the organization this session is
    // working in, or null for the personal workspace. Contacts and shared cards
    // narrow to its members while it is set (lib/organizations/server.ts).
    // Nullable so `ensureTableColumns` can add it to a live D1 — see
    // lib/organizations/ensure-tables.ts, which runs before auth handles anything.
    activeOrganizationId: text("active_organization_id"),
    // better-auth `admin` plugin: set on a session an admin opened with
    // "Impersonate" in /admin's Users table, to that admin's user id. The app
    // shows a "Return to admin" banner while it is set.
    impersonatedBy: text("impersonated_by"),
  },
  (table) => [
    // Covering index for admin monthly-active-users count (`updated_at >= ?`)
    // without scanning the full session table.
    index("idx_session_updated_at_user_id").on(table.updatedAt, table.userId),
    // Covering index for per-user last-active / login count subqueries.
    index("idx_session_user_id_updated_at").on(table.userId, table.updatedAt),
  ],
);

export const account = sqliteTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: integer("access_token_expires_at", { mode: "timestamp" }),
  refreshTokenExpiresAt: integer("refresh_token_expires_at", { mode: "timestamp" }),
  scope: text("scope"),
  password: text("password"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
});

export const verification = sqliteTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp" }),
  updatedAt: integer("updated_at", { mode: "timestamp" }),
});

// better-auth `passkey` (@better-auth/passkey) and `twoFactor` plugin tables —
// Settings → Debate Account. The drizzle adapter finds them by their export
// names, so they must stay `passkey` and `twoFactor`. Like the organization
// tables below, lib/auth/ensure-security-tables.ts creates them on a live D1
// with DDL that must match these definitions.
export const passkey = sqliteTable(
  "passkey",
  {
    id: text("id").primaryKey(),
    name: text("name"),
    publicKey: text("public_key").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    credentialID: text("credential_id").notNull(),
    counter: integer("counter").notNull(),
    deviceType: text("device_type").notNull(),
    backedUp: integer("backed_up", { mode: "boolean" }).notNull(),
    transports: text("transports"),
    createdAt: integer("created_at", { mode: "timestamp" }),
    aaguid: text("aaguid"),
  },
  (table) => [
    index("idx_passkey_user").on(table.userId),
    index("idx_passkey_credential").on(table.credentialID),
  ],
);

export const twoFactor = sqliteTable(
  "two_factor",
  {
    id: text("id").primaryKey(),
    secret: text("secret").notNull(),
    backupCodes: text("backup_codes").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    verified: integer("verified", { mode: "boolean" }).default(true),
    failedVerificationCount: integer("failed_verification_count").default(0),
    lockedUntil: integer("locked_until", { mode: "timestamp" }),
  },
  (table) => [
    index("idx_two_factor_user").on(table.userId),
    index("idx_two_factor_secret").on(table.secret),
  ],
);

// better-auth `organization` plugin tables (organization, member, invitation).
// An organization is a shared group a user can switch into from the sidebar's
// account menu; the drizzle adapter finds these by their export names, so the
// names must stay `organization`, `member` and `invitation`. The app ships no
// migrations folder, so lib/organizations/ensure-tables.ts creates them on a
// live D1 with the DDL in that file, which must match these definitions.
export const organization = sqliteTable("organization", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  logo: text("logo"),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  metadata: text("metadata"),
});

export const member = sqliteTable(
  "member",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: text("role").notNull().default("member"),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  },
  (table) => ({
    organizationIdx: index("idx_member_organization").on(table.organizationId),
    userIdx: index("idx_member_user").on(table.userId),
  }),
);

export const invitation = sqliteTable(
  "invitation",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    role: text("role"),
    status: text("status").notNull().default("pending"),
    expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    inviterId: text("inviter_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (table) => ({
    organizationIdx: index("idx_invitation_organization").on(table.organizationId),
    emailIdx: index("idx_invitation_email").on(table.email),
  }),
);

// The public homepage of an organization: the About section its page shows and
// the switches for who may publish. Kept beside `organization` (a better-auth
// table whose columns the plugin owns) rather than inside its `metadata` blob,
// so the page's fields are queryable and typed. One row per organization,
// created the first time an owner or admin saves the About form; an
// organization without a row has no public page. `isPublic` is the owner's
// consent: until it is set the page and its posts answer 404 to everyone but
// members, so the organizations that existed as private groups stay private.
// DDL: lib/organizations/ensure-tables.ts and migrations/0002_organization_blogs.sql.
export const organizationProfiles = sqliteTable("organization_profiles", {
  organizationId: text("organization_id")
    .primaryKey()
    .references(() => organization.id, { onDelete: "cascade" }),
  description: text("description").notNull().default(""),
  website: text("website"),
  location: text("location"),
  /** JSON array of `{ label, url }`, validated by `@debate-ai/webview/lib/organizations/blog.ts#parseProfileLinks`. */
  links: text("links").notNull().default("[]"),
  isPublic: integer("is_public", { mode: "boolean" }).notNull().default(false),
  /** Whether plain `member`s may write posts (owners and admins always may). */
  membersCanPublish: integer("members_can_publish", { mode: "boolean" }).notNull().default(false),
  updatedAt: integer("updated_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`),
});

export type OrganizationProfileRow = typeof organizationProfiles.$inferSelect;

// A blog post an organization publishes on its homepage and in the News tab.
// `body` is Markdown; `excerpt` is plain text derived from it on every write so
// the feeds never ship (or re-parse) the whole body. `publishedAt` is set only
// while `status` is `published` and is what the feeds order by.
export const organizationPosts = sqliteTable(
  "organization_posts",
  {
    /** A UUID minted by the API. */
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    authorId: text("author_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** The `/org/<org>/posts/<slug>` URL segment; unique within one organization. */
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    excerpt: text("excerpt").notNull().default(""),
    body: text("body").notNull(),
    coverImage: text("cover_image"),
    /** `draft` or `published`. */
    status: text("status").notNull().default("draft"),
    publishedAt: integer("published_at", { mode: "timestamp" }),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    slugIdx: uniqueIndex("organization_posts_org_slug_unique").on(table.organizationId, table.slug),
    // One organization's feed, newest published first.
    orgFeedIdx: index("idx_organization_posts_org_feed").on(table.organizationId, table.status, table.publishedAt),
    // The News tab's cross-organization feed.
    feedIdx: index("idx_organization_posts_feed").on(table.status, table.publishedAt),
    // Rate limiting: how much one author wrote lately.
    authorIdx: index("idx_organization_posts_author").on(table.authorId, table.updatedAt),
  }),
);

export type OrganizationPostRow = typeof organizationPosts.$inferSelect;

// REASON editor documents — persistence for the native reason-editor route
// (ported from quick search's document model; see /reason-editor). `parentId`
// and `isFolder` back the file-tree sidebar (also ported from quick search's
// REASON editor — see reason-editor-sidebar's FileTree) so documents can be
// organized into folders instead of one flat list. An uploaded `.docx`
// lands here too, converted to Debate Editor's native `.cmir` on the way in
// (`lib/debate-editor/stored-cmir.ts`); `format` says which shape a row holds.
export const documents = sqliteTable(
  "documents",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    title: text("title").notNull().default("Untitled"),
    content: text("content").notNull().default(""),
    // How `content` is encoded: `"cmir"` for an uploaded file, which is kept
    // in Debate Editor's native format for its whole life, or `"html"` for a
    // document written in the editor. Same two values as
    // `topic_starter_items.format` — see `lib/debate-editor/format.ts`.
    format: text("format").notNull().default("html"),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    parentId: integer("parent_id"),
    isFolder: integer("is_folder", { mode: "boolean" }).notNull().default(false),
    // The file's own slug just before its most recent rename — lets a
    // bookmarked `/reason-editor?doc=<old slug>` link keep resolving after a
    // title edit changes it. `lib/reason-docs/doc-path.ts#findItemByRef`
    // reads it as a fallback; null until the first rename, and only ever
    // remembers one rename back (not a full history).
    previousSlug: text("previous_slug"),
    // Who wrote the file: the owner's name for a document they made, or the
    // original author carried over when it was copied from Topic Starters.
    author: text("author"),
    // Size stats for the file — quotes (evidence cards), blocks, estimated
    // pages and characters of text — counted from `content` on every save
    // (`@debate-ai/reason-docs/lib/file-stats/file-stats`). Null until
    // counted; older rows are filled by the admin "Count file stats" button
    // and the daily cron (`lib/file-stats/backfill.ts`). Added on first use
    // by `ensureTableColumns`.
    quoteCount: integer("quote_count"),
    blockCount: integer("block_count"),
    pageCount: integer("page_count"),
    charCount: integer("char_count"),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    userIdIdx: index("idx_documents_user_id").on(table.userId),
    userIdUpdatedAtIdx: index("idx_documents_user_id_updated_at").on(table.userId, table.updatedAt),
    // Covering index for the My Files list: metadata columns only, so the
    // read does not walk overflow pages of inline `content`. Built by
    // migrations/0022_d1_hot_path_schema.sql on a populated database.
    userUpdatedListIdx: index("idx_documents_user_updated_list").on(
      table.userId,
      table.updatedAt,
      table.id,
      table.title,
      table.format,
      table.parentId,
      table.isFolder,
      table.previousSlug,
      table.author,
      table.quoteCount,
      table.blockCount,
      table.pageCount,
      table.charCount,
      table.createdAt,
    ),
    updatedAtIdx: index("idx_documents_updated_at").on(table.updatedAt),
    parentIdIdx: index("idx_documents_parent_id").on(table.parentId),
  }),
);

export type ReasonDocument = typeof documents.$inferSelect;

// Public, admin-curated evidence packs. A row is either a folder or an
// imported file; `parentId` preserves the directory structure in an uploaded
// zip. Content is stored inline rather than in a storage bucket so selecting
// a public file can open it directly in the editor without a signed-in
// account: an uploaded DOCX is converted to Debate Editor's native `.cmir`
// (gzipped JSON, base64-encoded to fit this text column), which `format`
// records. Rows imported before that carry card HTML and say so.
export const topicStarterItems = sqliteTable(
  "topic_starter_items",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    title: text("title").notNull(),
    content: text("content").notNull().default(""),
    format: text("format").notNull().default("html"),
    parentId: integer("parent_id"),
    isFolder: integer("is_folder", { mode: "boolean" }).notNull().default(false),
    tags: text("tags").notNull().default("[]"),
    published: integer("published", { mode: "boolean" }).notNull().default(true),
    /** The competition year a starter belongs to (e.g. 2026), so the library
     *  can be browsed by season. Null for rows that carry no year — older
     *  imports and folders used as grouping nodes. */
    year: integer("year"),
    /** The resolution the row is filed under — a topic code such as `vcx27`
     *  or `lda27` (format, year and topic in one). Each code has its own
     *  tree in Debate Editor. Null inherits the parent folder's; a row with
     *  no coded ancestor belongs to the default topic
     *  (`@debate-ai/reason-docs/lib/topic-starters/topic-scope`). Added on
     *  first use by `ensureTopicStarterColumns`. */
    topicCode: text("topic_code"),
    /** Who wrote the file — the `.docx`'s own author when it records one,
     *  else whoever imported or submitted it. Null for rows imported before
     *  the column existed. */
    author: text("author"),
    // Size stats for the file — quotes (evidence cards), blocks, estimated
    // pages and characters of text — counted from `content` on every save
    // (`@debate-ai/reason-docs/lib/file-stats/file-stats`). Null until
    // counted; older rows are filled by the admin "Count file stats" button
    // and the daily cron (`lib/file-stats/backfill.ts`). Added on first use
    // by `ensureTableColumns`.
    quoteCount: integer("quote_count"),
    blockCount: integer("block_count"),
    pageCount: integer("page_count"),
    charCount: integer("char_count"),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
  },
  (table) => ({
    parentIdIdx: index("idx_topic_starter_items_parent_id").on(table.parentId),
    publishedIdx: index("idx_topic_starter_items_published").on(table.published),
    yearIdx: index("idx_topic_starter_items_year").on(table.year),
  }),
);

export type TopicStarterItem = typeof topicStarterItems.$inferSelect;

// Edits to the public Topic Starters catalogue waiting on a moderator: a
// non-staff reader's move, rename, delete, new folder, file submission or
// AI reorganization from the docs sidebar. `change` is the JSON
// `TopicStarterChange` (@debate-ai/webview/lib/topic-starters/changes), applied
// verbatim on approval. lib/topic-starters/changes.ts creates this table on
// first use (CREATE TABLE IF NOT EXISTS), since the app ships no migrations.
export const topicStarterChanges = sqliteTable(
  "topic_starter_changes",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    kind: text("kind").notNull(),
    change: text("change").notNull(),
    summary: text("summary").notNull().default(""),
    // "pending" | "approved" | "rejected"
    status: text("status").notNull().default("pending"),
    userId: text("user_id"),
    userEmail: text("user_email"),
    reviewedBy: text("reviewed_by"),
    error: text("error"),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
    reviewedAt: integer("reviewed_at", { mode: "timestamp" }),
  },
  (table) => ({
    statusIdx: index("idx_topic_starter_changes_status").on(table.status),
  }),
);

export type TopicStarterChangeRecord = typeof topicStarterChanges.$inferSelect;

// Shared, AI-Generated Debate Flow — server-backed live sync transport for
// `debate-round`'s `FlowEdit` records (see packages/round/debate-round/src/flow/shared-flow-sync.ts
// and TODO.md idea #16, follow-up (a)). `boxPath` is a JSON-encoded number
// array (drizzle's sqlite core has no native array column type). Rows are
// upserted by their caller-assigned `id` so re-pushing the same edit is a
// no-op rather than a duplicate.
export const flowSyncEdits = sqliteTable(
  "flow_sync_edits",
  {
    id: text("id").primaryKey(),
    flowId: integer("flow_id").notNull(),
    boxPath: text("box_path").notNull(),
    authorId: text("author_id").notNull(),
    content: text("content").notNull().default(""),
    timestampMs: integer("timestamp_ms").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    flowIdIdx: index("idx_flow_sync_edits_flow_id").on(table.flowId),
  }),
);

export type FlowSyncEditRow = typeof flowSyncEdits.$inferSelect;

// Shared, AI-Generated Debate Flow — server-backed "who's editing now"
// presence for `debate-round`'s `FlowEdit` collaborators (see
// packages/round/debate-round/src/flow/flow-presence.ts and TODO.md idea #16's
// "Live 'who's editing now' presence indicators alongside the existing
// merge preview" follow-up). One row per (flowId, authorId) pair, upserted
// on every heartbeat so a collaborator re-heartbeating updates their
// existing row rather than accumulating duplicates.
export const flowPresenceHeartbeats = sqliteTable(
  "flow_presence_heartbeats",
  {
    flowId: integer("flow_id").notNull(),
    authorId: text("author_id").notNull(),
    lastSeenAt: integer("last_seen_at").notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    pk: uniqueIndex("idx_flow_presence_heartbeats_flow_author").on(table.flowId, table.authorId),
    flowIdIdx: index("idx_flow_presence_heartbeats_flow_id").on(table.flowId),
  }),
);

export type FlowPresenceHeartbeatRow = typeof flowPresenceHeartbeats.$inferSelect;

// Per-user settings — one row per user, created on first save (see
// /api/settings and /settings). Account-linked app preferences — TODO.md
// idea #17 ("User Settings — account-linked debate preferences"), first
// slice. One row per user, mirroring `debate-round`'s local-only `Settings`
// singleton
// (`packages/round/debate-round/src/state/settings.ts`) so a signed-in user's
// `debateStyle`/`fontSize` choices follow them across devices instead of
// staying stuck in one browser's localStorage. `debateStyle`/`fontSize`
// are nullable — a null column means "use the client default", the same
// semantics as an absent key in the local `Settings` store.
//
// `colorTheme`/`themeMode` (idea #17, follow-up (2)) extend the same row
// with the color-theme/light-dark preference `components/theme/ThemeDropdown.tsx`'s
// `useThemeState` hook previously kept in `localStorage`/a cookie only — also
// nullable, with the same "no saved row/value yet" semantics, validated by
// `debate-round`'s `normalizeThemeSettingsPatch` against its
// `THEME_NAMES`/`THEME_MODES` lists (the same lists `CategoryDock`'s theme
// picker UI uses).
//
// `favoriteTools` (idea #17, follow-up "integrate tools into user
// settings") stores a signed-in user's starred `/tools` entries as a JSON
// array of route paths (e.g. `["/reason-editor","/practice/drills"]`), or null when
// empty — same "no saved value yet" semantics as every other column here.
// Validated by `debate-round`'s `normalizeFavoriteToolsPatch`, which (unlike
// `debateStyle`/`colorTheme`) can only check shape, not membership in the
// real tool catalog — that catalog is app-specific (`app/tools/
// tool-groups.tsx`), not something the shared package knows about.
// `recentTools` mirrors `favoriteTools` above — the last few `/tools` hrefs a
// user opened (via the app-wide command palette), most-recent-first, JSON
// array or null when empty. Closes command-palette.mdx's "recents don't
// follow a signed-in user across devices" gap: `lib/recentTools.ts` already
// owned this list as a localStorage-only convenience, so it keeps owning the
// validation/serialization here too rather than moving that into
// `debate-round`, matching `editorPreferences`'s "app-specific field, not a
// package one" precedent below. Applied via a single `recordRecentTool` op
// (append-to-front, dedupe, cap) resolved against the row's current value,
// the same lost-update fix `favoriteTools`' add/remove ops already use,
// rather than a client-computed whole-list replace.
// The QwkSearch account a user linked through "Sign in with QwkSearch"
// (packages/research/debate-qwksearch/src/lib/connect.ts): JSON-serialized `QwkSearchConnection` — API key,
// profile and plan. The embedded research workspace sends the key with every
// qwksearch.com API call so chats run as that account. A table of its own
// rather than a `user_settings` column: Drizzle names every column in an
// insert, so a new column there breaks every other writer of that table on a
// database that hasn't gained it yet. lib/qwksearch/store.ts creates this
// table on first use (CREATE TABLE IF NOT EXISTS), since the app ships no
// migrations folder.
export const qwksearchConnection = sqliteTable("qwksearch_connection", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  connection: text("connection").notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
});

export const userSettings = sqliteTable("user_settings", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  debateStyle: integer("debate_style"),
  fontSize: integer("font_size"),
  colorTheme: text("color_theme"),
  themeMode: text("theme_mode"),
  favoriteTools: text("favorite_tools"),
  recentTools: text("recent_tools"),
  // JSON-serialized map of Debate Editor-setting keys (e.g.
  // `displayColors`, `bodyFont`, `reduceMotion`, `smartQuotes`) to their
  // current values, for every category /settings hosts — that page is the
  // editor's settings surface (see lib/editor-preferences.ts's
  // EDITOR_PREFERENCE_KEYS, which is both the allow-list and the read-back
  // filter, and packages/research/debate-editor/src/editor/settings.ts) so a
  // signed-in user's choices follow them across devices instead of staying
  // in that browser's localStorage. Credentials are never among them: an API
  // key or relay token stays in the browser that holds it. Null/absent means
  // "use the client default", same semantics as every other nullable column
  // here.
  editorPreferences: text("editor_preferences"),
  // JSON-serialized subset of the ebb flow editor's display and keymap
  // settings (see packages/round/debate-flow/src/lib/config/accountSettings.ts,
  // which is both the validator and the read-back filter). Device-specific
  // values (flowsDir, collab identity, contacts, panel layout) never sync.
  // Null/absent means "use the client default", like every other nullable
  // column here.
  flowEditorSettings: text("flow_editor_settings"),
  // Flow auto-save mode: "off" | "saved" | "all" (see
  // packages/round/debate-round/src/state/flowAutoSaveSettings.ts). Null means the
  // client default ("saved").
  flowAutoSave: text("flow_auto_save"),
  // App-wide font family choice (a `FONT_OPTIONS` value, see
  // packages/round/debate-round/src/state/fontSettings.ts). Null means none chosen on
  // any device yet, so each device keeps its own local font.
  fontFamily: text("font_family"),
  // JSON-serialized arrays of News Stream item ids the signed-in user has
  // read/liked (see packages/debate-card-search/src/lib/news-stream-sync.ts
  // and TODO.md's Product Feature Idea "Community-Rated Summaries" /
  // packages/platform/debate-help-docs/content/docs/internals/news-stream.mdx's "Read/like state is per-browser" Known
  // gap). Null/absent means "nothing synced yet" — same semantics as every
  // other nullable column here; the client's own localStorage state is
  // still the source of truth for a signed-out browser and is merged
  // (union, not replaced) with these on sign-in rather than overwritten.
  newsRead: text("news_read"),
  newsLiked: text("news_liked"),
  // JSON-serialized array of `{ name, wordLimit }` custom word-limit
  // presets (see packages/round/debate-round/src/state/wordLimitPresets.ts and
  // TODO.md idea #2's "a per-style word-limit preset manager (add/edit/
  // remove custom limits instead of only the built-in registry)"
  // follow-up), checked ahead of @debate-ai/timer's hardcoded `wordCountStyles`
  // registry by `resolveSpeechWordLimit`. Null/absent means "no custom
  // presets saved yet", same semantics as every other nullable column here.
  wordLimitPresets: text("word_limit_presets"),
  // JSON-serialized array of `{ name, filter }` named Outline filter
  // presets (see packages/round/debate-round/src/state/outlineFilterPresets.ts
  // and TODO.md idea #10's "Save and reuse named filter presets instead of
  // re-picking filters each visit" follow-up). Null/absent means "no
  // presets saved yet", same semantics as every other nullable column here.
  outlineFilterPresets: text("outline_filter_presets"),
  // JSON-serialized array of `{ name, tags }` named Argument Library
  // collections (see
  // packages/debate-card-search/src/lib/argument-library-collections.ts and
  // TODO.md's "📚 Common Argument Library" bullet's "saved custom
  // collections per user" follow-up). Null/absent means "no collections
  // saved yet", same semantics as every other nullable column here.
  savedArgumentCollections: text("saved_argument_collections"),
  // JSON-serialized `{ targetCompletedTaskCount, topic?, targetDate? }`
  // personal research-progress goal (see
  // packages/debate-card-search/src/lib/research-progress-goal-sync.ts and
  // TODO.md's "📈 Research Progress Tracking" bullet's "account-syncing the
  // goal across devices" follow-up). `contributorId` isn't stored here —
  // this row already scopes it to one signed-in user. Null/absent means "no
  // goal set", same semantics as every other nullable column here.
  researchProgressGoal: text("research_progress_goal"),
  // JSON-serialized `{ lapseReminderEnabled, freezeDayKeys }` personal
  // quest-streak preferences (see
  // packages/community/debate-contributor-progress/src/lib/quest-streak-sync.ts and
  // TODO.md's "🎮 Gamified Quests" bullet's "account-syncing reminder
  // opt-ins/streak freezes across devices" follow-up). `contributorId`
  // isn't stored here — this row already scopes it to one signed-in user.
  // Null/absent means "nothing synced yet", same semantics as every other
  // nullable column here.
  questStreakSync: text("quest_streak_sync"),
  // JSON-serialized `QualificationPointsTable` override (see
  // packages/rankings/debate-rankings/src/state/qualificationPointsTable.ts and
  // packages/platform/debate-help-docs/content/docs/features/team-collaboration#team-rankings.mdx's "Standings data... is stored in
  // localStorage only" Known gap) and `QualificationCutoffSettings` (see
  // packages/rankings/debate-rankings/src/state/qualificationCutoff.ts, same gap) —
  // the Standings tab's custom point weights and qualification cutoff, kept
  // as two nullable columns rather than folded into one blob since a team
  // can configure either independently. Null/absent means "no custom value
  // saved yet, use the local default", same semantics as every other
  // nullable column here. The logged/imported tournament results
  // themselves are not settings — those sync through the separate
  // `saved_tournament_results` table below, one row per result.
  qualificationPointsTable: text("qualification_points_table"),
  qualificationCutoff: text("qualification_cutoff"),
  // JSON-serialized `BrainstormSessionTimerState` (see
  // packages/community/debate-team-collaboration/src/lib/brainstorm-session-timer.ts
  // and packages/platform/debate-help-docs/content/docs/features/brainstorm-board.mdx's
  // "The session timer is localStorage-only, not account-synced" Known gap).
  // A whole-value replace on every start/pause/reset/duration change, like
  // `researchProgressGoal` above, rather than op-based — a session timer has
  // at most one moderator driving it at a time, so the two-tabs-race the
  // op-based fields exist for doesn't apply here. Null/absent means "no
  // synced timer yet", same semantics as every other nullable column here.
  brainstormSessionTimer: text("brainstorm_session_timer"),
  // Practice vs AI's gamification score and JSON-serialized array of earned
  // badge ids (see packages/practice/debate-round-practice-ai/src/backend/gamification.ts
  // and packages/platform/debate-help-docs/content/docs/internals/practice-vs-ai.mdx).
  // Read/written by apps/debate-ai.com/lib/practice-vs-ai/store.ts's
  // `getGamificationProfile`/`applyGamificationAward`, not through the
  // generic `/api/settings` PUT — these are server-computed round results,
  // not a user preference. Null/zero means "no round scored yet", same
  // semantics as every other nullable column here.
  practiceVsAiScore: integer("practice_vs_ai_score"),
  practiceVsAiBadges: text("practice_vs_ai_badges"),
  // The UTC calendar day ("YYYY-MM-DD") of the most recent scored round and
  // the day-over-day streak as of that round, the dated activity log the
  // comment above used to say this table didn't have. Advanced by
  // `advanceDailyStreak` (gamification.ts) in `applyGamificationAward`: a
  // second round the same day doesn't move it, the day after extends it,
  // anything else (first round, or a missed day) restarts it at 1. Null
  // means "never played", same semantics as every other nullable column
  // here.
  practiceVsAiLastPlayedDayKey: text("practice_vs_ai_last_played_day_key"),
  practiceVsAiCurrentStreak: integer("practice_vs_ai_current_streak"),
  // JSON-serialized `MyTeamProfile` (`{ school, email1, email2 }`) — the
  // Create Round dialog's "My Team" quick-fill profile (see
  // packages/round/debate-round/src/state/myTeamProfile.ts and
  // dialogs/CreateRoundDialog/TeamSection.tsx), previously localStorage-only
  // per that file's own header comment. A whole-value replace on every
  // profile save, like `researchProgressGoal` above, rather than op-based —
  // one visitor edits their own profile at a time. Null/absent means "no
  // synced profile yet", same semantics as every other nullable column here;
  // the local `myTeamProfile.ts` localStorage value stays the source of
  // truth for a signed-out browser.
  myTeamProfile: text("my_team_profile"),
  // JSON-serialized `MyRankedTeams` (`{ role, partner, teams: { <division>:
  // teamSlug } }`) — Settings → Debate Account → My team, the ranked team the viewer debates
  // on, coaches or assists per division, which the matchup simulator
  // pre-fills (packages/rankings/debate-rankings/src/leaderboard/my-ranked-teams). Whole-value
  // replace, like `myTeamProfile` above.
  myRankedTeams: text("my_ranked_teams"),
  // The Tabroom/tournament entry name this account is registered under
  // (Settings → Debate Account → Pairing invites). Null/blank means the
  // pairing watcher does nothing for this user. Nullable so
  // `ensureTableColumns` can add it to a live D1.
  registeredTeamName: text("registered_team_name"),
  // When the first-sign-in welcome dialog (`@debate-ai/webview`'s
  // `FirstLoginWelcomeProvider`) was shown and dismissed, or null when the
  // account has never seen it. Read and written only by
  // `/api/settings/welcome`, so the dialog shows once per account rather
  // than once per browser. Nullable, so `ensureTableColumns` can add it to
  // the live D1 table without a migration.
  welcomeDismissedAt: integer("welcome_dismissed_at", { mode: "timestamp" }),
  // JSON-serialized `RecordingPrivacy` — Settings → Privacy's recording
  // release: whether published recordings are allowed at all, audio only or
  // audio and video, and how the user is credited (anonymous, a username, or
  // the real name in full or as first name plus initial). Validated and read
  // back by `@debate-ai/webview/lib/privacy/recording-release`, through
  // `/api/settings/privacy`. Null means the defaults: nothing published.
  recordingPrivacy: text("recording_privacy"),
  // Settings → Notifications: whether the account opted into OS/browser push
  // (Tauri notification plugin in the native wrapper, Notification API on
  // web). 1 = enabled, 0 = declined/off, null = never asked. Email opt-out
  // is keyed by address in `email_unsubscribes`, not here.
  pushNotificationsEnabled: integer("push_notifications_enabled"),
  // JSON of the per-category Notices / Emails switches turned off in Settings →
  // Notifications (`@debate-ai/webview/lib/notifications/preferences`). Null or
  // a missing category means both on. Read by the notifications feed and by
  // every email sender before it mails a user.
  notificationPreferences: text("notification_preferences"),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`),
  updatedAt: integer("updated_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`),
});

export type UserSettingsRow = typeof userSettings.$inferSelect;

// Addresses that opted out of every Debate AI email (footer Unsubscribe /
// Settings → Notifications). Keyed by normalized email so a link in the mail
// works without a session. Created on first use by `lib/emails/unsubscribe.ts`.
export const emailUnsubscribes = sqliteTable("email_unsubscribes", {
  email: text("email").primaryKey(),
  unsubscribedAt: integer("unsubscribed_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`),
  /** How they opted out: `"link"` (footer token) or `"settings"`. */
  source: text("source").notNull().default("link"),
});

export type EmailUnsubscribeRow = typeof emailUnsubscribes.$inferSelect;

// Settings → Privacy's "request deletion" form: a signed-in user asks for all
// of their data, or the parts they name, to be deleted, with a free-text box
// of suggested deletions. Admins work the queue; `status` moves from
// "pending" to "done" or "declined". Created on first use by
// `lib/privacy/store.ts` (there are no tracked migrations).
export const dataDeletionRequests = sqliteTable("data_deletion_requests", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  // "all" | "part"
  scope: text("scope").notNull(),
  // JSON array of `DELETION_CATEGORIES` ids; empty for "all".
  categories: text("categories").notNull().default("[]"),
  details: text("details").notNull().default(""),
  status: text("status").notNull().default("pending"),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`),
});

// Account-linked flow cloud save — TODO.md idea #17 ("User Settings —
// account-linked debate preferences"), follow-up (3): `debate-round`'s
// `useFlowStore` keeps its `flows`/`rounds` in `localStorage` only (see
// `packages/round/debate-round/src/state/store.ts`), so a signed-in user's flows
// don't follow them to another device. This is the "flows" half of that
// follow-up (rounds are not migrated by this slice — see TODO.md). One row
// per saved flow per user, keyed by the local `Flow.id` (a
// `Date.now()`-based number assigned client-side) via the
// `(user_id, client_id)` unique index below, so re-saving the same flow
// upserts instead of duplicating. `data` holds the whole `Flow` object
// (recursive `Box` tree plus `speechDocs`/`sharedSpeeches`) JSON-stringified
// — mirrors `documents.content`'s blob-column approach rather than
// normalizing the tree into rows, since a `Flow` is read/written as one
// unit everywhere it's used. `label` is a short display string derived
// server-side from `Flow.content` at save time, so listing saved flows
// (`GET /api/flows`) doesn't need to parse every row's full `data` blob.
export const savedFlows = sqliteTable(
  "saved_flows",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    clientId: integer("client_id").notNull(),
    label: text("label").notNull().default(""),
    data: text("data").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    userIdIdx: index("idx_saved_flows_user_id").on(table.userId),
    userClientIdx: uniqueIndex("idx_saved_flows_user_client").on(table.userId, table.clientId),
  }),
);

export type SavedFlowRow = typeof savedFlows.$inferSelect;

// Account-linked round cloud save — TODO.md idea #17, follow-up (3)/(b):
// "migrate rounds themselves (the tournament/debaters/judges wrapper)... needs
// its own schema design for how a saved round should reference its saved
// flows." A `Round` only ever references its flows indirectly via
// `flowIds: number[]` — the local `Flow.id`s in `useFlowStore`'s `flows`
// array — so a saved round's `data` blob keeps that same indirection rather
// than embedding the flows themselves: loading a saved round resolves each
// `flowIds` entry against the user's already-saved flows (`saved_flows`),
// the same way the local `Round`/`Flow` stores are cross-referenced today.
// This mirrors `savedFlows` above one row per (user, round), unique on
// `(user_id, client_id)` so re-saving an edited round upserts rather than
// duplicates, cascade-deleted with the account.
export const savedRounds = sqliteTable(
  "saved_rounds",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    clientId: integer("client_id").notNull(),
    label: text("label").notNull().default(""),
    data: text("data").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    userIdIdx: index("idx_saved_rounds_user_id").on(table.userId),
    userClientIdx: uniqueIndex("idx_saved_rounds_user_client").on(table.userId, table.clientId),
  }),
);

export type SavedRoundRow = typeof savedRounds.$inferSelect;

// Account-linked word-count-round history sync — TODO.md idea #2
// ("Word-Count-Only Speech Format"), "account-sync round history itself
// (today `wordCountRounds` is local-storage-only, unlike
// `wordLimitPresets`), so the trend view follows a signed-in user across
// devices instead of staying per-browser" follow-up. One row per (user,
// round) pair, same shape as `savedFlows`/`savedRounds` above, except
// `clientId` is `text` here rather than `integer` — a word-count round is
// keyed by the caller-assigned string `roundId` (e.g. `"round-1"`,
// freely typed into `WordCountRoundsPanel`'s "Round ID" field), not a
// `Date.now()`-based number. `data` holds the whole `WordCountRoundRecord`
// (style key + submitted speeches + its own `createdAt`) JSON-stringified,
// so `GET /api/word-count-rounds` can return every record in one call
// without a second round-trip per row — unlike a `Flow`/`Round`, a
// word-count round's payload is small (a handful of speech texts), so
// there's no need for `savedFlows`/`savedRounds`'s summary-list-then-fetch
// split.
export const savedWordCountRounds = sqliteTable(
  "saved_word_count_rounds",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    clientId: text("client_id").notNull(),
    data: text("data").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    userIdIdx: index("idx_saved_word_count_rounds_user_id").on(table.userId),
    userClientIdx: uniqueIndex("idx_saved_word_count_rounds_user_client").on(table.userId, table.clientId),
  }),
);

export type SavedWordCountRoundRow = typeof savedWordCountRounds.$inferSelect;

// Account-linked tournament-result sync — packages/platform/debate-help-docs/content/docs/features/team-collaboration#team-rankings.mdx's
// "Standings data (logged/imported tournament results, the custom points
// table, and the qualification cutoff) is stored in localStorage only... it
// doesn't yet follow a signed-in user across devices" Known gap. A team logs
// or bulk-imports many results, so — like `savedWordCountRounds` above —
// this is one row per (user, result) pair rather than one row per user;
// unlike that table, results are create/delete only (a logged result is
// never edited in place, only removed), so there is no update-conflict
// concern to resolve on merge. `clientId` holds the result's own
// caller-generated `TournamentResultRecord.id` (unique per user, for
// idempotent upsert-by-id). `data` holds the whole record JSON-stringified,
// mirroring `savedWordCountRounds.data` — a result's payload is a handful of
// short fields, so `GET /api/tournament-results` returns every record in one
// call, no separate summary/label split.
export const savedTournamentResults = sqliteTable(
  "saved_tournament_results",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    clientId: text("client_id").notNull(),
    data: text("data").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    userIdIdx: index("idx_saved_tournament_results_user_id").on(table.userId),
    userClientIdx: uniqueIndex("idx_saved_tournament_results_user_client").on(table.userId, table.clientId),
  }),
);

export type SavedTournamentResultRow = typeof savedTournamentResults.$inferSelect;

// Account-linked judge-decision-history sync — TODO.md idea #5 ("AI Judge
// Decision Modes"), "(b) a decision history log per round instead of only
// the latest result" follow-up. Unlike `savedFlows`/`savedRounds`/
// `savedWordCountRounds` above (one row per (user, round), upserted), a
// round's judge decisions form a growing append-only log — many rows can
// share the same `roundId`, so `clientId` here holds the decision's own
// generated `JudgeDecisionRecord.id` (unique per user, for idempotent
// upsert-by-id) rather than the round id itself. `roundId` is a plain
// (non-unique) indexed column so `GET /api/judge-decisions` and the merge
// hook can still resolve/group a round's full history. `data` holds the
// whole `JudgeDecisionRecord` JSON-stringified, same small-payload
// full-record-in-list-response shape as `savedWordCountRounds`.
export const savedJudgeDecisions = sqliteTable(
  "saved_judge_decisions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    clientId: text("client_id").notNull(),
    roundId: text("round_id").notNull(),
    data: text("data").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    userIdIdx: index("idx_saved_judge_decisions_user_id").on(table.userId),
    userClientIdx: uniqueIndex("idx_saved_judge_decisions_user_client").on(table.userId, table.clientId),
    roundIdIdx: index("idx_saved_judge_decisions_round_id").on(table.roundId),
  }),
);

export type SavedJudgeDecisionRow = typeof savedJudgeDecisions.$inferSelect;

// Account-linked Speech Documents send-log sync — closes the standing "docs"
// gap in the flow-tools-menu and user-settings feature docs: Debate Editor's
// speech-send history (`packages/research/debate-editor/src/editor/
// speech-send-log.ts`, rendered by `/speech-documents`) was IndexedDB-only,
// unlike flows/rounds/word-count-rounds/judge-decisions above, which all
// already follow a signed-in user across devices. Same one-row-per-entry,
// upsert-by-caller-id shape as `savedJudgeDecisions` — a `SpeechSendLogEntry`
// is generated once and never edited afterward, so `clientId` (the entry's
// own generated `id`) is enough to dedupe a re-push.
export const savedSpeechSendLog = sqliteTable(
  "saved_speech_send_log",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    clientId: text("client_id").notNull(),
    data: text("data").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    userIdIdx: index("idx_saved_speech_send_log_user_id").on(table.userId),
    userClientIdx: uniqueIndex("idx_saved_speech_send_log_user_client").on(table.userId, table.clientId),
  }),
);

export type SavedSpeechSendLogRow = typeof savedSpeechSendLog.$inferSelect;

// Account-linked Quick Cards library sync — closes the same standing "docs"
// gap as `savedSpeechSendLog` above: the Quick Cards reusable-snippet library
// (`packages/research/debate-editor/src/editor/quick-cards-store.ts`, IndexedDB on
// web) was device-local only, unlike Debate Editor's own documents
// (`documents` above), which are already per-user D1 rows. Same
// one-row-per-card, upsert-by-caller-id shape as `savedSpeechSendLog` — a
// `QuickCard` is looked up/edited by its own `id` (not appended to a growing
// log), so `clientId` holds that id and `GET /api/quick-cards` returns every
// synced card in full for `quickCardsStore`'s merge-on-init.
export const savedQuickCards = sqliteTable(
  "saved_quick_cards",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    clientId: text("client_id").notNull(),
    data: text("data").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    userIdIdx: index("idx_saved_quick_cards_user_id").on(table.userId),
    userClientIdx: uniqueIndex("idx_saved_quick_cards_user_client").on(table.userId, table.clientId),
  }),
);

export type SavedQuickCardRow = typeof savedQuickCards.$inferSelect;

// Account-linked Learn flashcard sync — the standing follow-up TODO.md has
// flagged across several runs: Debate Editor's "Learn" spaced-repetition store
// (`packages/research/debate-editor/src/editor/learn-store.ts`) was entirely
// device-local. That store keeps 8 sub-collections (cards, schedules,
// anchors, AI threads, notes, review log, decks, doc registry) merged in
// one localStorage/IndexedDB blob, which doesn't fit this table's
// one-row-per-record shape — so, deliberately, only `cards` (a card's
// portable CONTENT: `id`/`type`/`front`/`back`) is synced here, same split
// `savedQuickCards` above draws between a snippet's definition and any
// per-user state. A restored card starts with no schedule pressure on
// whichever device adopts it — already how `upsertCard` and the manage
// GUI's own JSON export/import treat a card with no carried schedule.
// Same one-row-per-card, upsert-by-caller-id shape as `savedQuickCards`:
// `clientId` holds the card's own `id`, and `GET /api/learn-cards` returns
// every synced card in full for `learn-cards-sync.ts`'s merge-on-init.
export const savedLearnCards = sqliteTable(
  "saved_learn_cards",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    clientId: text("client_id").notNull(),
    data: text("data").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    userIdIdx: index("idx_saved_learn_cards_user_id").on(table.userId),
    userClientIdx: uniqueIndex("idx_saved_learn_cards_user_client").on(table.userId, table.clientId),
  }),
);

export type SavedLearnCardRow = typeof savedLearnCards.$inferSelect;

// Account-linked Learn custom-deck sync — the same standing follow-up
// TODO.md has flagged across several runs, picking up the next of the 8
// sub-collections in `learn-store.ts`'s shared blob: custom decks
// (`CustomDeck`: `deckId`/`name`/`cardIds`/`createdAt`). Same
// one-row-per-deck, upsert-by-caller-id shape as `savedLearnCards` above:
// `clientId` holds the deck's own `deckId`, and `GET /api/learn-decks`
// returns every synced deck in full for `learn-decks-sync.ts`'s
// merge-on-init. Schedules/anchors/AI threads/notes/doc registry remain
// local-only, same reasoning as `savedLearnCards`'s comment; the review
// log gets its own table below (`savedLearnReviewLog`).
export const savedLearnDecks = sqliteTable(
  "saved_learn_decks",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    clientId: text("client_id").notNull(),
    data: text("data").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    userIdIdx: index("idx_saved_learn_decks_user_id").on(table.userId),
    userClientIdx: uniqueIndex("idx_saved_learn_decks_user_client").on(table.userId, table.clientId),
  }),
);

export type SavedLearnDeckRow = typeof savedLearnDecks.$inferSelect;

// Account-linked Learn review-log sync — the next of the 8 sub-collections
// in `learn-store.ts`'s shared blob after cards and decks: the grading
// history (`ReviewLogEntry`: `cardId`/`at`/`grade`/`intervalBefore`/
// `intervalAfter`) `grade()` appends to on every review. An entry has no
// id of its own — `clientId` holds `reviewLogEntryId(entry)`
// (`cardId:at`; `at` is a millisecond-precision ISO timestamp, already
// unique per card) rather than reshaping the type. Same one-row-per-entry,
// upsert-by-caller-id shape as `savedLearnCards`/`savedLearnDecks`:
// `GET /api/learn-review-log` returns every synced entry in full for
// `learn-review-log-sync.ts`'s merge-on-init. Purely informational — an
// adopted entry is never replayed into `schedules`, which stays local-only
// and per-device.
export const savedLearnReviewLog = sqliteTable(
  "saved_learn_review_log",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    clientId: text("client_id").notNull(),
    data: text("data").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    userIdIdx: index("idx_saved_learn_review_log_user_id").on(table.userId),
    userClientIdx: uniqueIndex("idx_saved_learn_review_log_user_client").on(
      table.userId,
      table.clientId,
    ),
  }),
);

export type SavedLearnReviewLogRow = typeof savedLearnReviewLog.$inferSelect;

// Account-linked counsel-panel-assessment-history sync — TODO.md idea #4
// ("AI Response-Outcome Charts"), "a timeline of past AI counsel-panel
// assessments for a round, not just the latest" follow-up. Same
// append-only-log shape as `savedJudgeDecisions` above (many rows can share
// a `roundId`), so `clientId` here holds the assessment's own generated
// `CounselPanelAssessmentRecord.id` (unique per user, for idempotent
// upsert-by-id) rather than the round id itself. `roundId` is a plain
// (non-unique) indexed column so `GET /api/counsel-panel-assessments` and
// the merge hook can still resolve/group a round's full history. `data`
// holds the whole `CounselPanelAssessmentRecord` JSON-stringified.
export const savedCounselPanelAssessments = sqliteTable(
  "saved_counsel_panel_assessments",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    clientId: text("client_id").notNull(),
    roundId: text("round_id").notNull(),
    data: text("data").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    userIdIdx: index("idx_saved_counsel_panel_assessments_user_id").on(table.userId),
    userClientIdx: uniqueIndex("idx_saved_counsel_panel_assessments_user_client").on(
      table.userId,
      table.clientId,
    ),
    roundIdIdx: index("idx_saved_counsel_panel_assessments_round_id").on(table.roundId),
  }),
);

export type SavedCounselPanelAssessmentRow = typeof savedCounselPanelAssessments.$inferSelect;

// Account-linked round-pairing sync — TODO.md idea #12 ("Pre-Round
// Intelligence Panel"), "A manual pairing/room-assignment entry form as the
// practical stand-in" follow-up (real Tabroom pairings data stays blocked
// behind a login wall — see the "Confirmed blocker" note). One row per
// (user, round) pair, keyed by the caller-typed `RoundPairingRecord.roundId`
// — a pairing is looked up/edited by round, not appended to a growing log —
// same shape as `savedWordCountRounds` above.
export const savedRoundPairings = sqliteTable(
  "saved_round_pairings",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    clientId: text("client_id").notNull(),
    data: text("data").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    userIdIdx: index("idx_saved_round_pairings_user_id").on(table.userId),
    userClientIdx: uniqueIndex("idx_saved_round_pairings_user_client").on(table.userId, table.clientId),
  }),
);

export type SavedRoundPairingRow = typeof savedRoundPairings.$inferSelect;

// Account-linked coach-material sync — TODO.md idea #8
// ("Video-Lecture-Training Coach AI")'s "Account sync for coach materials
// (and their version history)" follow-up. One row per (user, material) pair,
// keyed by the caller-typed `CoachMaterial.id` — a material is looked
// up/edited by its own id, not appended to a growing log — same shape as
// `savedRoundPairings` above.
export const savedCoachMaterials = sqliteTable(
  "saved_coach_materials",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    clientId: text("client_id").notNull(),
    data: text("data").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    userIdIdx: index("idx_saved_coach_materials_user_id").on(table.userId),
    userClientIdx: uniqueIndex("idx_saved_coach_materials_user_client").on(table.userId, table.clientId),
  }),
);

export type SavedCoachMaterialRow = typeof savedCoachMaterials.$inferSelect;

// Account-linked coach-material version-history sync — the same TODO.md
// idea #8 follow-up as `savedCoachMaterials` above, applied to
// `state/coachMaterialVersions.ts`'s snapshots. Same append-only-log shape
// as `savedJudgeDecisions`/`savedCounselPanelAssessments` above (many rows
// can share a `materialId`), so `clientId` here holds the version's own
// generated `CoachMaterialVersion.id` rather than the material id itself.
// `materialId` is a plain (non-unique) indexed column so the merge hook and
// a material-delete cascade can still resolve/remove that material's full
// version history.
export const savedCoachMaterialVersions = sqliteTable(
  "saved_coach_material_versions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    clientId: text("client_id").notNull(),
    materialId: text("material_id").notNull(),
    data: text("data").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    userIdIdx: index("idx_saved_coach_material_versions_user_id").on(table.userId),
    userClientIdx: uniqueIndex("idx_saved_coach_material_versions_user_client").on(
      table.userId,
      table.clientId,
    ),
    materialIdIdx: index("idx_saved_coach_material_versions_material_id").on(table.materialId),
  }),
);

export type SavedCoachMaterialVersionRow = typeof savedCoachMaterialVersions.$inferSelect;

// Account-linked Daily Best Card comment-thread sync — the "🕵️ Daily Best
// Card Challenge" bullet's "a comment thread on each day's winner"
// follow-up under Research Crowdsourcing Organizer Features in TODO.md.
// Same append-only-log shape as `savedJudgeDecisions`/
// `savedCoachMaterialVersions` above (many rows can share a `dayKey`), so
// `clientId` here holds the comment's own generated
// `DailyBestCardComment.id`. `dayKey` is a plain (non-unique) indexed
// column so `GET /api/daily-best-card-comments` and the merge hook can
// still resolve/group a day's full thread.
export const savedDailyBestCardComments = sqliteTable(
  "saved_daily_best_card_comments",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    clientId: text("client_id").notNull(),
    dayKey: text("day_key").notNull(),
    data: text("data").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    userIdIdx: index("idx_saved_daily_best_card_comments_user_id").on(table.userId),
    userClientIdx: uniqueIndex("idx_saved_daily_best_card_comments_user_client").on(
      table.userId,
      table.clientId,
    ),
    dayKeyIdx: index("idx_saved_daily_best_card_comments_day_key").on(table.dayKey),
  }),
);

export type SavedDailyBestCardCommentRow = typeof savedDailyBestCardComments.$inferSelect;

// Account-linked strategy-recommendation-history sync — the "🧭
// Scout-to-Strategy Workflow" bullet's "a history log of past strategy
// recommendations per matchup" follow-up under Research Crowdsourcing
// Organizer Features in TODO.md. Same append-only-log shape as
// `savedJudgeDecisions`/`savedCounselPanelAssessments` above (many rows can
// share a `matchupId`), so `clientId` here holds the recommendation's own
// generated `StrategyRecommendationRecord.id`. `matchupId` is a plain
// (non-unique) indexed column so `GET /api/strategy-recommendations` and the
// merge hook can still resolve/group a matchup's full history.
export const savedStrategyRecommendations = sqliteTable(
  "saved_strategy_recommendations",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    clientId: text("client_id").notNull(),
    matchupId: text("matchup_id").notNull(),
    data: text("data").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    userIdIdx: index("idx_saved_strategy_recommendations_user_id").on(table.userId),
    userClientIdx: uniqueIndex("idx_saved_strategy_recommendations_user_client").on(
      table.userId,
      table.clientId,
    ),
    matchupIdIdx: index("idx_saved_strategy_recommendations_matchup_id").on(table.matchupId),
  }),
);

export type SavedStrategyRecommendationRow = typeof savedStrategyRecommendations.$inferSelect;

// Debate round videos ingested from the subscribed YouTube channels (see
// packages/videos/debate-videos-admin/src/sync/youtube/channel-config.ts). Populated by the
// admin resync action (lib/youtube/resync-rounds.ts) so the admin page can
// page through them from SQL instead of re-hitting the YouTube API.
export const youtubeRoundVideos = sqliteTable(
  "youtube_round_videos",
  {
    id: text("id").primaryKey(), // YouTube video id
    title: text("title").notNull(),
    publishedAt: text("published_at").notNull(), // ISO date (YYYY-MM-DD), sorts lexically
    channel: text("channel").notNull(),
    views: integer("views").notNull().default(0),
    description: text("description").notNull().default(""),
    // Nullable so the same queue can hold lectures: a round keeps its numeric
    // style, a lecture is null and carries a `category` label instead.
    style: integer("style"), // 1=Policy, 2=PF, 3=LD, 4=College, 5=WSD, 6=ACC, 7=Misc, 8=Parli, 9=Congress
    category: text("category"), // lecture category label, null for rounds
    tournament: text("tournament"),
    roundLevel: text("round_level"),
    aff: text("aff"),
    neg: text("neg"),
    winner: integer("winner", { mode: "boolean" }),
    judgeDecision: text("judge_decision"),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    publishedAtIdx: index("idx_youtube_round_videos_published_at").on(table.publishedAt),
    channelIdx: index("idx_youtube_round_videos_channel").on(table.channel),
    styleIdx: index("idx_youtube_round_videos_style").on(table.style),
  }),
);

export type YoutubeRoundVideo = typeof youtubeRoundVideos.$inferSelect;

// Explicit admin removals are retained so a later YouTube resync does not
// silently make an unavailable video public again.
export const youtubeVideoExclusions = sqliteTable(
  "youtube_video_exclusions",
  {
    videoId: text("video_id").primaryKey(),
    deletedBy: text("deleted_by"),
    deletedAt: integer("deleted_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    deletedAtIdx: index("idx_youtube_video_exclusions_deleted_at").on(table.deletedAt),
  }),
);

export type YoutubeVideoExclusion = typeof youtubeVideoExclusions.$inferSelect;

// One row per admin-triggered resync, so the admin page can show progress
// and history without re-running the sync to find out what happened.
export const youtubeSyncRuns = sqliteTable(
  "youtube_sync_runs",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    status: text("status").notNull().default("running"), // "running" | "success" | "error"
    triggeredBy: text("triggered_by"), // admin email, when known
    channelsSynced: integer("channels_synced").notNull().default(0),
    videosFetched: integer("videos_fetched").notNull().default(0),
    videosUpserted: integer("videos_upserted").notNull().default(0),
    error: text("error"),
    startedAt: integer("started_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    finishedAt: integer("finished_at", { mode: "timestamp" }),
  },
  (table) => ({
    startedAtIdx: index("idx_youtube_sync_runs_started_at").on(table.startedAt),
  }),
);

export type YoutubeSyncRun = typeof youtubeSyncRuns.$inferSelect;

// The YouTube channels the weekly resync scans. Admin-managed in the
// "YouTube channels" tab of /admin rather than living in
// `packages/videos/debate-videos-admin/src/sync/youtube/channel-config.ts`, so a channel can be
// added, renamed or paused without a code change and a deploy.
//
// `id` is the row's own key; `channelId` is YouTube's channel id and `name` is
// the handle/username the resync hands to the API. `channelId` is nullable and
// filled in on the first successful sync — the
// admin adds a channel by name alone, and the resync resolves the id from
// YouTube rather than trusting an admin to type it. A row with
// `enabled = 0` is skipped by the scan but kept, so pausing a channel is
// reversible and its history survives.
//
// `title` is the channel's display title as YouTube reports it on its videos
// (`snippet.channelTitle`), written back by the resync. Video rows store that
// title, not the handle in `name`, so the admin list matches a channel to its
// videos through it. Nullable and added at runtime by `ensureTableColumns`.
export const youtubeChannels = sqliteTable(
  "youtube_channels",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    channelId: text("channel_id"),
    name: text("name").notNull(),
    title: text("title"),
    enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
    // Newest upload date (YYYY-MM-DD) any scan has seen on the channel, round
    // or not, and when a scan last walked it. Together they decide whether the
    // channel is "defunct" (no upload in a year), which moves it to its own
    // section on /admin and onto the weekly scan instead of the daily one.
    // See lib/youtube/admin-channels.ts.
    lastUploadAt: text("last_upload_at"),
    lastCheckedAt: integer("last_checked_at", { mode: "timestamp" }),
    addedBy: text("added_by"),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    nameIdx: uniqueIndex("idx_youtube_channels_name").on(table.name),
    channelIdIdx: uniqueIndex("idx_youtube_channels_channel_id").on(table.channelId),
  }),
);

export type YoutubeChannel = typeof youtubeChannels.$inferSelect;
export type NewYoutubeChannel = typeof youtubeChannels.$inferInsert;

// On Page Card Reuse Search — server-backed reuse index (see
// packages/debate-card-search/src/lib/shared-evidence-library.ts and TODO.md
// idea #7, follow-up (a)). A small, dedicated index of "this URL has been
// cut" facts (not a full mirror of `EvidenceLibraryEntry`), keyed by the
// caller-assigned entry `id` so re-registering the same entry (e.g. after an
// edit) upserts rather than duplicates. `normalizedUrl` is the
// `normalizeSourceUrl`-normalized form, indexed for the reuse-check lookup.
export const evidenceReuseIndex = sqliteTable(
  "evidence_reuse_index",
  {
    id: text("id").primaryKey(),
    sourceUrl: text("source_url").notNull(),
    normalizedUrl: text("normalized_url").notNull(),
    cite: text("cite").notNull().default(""),
    argBlock: text("arg_block").notNull().default(""),
    topic: text("topic").notNull().default(""),
    contributorId: text("contributor_id").notNull().default(""),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    normalizedUrlIdx: index("idx_evidence_reuse_index_normalized_url").on(table.normalizedUrl),
  }),
);

export type EvidenceReuseIndexRow = typeof evidenceReuseIndex.$inferSelect;

// On Page Card Reuse Search — team-wide "reuse patterns" dashboard (TODO.md
// idea #7's "a team dashboard of pages flagged as already-cut" follow-up). A
// log of every GET /api/evidence-reuse-check lookup (the web app's "Check
// this page" box, or the browser extension), not just the registered "cut"
// facts `evidenceReuseIndex` above tracks — so a coach can see which pages
// get *checked*, and how often they come back already-cut, across the whole
// team rather than just this one browser's own `reuseCheckHistory.ts` log.
// Append-only (never upserted); `checkedAt` is a plain millisecond
// timestamp stamped server-side, mirroring `flowPresenceHeartbeats.lastSeenAt`
// above rather than a drizzle `{ mode: "timestamp" }` column.
export const reuseCheckLog = sqliteTable(
  "reuse_check_log",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    url: text("url").notNull(),
    normalizedUrl: text("normalized_url").notNull(),
    alreadyCut: integer("already_cut", { mode: "boolean" }).notNull(),
    matchCount: integer("match_count").notNull().default(0),
    source: text("source").notNull().default("web"),
    checkedAt: integer("checked_at").notNull(),
  },
  (table) => ({
    normalizedUrlIdx: index("idx_reuse_check_log_normalized_url").on(table.normalizedUrl),
    alreadyCutIdx: index("idx_reuse_check_log_already_cut").on(table.alreadyCut),
  }),
);

export type ReuseCheckLogRow = typeof reuseCheckLog.$inferSelect;

// URL Detection — stores URLs detected by the browser extension from pages
// users visit. The extension calls POST /api/url-detection with the page URL,
// title, and metadata. This lets admins see what content users are reading
// and potentially turn it into evidence. One row per unique URL per user
// (upserted on re-visit), with visit count and last visited timestamp.
export const detectedUrls = sqliteTable(
  "detected_urls",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    normalizedUrl: text("normalized_url").notNull(),
    title: text("title"),
    favicon: text("favicon"),
    visitCount: integer("visit_count").notNull().default(1),
    lastVisitedAt: integer("last_visited_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    userIdIdx: index("idx_detected_urls_user_id").on(table.userId),
    normalizedUrlIdx: index("idx_detected_urls_normalized_url").on(table.normalizedUrl),
    userUrlIdx: uniqueIndex("idx_detected_urls_user_url").on(table.userId, table.normalizedUrl),
    lastVisitedIdx: index("idx_detected_urls_last_visited").on(table.lastVisitedAt),
  }),
);

export type DetectedUrlRow = typeof detectedUrls.$inferSelect;
export type DetectedUrlInsert = typeof detectedUrls.$inferInsert;

// Video library — the queryable projection of the `data/videos/*.json` assets
// (rounds-policy/pf/ld/college, debate-lectures, debate-top-picks) that the
// YouTube sync writes. `/api/videos` pages over this table instead of shipping
// the whole ~1.1 MB JSON blob on first paint; `.github/scripts/seed-videos.ts` loads
// the JSON into it (local SQLite and Cloudflare D1 share this schema).
//
// `style` is the numeric debate format (1 Policy, 2 PF, 3 LD, 4 College, 5 WSD, 6 ACC, 7 Misc, 8 Parli, 9 Congress) and is
// null for lectures; `category`/`category_key` hold the lecture category label
// and its URL slug and are null for rounds — together they mirror tuple index 6.
// `season_year` is the precomputed competition season (June-to-June, 0 = legacy
// pre-2010) so season filtering is an indexed equality test rather than a scan,
// and `published_ms` is the parsed publish timestamp: a handful of rows carry
// non-ISO date strings ("May 14, 2013"), which would sort wrongly if recency
// ordering used the raw `published_at` text.
//
// Not to be confused with `youtube_round_videos` above: that one is the
// admin resync's landing table, filled straight from the YouTube API for the
// admin page, and holds rounds only. This one backs the public `/api/videos`
// feed and is the projection of the committed JSON assets (rounds, lectures
// and top picks). They are separate pipelines that happen to overlap on
// rounds; consolidating them is a follow-up, not something this table
// assumes.
export const videos = sqliteTable(
  "videos",
  {
    videoId: text("video_id").primaryKey(),
    source: text("source").notNull(),
    title: text("title").notNull().default(""),
    publishedAt: text("published_at").notNull().default(""),
    publishedMs: integer("published_ms").notNull().default(0),
    channel: text("channel").notNull().default(""),
    viewCount: integer("view_count").notNull().default(0),
    description: text("description").notNull().default(""),
    style: integer("style"),
    category: text("category"),
    categoryKey: text("category_key"),
    // The debate format (a `style` value) of a "Demo Debates" lecture, which
    // is what gives its watch page the round experience. Set by an admin;
    // null means "guess it from the title" (`resolveDemoStyle` in
    // `@debate-ai/videos/src/data/demo-style.ts`). Always null for rounds,
    // which carry `style`. Added to existing databases by `ensureTableColumns`.
    demoStyle: integer("demo_style"),
    tournament: text("tournament"),
    roundLevel: text("round_level"),
    affTeam: text("aff_team"),
    negTeam: text("neg_team"),
    /** Aff debaters' last names, lowercased and hyphen-joined (`"gallow-stern"`); null until resolved. */
    affTeamLong: text("aff_team_long"),
    /** The neg team's equivalent of `affTeamLong`. */
    negTeamLong: text("neg_team_long"),
    // The round's standardized title — "2026 Harvard Quarters: Iowa #6
    // Eltyeb & Weimar vs Emory #1 Gallagher & Young" — built from the columns
    // above plus that season's rankings (ranks, full last names) by
    // `lib/videos/fill-computed-titles.ts`. Null for lectures, and cleared by
    // the seed or an admin edit when the round's fields change, until the
    // fill runs again; the UI then builds one from the tuple without ranks.
    computedTitle: text("computed_title"),
    affWin: integer("aff_win", { mode: "boolean" }),
    judgeDecision: text("judge_decision"),
    arg1ac: text("arg_1ac"),
    arg2nr: text("arg_2nr"),
    isTopPick: integer("is_top_pick", { mode: "boolean" }).notNull().default(false),
    speechDocsUrl: text("speech_docs_url"),
    seasonYear: integer("season_year").notNull().default(0),
    // Stacked playlists: `stack_key` is the id of the group's primary video
    // (a round, say) and is shared by every member, `stack_position` orders
    // them within it. Both are derived from the links the descriptions carry
    // — see `@debate-ai/videos/src/data/video-stacks.ts` — and are kept
    // current by `lib/videos/recompute-video-stacks.ts`, which the JSON seed
    // and every round-publish path (both run over the whole table, since a
    // round and its analysis can be added weeks apart by different
    // pipelines) call after writing.
    stackKey: text("stack_key"),
    stackPosition: integer("stack_position").notNull().default(0),
    searchText: text("search_text").notNull().default(""),
    // Whether YouTube still serves this video. The weekly resync asks the
    // API for every stored id; an id the API declines to return has been
    // deleted, made private, or region-blocked, and the row is marked here
    // rather than silently left in the library pointing at a dead embed.
    // `available` until a check says otherwise, so a library seeded before
    // this existed reads as available rather than unknown.
    availability: text("availability").notNull().default("available"),
    /** When availability was last confirmed by a sync, null if never. */
    availabilityCheckedAt: integer("availability_checked_at", { mode: "timestamp" }),
    /** How many consecutive checks have failed to find the video. */
    missingChecks: integer("missing_checks").notNull().default(0),
    /** When the view count was last refreshed from YouTube. */
    viewCountSyncedAt: integer("view_count_synced_at", { mode: "timestamp" }),
    // Set by an admin edit (`updateLibraryVideo`) and never cleared. Once set,
    // `buildVideoSeedStatements` skips re-seeding this row's columns from the
    // JSON assets, so a re-run of `db:seed:videos` can't silently overwrite an
    // admin's correction with the asset's stale value.
    adminEdited: integer("admin_edited", { mode: "boolean" }).notNull().default(false),
    // Rounds checked against College Debate Results (college, style 4) or
    // Tabroom (HS Policy/PF/LD/Parli) by the admin fill jobs
    // (`lib/videos/fill-college-results.ts`, `fill-tabroom-results.ts`).
    // Judges and squirrels (judges in the minority) are comma-separated;
    // `results_squirrels` is "" for a unanimous decision and null when
    // unknown. `results_status` is the last lookup's outcome: verified,
    // winner_not_explicit, not_found, ambiguous, conflict or error.
    resultsJudges: text("results_judges"),
    resultsSquirrels: text("results_squirrels"),
    resultsStatus: text("results_status"),
    resultsTournamentId: integer("results_tournament_id"),
    resultsCheckedAt: integer("results_checked_at"),
    // Tournament-bracket match for the watch page's "View tournament bracket"
    // control (`lib/videos/fill-tournament-brackets.ts`). Independent of the
    // round-results fill above: a video can match a tournament even when its
    // own debate was not found. `bracket_status` is matched, not_found,
    // ambiguous or error. `bracket_source` is college or tabroom.
    bracketStatus: text("bracket_status"),
    bracketSource: text("bracket_source"),
    bracketTournamentId: integer("bracket_tournament_id"),
    bracketCheckedAt: integer("bracket_checked_at"),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    publishedMsIdx: index("idx_videos_published_ms").on(table.publishedMs),
    // Recency pages order by `published_ms DESC, video_id ASC`. The single
    // column index leaves a temp B-tree for the second term; this one walks
    // both, which is what cursor pagination reads.
    publishedMsVideoIdIdx: index("idx_videos_published_ms_video_id").on(table.publishedMs, table.videoId),
    availabilityIdx: index("idx_videos_availability").on(table.availability),
    viewCountIdx: index("idx_videos_view_count").on(table.viewCount),
    viewCountVideoIdIdx: index("idx_videos_view_count_video_id").on(table.viewCount, table.videoId),
    styleIdx: index("idx_videos_style").on(table.style),
    seasonYearIdx: index("idx_videos_season_year").on(table.seasonYear),
    categoryKeyIdx: index("idx_videos_category_key").on(table.categoryKey),
    sourceIdx: index("idx_videos_source").on(table.source),
    topPickIdx: index("idx_videos_is_top_pick").on(table.isTopPick),
    stackKeyIdx: index("idx_videos_stack_key").on(table.stackKey),
  }),
);

export type VideoTableRow = typeof videos.$inferSelect;
export type VideoTableInsert = typeof videos.$inferInsert;

// Video lengths, one row per YouTube id, filled by the admin "Fetch video
// durations" action (lib/videos/backfill-video-durations.ts). Kept in its own
// table rather than as a column on `videos` / `youtube_round_videos` so a
// deploy that has not migrated yet cannot break every existing select on those
// tables: the backfill creates this table itself (`IF NOT EXISTS`) before it
// writes, and an id covers a video whether it is published, queued, or both.
export const videoDurations = sqliteTable("video_durations", {
  videoId: text("video_id").primaryKey(),
  durationSeconds: integer("duration_seconds").notNull(),
  fetchedAt: integer("fetched_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`),
});

export type VideoDurationRow = typeof videoDurations.$inferSelect;

// Transcript cache, one row per video+language. YouTube bot-checks server IPs
// at random and rate-limits them in bursts, so a transcript that was fetched
// once is worth keeping: later viewers of the same video are served from here
// instead of racing the limiter, and a video whose captions are momentarily
// unreachable still has a transcript to show. `snippets` holds the caption
// cues as fetched — `[{ text, start, duration }, …]` JSON — because the UI
// regroups them into sentences itself and the raw cues are what a re-render
// needs. Only successful fetches are stored; a miss falls through to YouTube,
// so a video that gains captions later picks them up on the next request.
export const videoTranscripts = sqliteTable(
  "video_transcripts",
  {
    videoId: text("video_id").notNull(),
    lang: text("lang").notNull().default("en"),
    snippets: text("snippets").notNull(),
    fetchedAt: integer("fetched_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.videoId, table.lang] }),
  }),
);

export type VideoTranscriptRow = typeof videoTranscripts.$inferSelect;

// Long-form, human- or AI-authored writing *about* one video, one row per
// kind. Distinct from `video_transcripts` above, which caches YouTube's own
// caption cues as fetched and is keyed by language: these are documents —
// the full speech-by-speech transcript of a round typed up or cleaned up by
// an editor, the AI summary of it, the written analysis beside it — and they
// are what the watch page's side tabs read. `body` is markdown whose `##`
// headings name the speeches (`## 1AC — Aff, 0:00`), because a round's
// transcript is only navigable if the speeches are; see
// `packages/videos/debate-videos/src/lib/video-documents.ts` for the parser the
// panel and the admin word count share. Bodies run to tens of thousands of
// words, so nothing here is loaded by the feed — only by the one page (or
// one admin dialog) that is about this video.
export const videoDocuments = sqliteTable(
  "video_documents",
  {
    videoId: text("video_id").notNull(),
    /** `transcript`, `summary` or `analysis` — see `VIDEO_DOCUMENT_KINDS`. */
    kind: text("kind").notNull(),
    /** Heading shown on the tab's panel; falls back to the kind's label. */
    title: text("title"),
    body: text("body").notNull().default(""),
    /** Who wrote it: `editor`, `ai`, or `youtube` for a cleaned-up caption dump. */
    author: text("author").notNull().default("editor"),
    /** Model that generated an `ai` document, for the attribution line. */
    model: text("model"),
    /** Words in `body`, stored so the tab strip can say so without shipping it. */
    wordCount: integer("word_count").notNull().default(0),
    /** Admin email of the last editor, for the audit trail. */
    updatedBy: text("updated_by"),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.videoId, table.kind] }),
  }),
);

export type VideoDocumentRow = typeof videoDocuments.$inferSelect;
export type VideoDocumentInsert = typeof videoDocuments.$inferInsert;

// Admin-curated links between two videos — the round and the analysis videos
// that dissect it, a lecture and the round it teaches from.
//
// Not to be confused with `videos.stack_key`, which is derived by the sync
// from links the YouTube descriptions happen to carry and groups videos into
// one grid slot. These are stated by an editor, survive a re-seed, and carry
// a direction: `video_id` is the video being watched and `related_video_id`
// is what is offered beside it, so a round lists its analysis rather than
// every analysis video listing every round.
export const videoRelations = sqliteTable(
  "video_relations",
  {
    videoId: text("video_id").notNull(),
    relatedVideoId: text("related_video_id").notNull(),
    /** `analysis`, `related`, `rematch` — see `VIDEO_RELATION_KINDS`. */
    relation: text("relation").notNull().default("analysis"),
    /** Editor's one-line note on why these belong together. */
    note: text("note"),
    /** Order within the relation, lowest first. */
    position: integer("position").notNull().default(0),
    createdBy: text("created_by"),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.videoId, table.relatedVideoId, table.relation] }),
    // The reverse lookup: "what is this analysis video about?", which is how
    // an analysis video links back to the round on its own watch page.
    relatedIdx: index("idx_video_relations_related").on(table.relatedVideoId),
  }),
);

export type VideoRelationRow = typeof videoRelations.$inferSelect;
export type VideoRelationInsert = typeof videoRelations.$inferInsert;

// Viewer-reported problems with a video. This used to be a JSON file written
// with `fs.writeFile`, which cannot work on Workers at all — the filesystem
// is read-only there, so every report from production was lost. Reports are
// rows now, and `kind` is what makes them actionable: a miscategorised video
// carries the category the reporter says it should have (`suggested_style`
// for a round's format, `suggested_category` for a lecture's topic,
// `suggested_round_level` for college vs. high school), so an admin can
// apply the correction instead of re-deriving it from prose.
export const videoIssues = sqliteTable(
  "video_issues",
  {
    id: text("id").primaryKey(),
    videoId: text("video_id").notNull(),
    /** Title as the reporter saw it, so a later retitle still reads sensibly. */
    title: text("title").notNull().default(""),
    /**
     * `miscategorized`, `unavailable`, `quality`, `metadata`, `transcript`,
     * `edit`, `delete`, `submit-video`, `submit-channel` or `other`. A
     * `submit-channel` row has no video, so its `videoId` is empty.
     */
    kind: text("kind").notNull().default("other"),
    /** The reporter's own words; optional once a `kind` is chosen. */
    issue: text("issue").notNull().default(""),
    /** Numeric debate style the reporter says this should be filed under. */
    suggestedStyle: integer("suggested_style"),
    /** Lecture category the reporter says this belongs to. */
    suggestedCategory: text("suggested_category"),
    /** `college`, `high-school` or an explicit round for a miscategorised round. */
    suggestedRoundLevel: text("suggested_round_level"),
    /** Account email when the reporter was signed in. */
    reportedBy: text("reported_by"),
    /** `open`, `applied` or `dismissed`. */
    status: text("status").notNull().default("open"),
    resolvedBy: text("resolved_by"),
    resolvedAt: integer("resolved_at", { mode: "timestamp" }),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    videoIdx: index("idx_video_issues_video").on(table.videoId),
    statusIdx: index("idx_video_issues_status").on(table.status),
  }),
);

export type VideoIssueRow = typeof videoIssues.$inferSelect;
export type VideoIssueInsert = typeof videoIssues.$inferInsert;

// Full card text suggested by readers for a References entry whose quote is
// missing or only ellipses (the red X / ellipsis icon on the journal
// References pages, packages/platform/debate-help-docs). Anyone may submit, signed in
// or not, so the sender is known only by a salted hash of their address (for
// rate limiting) and, when signed in, `user_id`. An entry is identified by its
// docs page path and its `ref-…` anchor id. Reviewed in the admin panel's
// Reference text tab: `pending` → `approved` or `dismissed`.
export const referenceTextSuggestions = sqliteTable(
  "reference_text_suggestions",
  {
    id: text("id").primaryKey(),
    /** Docs page the entry is on, e.g. `/journal/critiques/references`. */
    page: text("page").notNull(),
    /** The entry's anchor id on that page, e.g. `ref-ackerman-2020`. */
    refId: text("ref_id").notNull(),
    /** The entry's bibliography line as plain text, as the sender saw it. */
    title: text("title").notNull().default(""),
    text: text("text").notNull(),
    /** No longer written or read (the dialog dropped its note field); kept so rows already stored survive. */
    note: text("note").notNull().default(""),
    /** No longer written or read (the dialog dropped its name field); kept so rows already stored survive. */
    name: text("name").notNull().default(""),
    /** `pending`, `approved` or `dismissed`. */
    status: text("status").notNull().default("pending"),
    userId: text("user_id"),
    /** Salted SHA-256 of the sender's address; never the address itself. */
    ipHash: text("ip_hash"),
    userAgent: text("user_agent"),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    resolvedBy: text("resolved_by"),
    resolvedAt: integer("resolved_at", { mode: "timestamp" }),
  },
  (table) => ({
    refIdx: index("idx_reference_text_suggestions_ref").on(table.page, table.refId, table.status),
    statusIdx: index("idx_reference_text_suggestions_status").on(table.status, table.createdAt),
    ipIdx: index("idx_reference_text_suggestions_ip").on(table.ipHash, table.createdAt),
  }),
);

export type ReferenceTextSuggestionRow = typeof referenceTextSuggestions.$inferSelect;

// Docs / journal page edits readers suggest from the docs toolbar's
// "Suggest edits" mode. Reviewed in the admin panel's Docs edits tab:
// `pending` → `approved` or `dismissed`. Applying an approved edit to MDX
// source remains a manual content change.
export const docsEditSuggestions = sqliteTable(
  "docs_edit_suggestions",
  {
    id: text("id").primaryKey(),
    /** Docs or journal page path, e.g. `/docs/features/history`. */
    page: text("page").notNull(),
    /** Page title as the sender saw it. */
    title: text("title").notNull().default(""),
    /** Processed Markdown (or plain text) at edit start. */
    original: text("original").notNull(),
    /** Edited Markdown (or plain text) the reader is proposing. */
    proposed: text("proposed").notNull(),
    /** Optional note for reviewers. */
    note: text("note").notNull().default(""),
    /** `pending`, `approved` or `dismissed`. */
    status: text("status").notNull().default("pending"),
    userId: text("user_id"),
    /** Salted SHA-256 of the sender's address; never the address itself. */
    ipHash: text("ip_hash"),
    userAgent: text("user_agent"),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    resolvedBy: text("resolved_by"),
    resolvedAt: integer("resolved_at", { mode: "timestamp" }),
  },
  (table) => ({
    pageIdx: index("idx_docs_edit_suggestions_page").on(table.page, table.status),
    statusIdx: index("idx_docs_edit_suggestions_status").on(table.status, table.createdAt),
    ipIdx: index("idx_docs_edit_suggestions_ip").on(table.ipHash, table.createdAt),
  }),
);

export type DocsEditSuggestionRow = typeof docsEditSuggestions.$inferSelect;

// Synergy Slayer journal MDX pages (slug under `journal/`, e.g. `critiques/index`).
// Loaded at request time with `@fumadocs/mdx-remote`; managed in Admin → Synergy MDX.
export const synergySlayerMdx = sqliteTable(
  "synergy_slayer_mdx",
  {
    /** Content path under `journal/`, without `.mdx` — e.g. `critiques/index`. */
    slug: text("slug").primaryKey(),
    title: text("title").notNull().default(""),
    description: text("description").notNull().default(""),
    /** Full MDX source (frontmatter + body). */
    content: text("content").notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    updatedIdx: index("idx_synergy_slayer_mdx_updated").on(table.updatedAt),
  }),
);

export type SynergySlayerMdxRow = typeof synergySlayerMdx.$inferSelect;

// Google Doc sources the admin Paper concert stores, hashes, and publishes
// into synergy_slayer_mdx. Created on first use by `lib/paper-concert/store.ts`.
export const paperConcertDocs = sqliteTable("paper_concert_docs", {
  id: text("id").primaryKey(),
  title: text("title").notNull().default(""),
  url: text("url").notNull(),
  paperSlug: text("paper_slug").notNull(),
  lastTextHash: text("last_text_hash"),
  lastWordCount: integer("last_word_count").notNull().default(0),
  lastCheckedAt: integer("last_checked_at", { mode: "timestamp" }),
  lastPublishedAt: integer("last_published_at", { mode: "timestamp" }),
  lastStatus: text("last_status").notNull().default("idle"),
  lastError: text("last_error"),
  updatedAt: integer("updated_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`),
});

export type PaperConcertDocRow = typeof paperConcertDocs.$inferSelect;

// Account-linked in-app notifications — backs the Create New Round dialog's
// "invite a registered user" flow (an invitee with a matching `user` row
// gets one of these instead of an email, since they can already see it
// in-app) and the dock Settings menu's "Notifications" entry/toast. Unlike
// `packages/round/debate-round/src/state/prepNoteNotifications.ts`'s
// localStorage-only, free-form-recipient-id notifications, these are real
// cross-account notifications — the recipient is a `user.id`, not a
// same-browser teammate label — so they live server-side. `link` is an
// app-relative path (e.g. `/debate/{slug}`) the client navigates to on
// click; `readAt` null means unread, same "absent = default" nullable
// convention as every other column in this file.
export const notifications = sqliteTable(
  "notifications",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    title: text("title").notNull(),
    body: text("body"),
    link: text("link"),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    readAt: integer("read_at", { mode: "timestamp" }),
  },
  (table) => ({
    userIdIdx: index("idx_notifications_user_id").on(table.userId),
    userCreatedIdx: index("idx_notifications_user_created").on(table.userId, table.createdAt),
  }),
);

export type NotificationRow = typeof notifications.$inferSelect;

// Pairings already invited by the registered-team watcher
// (`lib/pairing-invites`). One row per (watcher, tournament, round, section)
// so an hourly tick does not re-invite the same published pairing. Created on
// first use by `ensurePairingInviteTables`.
export const pairingDebateInvites = sqliteTable(
  "pairing_debate_invites",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    tournId: integer("tourn_id").notNull(),
    roundId: integer("round_id").notNull(),
    sectionId: integer("section_id").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    pairingUnique: uniqueIndex("idx_pairing_debate_invites_unique").on(
      table.userId,
      table.tournId,
      table.roundId,
      table.sectionId,
    ),
  }),
);

// Account-linked drill-set sync — the "sharing the 'Practice tier' status
// across devices for a signed-in user" follow-up named under the "📚 AI
// Drill Generator" bullet in TODO.md's Research Crowdsourcing Organizer
// Features. One row per (user, round) pair, keyed by the caller-typed
// `DrillSetRecord.roundId` — a drill set is looked up/edited by round, not
// appended to a growing log — same shape as `savedWordCountRounds` above.
export const savedDrillSets = sqliteTable(
  "saved_drill_sets",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    clientId: text("client_id").notNull(),
    data: text("data").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    userIdIdx: index("idx_saved_drill_sets_user_id").on(table.userId),
    userClientIdx: uniqueIndex("idx_saved_drill_sets_user_client").on(table.userId, table.clientId),
  }),
);

export type SavedDrillSetRow = typeof savedDrillSets.$inferSelect;

// Account-linked custom-opponent-persona-library sync — the "🤖 AI Practice
// Opponent" idea's "share a custom-authored persona across a team instead
// of per-user only" Next item in TODO.md's Research Crowdsourcing Organizer
// Features. One row per (user, library entry) pair, keyed by the
// caller-typed `SavedCustomOpponentPersona.id` — same shape as
// `savedDrillSets` above. `shared` is broken out of `data` into its own
// column (rather than only living inside the JSON blob) so
// `GET /api/custom-opponent-personas/shared` can filter across every user's
// rows without deserializing each one.
export const savedCustomOpponentPersonas = sqliteTable(
  "saved_custom_opponent_personas",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    clientId: text("client_id").notNull(),
    shared: integer("shared", { mode: "boolean" }).notNull().default(false),
    data: text("data").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    userIdIdx: index("idx_saved_custom_opponent_personas_user_id").on(table.userId),
    userClientIdx: uniqueIndex("idx_saved_custom_opponent_personas_user_client").on(table.userId, table.clientId),
    sharedIdx: index("idx_saved_custom_opponent_personas_shared").on(table.shared),
  }),
);

export type SavedCustomOpponentPersonaRow = typeof savedCustomOpponentPersonas.$inferSelect;

// Practice vs AI rounds — the storage the ported `debate-practice-vs-ai`
// backend needs in place of the Go server's Mongo `debatevsbot` collection.
// One row per round: who owns it, which bot and topic it ran, the transcript
// so far, the phase clocks, and the outcome once judged or conceded. The
// whole `DebateVsBotRecord` shape (history and timings included) lives in the
// `data` JSON blob, matching how `saved_flows`/`saved_rounds` store their
// records; the columns alongside it are only what queries filter or sort on.
export const practiceVsAiDebates = sqliteTable(
  "practice_vs_ai_debates",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** The Go schema keyed debates by email; kept so ported queries match. */
    email: text("email").notNull().default(""),
    botName: text("bot_name").notNull().default(""),
    topic: text("topic").notNull().default(""),
    /** Free-text outcome: "User conceded", or the judge's raw JSON reply. */
    outcome: text("outcome").notNull().default(""),
    /** Judged status — "win" | "loss" | "draw" | "pending". */
    result: text("result").notNull().default("pending"),
    /** The full `DebateVsBotRecord`, JSON-encoded. */
    data: text("data").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    userIdIdx: index("idx_practice_vs_ai_debates_user_id").on(table.userId),
    userCreatedIdx: index("idx_practice_vs_ai_debates_user_created").on(
      table.userId,
      table.createdAt,
    ),
  }),
);

export type PracticeVsAiDebateRow = typeof practiceVsAiDebates.$inferSelect;

// Account-linked scheduled-sprint-session sync — the "🤝 Team Collaboration
// Mode" bullet's "Scheduled sessions ... are ... local-only (no account
// sync yet)" Known gap in TODO.md. Same add/delete-only shape as
// `savedDailyBestCardComments` above (a session is scheduled once and only
// ever cancelled, never edited): `clientId` holds the session's own
// generated `SprintSession.id`, and `topic` is a plain (non-unique) indexed
// column for a future per-topic query, mirroring `dayKey`'s role there.
export const savedSprintSessions = sqliteTable(
  "saved_sprint_sessions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    clientId: text("client_id").notNull(),
    topic: text("topic").notNull(),
    data: text("data").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    userIdIdx: index("idx_saved_sprint_sessions_user_id").on(table.userId),
    userClientIdx: uniqueIndex("idx_saved_sprint_sessions_user_client").on(
      table.userId,
      table.clientId,
    ),
    topicIdx: index("idx_saved_sprint_sessions_topic").on(table.topic),
  }),
);

export type SavedSprintSessionRow = typeof savedSprintSessions.$inferSelect;

// ── Contacts, blocks, and shared collab cards ───────────────────────────
//
// The account-linked half of the Debate Editor's real-time collaboration
// (`packages/research/debate-editor/src/editor/collab/*`): a session's share code +
// guest pass used to reach a partner only over the clipboard (or, on desktop,
// the Debate Editor pairing mailbox, which binds to a per-browser key rather
// than to a person). These tables key everything to better-auth `user.id`s
// instead, so a signed-in user has a contacts list they can share a live
// card with directly, and a shared card shows up as available on the
// recipient's account wherever they sign in. See packages/platform/debate-help-docs/content/docs/features/team-collaboration#contacts.mdx.

// One row per unordered pair of users. A request is a `pending` row from
// `requester` to `addressee`; accepting flips it to `accepted` (the row is
// then symmetric — either side is "the contact" of the other); declining or
// removing deletes it. The unique index is on the directed pair, and the
// route layer checks both directions before inserting so a pair never ends
// up with two rows.
export const contacts = sqliteTable(
  "contacts",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    requesterId: text("requester_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    addresseeId: text("addressee_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** "pending" | "accepted". */
    status: text("status").notNull().default("pending"),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    pairIdx: uniqueIndex("idx_contacts_pair").on(table.requesterId, table.addresseeId),
    addresseeIdx: index("idx_contacts_addressee").on(table.addresseeId),
  }),
);

export type ContactRow = typeof contacts.$inferSelect;

// A unilateral block: `blocker` no longer receives requests, shares, or
// contact-list visibility from `blocked`. Blocking also deletes any contact
// row and revokes any card shares between the two (both directions) in the
// same request — see /api/contacts/block.
export const userBlocks = sqliteTable(
  "user_blocks",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    blockerId: text("blocker_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    blockedId: text("blocked_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    pairIdx: uniqueIndex("idx_user_blocks_pair").on(table.blockerId, table.blockedId),
    blockedIdx: index("idx_user_blocks_blocked").on(table.blockedId),
  }),
);

export type UserBlockRow = typeof userBlocks.$inferSelect;

// A live collab card (a Debate Editor co-editing session) shared from one
// account to one contact. `shareCode` is the editor's `cmshare1.<roomId>.
// <key>` code and `guestPass` the relay's account-less join credential —
// together exactly what a pasted invite link carries. Storing them here is a
// deliberate trade: the room key is E2E material the relay itself never
// sees, but a share that follows a person across devices has to live
// somewhere their account can read it, and this app's own database is that
// place (the same trust the `documents` table already holds for the doc's
// full content). `roomId` is denormalized from the code so re-sharing the
// same room to the same person upserts (unique on `(room_id, recipient_id)`)
// rather than duplicating. `revokedAt` is the owner's "stop sharing";
// `openedAt` is the recipient's first open, for the "new" badge.
export const cardShares = sqliteTable(
  "card_shares",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    recipientId: text("recipient_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    roomId: text("room_id").notNull(),
    shareCode: text("share_code").notNull(),
    guestPass: text("guest_pass"),
    title: text("title").notNull().default(""),
    message: text("message"),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    openedAt: integer("opened_at", { mode: "timestamp" }),
    revokedAt: integer("revoked_at", { mode: "timestamp" }),
  },
  (table) => ({
    ownerIdx: index("idx_card_shares_owner").on(table.ownerId),
    recipientIdx: index("idx_card_shares_recipient").on(table.recipientId),
    roomRecipientIdx: uniqueIndex("idx_card_shares_room_recipient").on(table.roomId, table.recipientId),
  }),
);

export type CardShareRow = typeof cardShares.$inferSelect;

// Last-seen heartbeat, one row per user, bumped by the contacts poll
// (`GET /api/contacts`) — the cheapest possible "is this contact around
// right now" signal, so a contacts list can show who is online without a
// push channel (none exists in this repo; see `useAccountNotifications`'s
// polling note). Threshold lives in `debate-team-collaboration`'s
// `lib/contacts.ts` (`isPresenceOnline`).
export const userPresence = sqliteTable("user_presence", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  lastSeenAt: integer("last_seen_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`),
});

// Personal contact groups ("teams"): a named set of the owner's contacts the
// share dialog can pick in one click. Only the owner ever sees a group. A
// member row is a plain pointer at a user id — whether that user is still an
// unblocked contact is checked when the group is written and again when the
// share is sent (`/api/card-shares`), so removing or blocking a contact never
// needs to reach into groups.
export const contactGroups = sqliteTable(
  "contact_groups",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    ownerNameIdx: uniqueIndex("idx_contact_groups_owner_name").on(table.ownerId, table.name),
  }),
);

export type ContactGroupRow = typeof contactGroups.$inferSelect;

export const contactGroupMembers = sqliteTable(
  "contact_group_members",
  {
    groupId: integer("group_id")
      .notNull()
      .references(() => contactGroups.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.groupId, table.userId] }),
    userIdx: index("idx_contact_group_members_user").on(table.userId),
  }),
);

export type UserPresenceRow = typeof userPresence.$inferSelect;

// 1:1 direct messages between accepted contacts (or org teammates). Rows are
// directed: `sender` wrote `body` to `recipient`. Either participant may read
// the thread; blocking severs further sends (existing rows stay for history
// until cascade-delete on account removal). DDL also ships as
// `migrations/0008_direct_messages.sql` and
// `lib/contacts/ensure-message-tables.ts` for live D1.
export const directMessages = sqliteTable(
  "direct_messages",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    senderId: text("sender_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    recipientId: text("recipient_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    /** When the recipient first opened/read this message. */
    readAt: integer("read_at", { mode: "timestamp" }),
  },
  (table) => ({
    pairCreatedIdx: index("idx_direct_messages_pair_created").on(
      table.senderId,
      table.recipientId,
      table.createdAt,
    ),
    recipientUnreadIdx: index("idx_direct_messages_recipient").on(table.recipientId, table.readAt),
  }),
);

export type DirectMessageRow = typeof directMessages.$inferSelect;

// Debate card library — the searchable corpus behind /cards, loaded from the
// published Parquet shards by `debate-cards-upload` (the CLI in
// packages/research/debate-search-evidence/src/cli) or by the admin panel's Parquet
// uploader. Both post batches to /api/admin/debate-cards, which upserts here.
//
// `id` is the dump's own card id rather than an autoincrement, so re-importing
// a shard updates the rows it already wrote instead of duplicating the corpus
// — importing the same file twice is a no-op, and a corrected shard can be
// replayed over the old one.
//
// The three text projections are stored side by side because search hits and
// card display need different ones: `spoken` is the highlighted text as read
// aloud, `fulltext` the unhighlighted body, and `markup` the card HTML with
// its <mark>/<u> highlighting intact. `pocket`/`hat`/`block` are the dump's
// three outline levels, which the search UI shows as one argument-block path.
export const debateCards = sqliteTable(
  "debate_cards",
  {
    id: integer("id").primaryKey(),
    tag: text("tag").notNull().default(""),
    cite: text("cite").notNull().default(""),
    fullcite: text("fullcite").notNull().default(""),
    summary: text("summary").notNull().default(""),
    spoken: text("spoken").notNull().default(""),
    fulltext: text("fulltext").notNull().default(""),
    textLength: integer("text_length").notNull().default(0),
    markup: text("markup").notNull().default(""),
    pocket: text("pocket").notNull().default(""),
    hat: text("hat").notNull().default(""),
    block: text("block").notNull().default(""),
    /**
     * Duplicate-group id: from the dump, or from Admin → Debate cards →
     * Duplicates (`lib/admin/card-duplicate-buckets.ts`), which shares
     * `min(id)` across near-identical bodies. Singletons stay 0.
     */
    bucketId: integer("bucket_id").notNull().default(0),
    /**
     * Read count for CARD search ("Most read"). The dump's copy count; the
     * Duplicates scan never rewrites this when assigning `bucket_id`.
     */
    duplicateCount: integer("duplicate_count").notNull().default(0),
    side: text("side").notNull().default(""),
    caselistDisplayName: text("caselist_display_name").notNull().default(""),
    year: integer("year").notNull().default(0),
    event: text("event").notNull().default(""),
    level: text("level").notNull().default(""),
    /** Shard the row came from, so one file's import can be audited or replaced. */
    sourceFile: text("source_file").notNull().default(""),
    /**
     * Source URL `debate-card-parser` extracted from the citation, or "" when
     * it names none. Written at import and backfilled by the admin panel's
     * "Extract source URLs" run; the URL recheck reads it instead of
     * re-parsing every cite.
     */
    sourceUrl: text("source_url").notNull().default(""),
    importedAt: integer("imported_at")
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    yearIdx: index("idx_debate_cards_year").on(table.year),
    eventIdx: index("idx_debate_cards_event").on(table.event),
    levelIdx: index("idx_debate_cards_level").on(table.level),
    sideIdx: index("idx_debate_cards_side").on(table.side),
    caselistIdx: index("idx_debate_cards_caselist").on(table.caselistDisplayName),
    bucketIdx: index("idx_debate_cards_bucket").on(table.bucketId),
    sourceFileIdx: index("idx_debate_cards_source_file").on(table.sourceFile),
    sourceUrlIdx: index("idx_debate_cards_source_url").on(table.sourceUrl),
    // Created at runtime by lib/search/card-search-indexes.ts (no migrations folder).
    importedAtIdx: index("idx_debate_cards_imported_at").on(table.importedAt, table.id),
    // The card search's two ranking orders. Without them SQLite sorts the whole
    // corpus on every "Recent & Popular" (the default) or "Most read" search —
    // "Recent & Popular" is what the page opens on, so a missing one of these
    // is an empty card search rather than a slow one. Column order and
    // direction mirror `buildCardSearchOrderBy` in lib/search/debate-card-search.
    recentPopularIdx: index("idx_debate_cards_recent_popular").on(table.year, table.duplicateCount, table.id),
    readCountIdx: index("idx_debate_cards_read_count").on(desc(table.duplicateCount), asc(table.id)),
  }),
);

export type DebateCardRow = typeof debateCards.$inferSelect;

// One 1–3 star rating per signed-in user per card. `card_key` is either
// `card:<debate_cards.id>` for a corpus card or `fp:<sha256>` of normalized
// tag/cite/body for an editor card without a corpus id. The composite primary
// key is the "already rated?" check: a user can change their stars (upsert)
// but never leave two rows, so aggregates stay one vote per person.
export const cardRatings = sqliteTable(
  "card_ratings",
  {
    cardKey: text("card_key").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** Integer 1, 2, or 3 — top rating is 3. */
    stars: integer("stars").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.cardKey, table.userId] }),
    cardIdx: index("idx_card_ratings_card").on(table.cardKey),
  }),
);

export type CardRatingRow = typeof cardRatings.$inferSelect;

// The last HTTP recheck of each card's `source_url`, written by the admin
// panel's "Validate debate card URLs" run and read by the card search so a
// result can say whether its source page still opens. Kept out of
// `debate_cards` so the search's `select()` over that wide table never names
// a column a live D1 may not have yet; created at runtime by
// `lib/search/card-url-checks.ts` (no migrations folder). `url` is the URL
// that was checked, so a re-extracted card's stale result is ignored.
export const debateCardUrlChecks = sqliteTable(
  "debate_card_url_checks",
  {
    cardId: integer("card_id").primaryKey(),
    url: text("url").notNull(),
    /** "valid" (2xx), "invalid" (4xx/5xx) or "error" (timeout, DNS, TLS…). */
    status: text("status").notNull(),
    statusCode: integer("status_code"),
    error: text("error"),
    checkedAt: integer("checked_at").notNull(),
  },
);

export type DebateCardUrlCheckRow = typeof debateCardUrlChecks.$inferSelect;

// The original source text behind each card, pulled by the admin panel's
// "Extract original sources" run (`lib/admin/card-source-extraction.ts`):
// from the card's `source_url` when it has one, else from the best QwkSearch
// match for its citation. The text itself is in the CARD_TEXT R2 bucket at
// `card-sources/<card_id>.json`; this row is the bookkeeping that lets the
// run skip cards already done and the panel chart its progress. Created at
// runtime (no migrations folder), like `debate_card_url_checks`.
export const debateCardSources = sqliteTable(
  "debate_card_sources",
  {
    cardId: integer("card_id").primaryKey(),
    /** The page the text came from, or "" when nothing was found. */
    url: text("url").notNull().default(""),
    /** "cite" (the card's own source_url) or "search" (a QwkSearch match); "" when none. */
    via: text("via").notNull().default(""),
    /** "extracted", "not_found" (no URL and no search match) or "failed" (the extractor errored). */
    status: text("status").notNull(),
    title: text("title"),
    wordCount: integer("word_count").notNull().default(0),
    /** Share of the card's words found in the extracted text, 0–1. */
    matchScore: real("match_score"),
    error: text("error"),
    extractedAt: integer("extracted_at").notNull(),
  },
  (table) => ({
    statusIdx: index("idx_debate_card_sources_status").on(table.status),
  }),
);

export type DebateCardSourceRow = typeof debateCardSources.$inferSelect;

// Caselist documents — full DOCX files unpacked from openCaselist bulk archives.
// Each document retains its school/team provenance from the archive path and its
// converted HTML content. This enables showing "files shared by this school/team"
// on profile pages. The id is a stable hash of the archive path so re-importing
// the same archive upserts rather than duplicates.
export const caselistDocuments = sqliteTable(
  "caselist_documents",
  {
    id: integer("id").primaryKey(),
    /** Stable hash of the archive path (caselist slug + entry path). */
    pathHash: text("path_hash").notNull().unique(),
    /** Caselist slug, e.g. `hspolicy26`. */
    caselistSlug: text("caselist_slug").notNull(),
    /** Caselist display label, e.g. "HS Policy 2025-26". */
    caselistLabel: text("caselist_label").notNull(),
    /** School folder from the archive path. */
    school: text("school").notNull(),
    /** Team folder under the school, nullable. */
    team: text("team"),
    /** Side from file name or path: "Aff" | "Neg" | null. */
    side: text("side"),
    /** Original file name with extension. */
    fileName: text("file_name").notNull(),
    /** Full archive path, e.g. `hspolicy26/Glenbrook North/Chen-Patel/1AC.docx`. */
    archivePath: text("archive_path").notNull(),
    /** Converted HTML content from the DOCX. */
    html: text("html").notNull(),
    /** Parsed cards count, when available. */
    cardCount: integer("card_count").notNull().default(0),
    /** ISO timestamp when this document was ingested. */
    ingestedAt: integer("ingested_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    /** ISO timestamp of the archive this document came from. */
    archiveDate: text("archive_date"),
  },
  (table) => ({
    schoolIdx: index("idx_caselist_documents_school").on(table.school),
    teamIdx: index("idx_caselist_documents_team").on(table.team),
    // `/api/caselist-documents` matches `school` / `team` with COLLATE NOCASE.
    // The BINARY indexes above cannot serve that comparison (EXPLAIN: SCAN
    // caselist_documents); these match the query collation.
    schoolNocaseIdx: index("idx_caselist_documents_school_nocase").on(sql`${table.school} COLLATE NOCASE`),
    teamNocaseIdx: index("idx_caselist_documents_team_nocase").on(sql`${table.team} COLLATE NOCASE`),
    caselistSlugIdx: index("idx_caselist_documents_caselist_slug").on(table.caselistSlug),
    pathHashIdx: uniqueIndex("idx_caselist_documents_path_hash").on(table.pathHash),
  }),
);

export type CaselistDocumentRow = typeof caselistDocuments.$inferSelect;

// One openCaselist team page (one team in one season's caselist) an admin
// synced with the panel's "Sync team from openCaselist" button
// (lib/caselist/team-caselist-sync.ts). Its rounds and wiki cites are the two
// tables below; each round's open-source `.docx` becomes a
// `caselist_documents` row whose HTML and original bytes live in the
// CARD_TEXT R2 bucket. Created on demand by `ensureCaselistTeamTables`.
export const caselistTeamPages = sqliteTable(
  "caselist_team_pages",
  {
    /** `<caselist>/<school>/<team>`, e.g. `ndtceda26/Emory/GaYo`. */
    id: text("id").primaryKey(),
    caselistSlug: text("caselist_slug").notNull(),
    caselistLabel: text("caselist_label").notNull(),
    /** openCaselist's event (`cx`, `ld`, `pf`) and level (`hs`, `college`). */
    event: text("event"),
    level: text("level"),
    /** Season start year, e.g. 2026 for 2026-27. */
    year: integer("year").notNull(),
    schoolName: text("school_name").notNull(),
    schoolDisplayName: text("school_display_name").notNull(),
    teamName: text("team_name").notNull(),
    teamDisplayName: text("team_display_name").notNull(),
    /** JSON array of debater last names, in order. */
    debaters: text("debaters").notNull().default("[]"),
    /** Folded, sorted surnames (`gannon|young`) — how a ranked team finds its pages. */
    debatersKey: text("debaters_key").notNull().default(""),
    /** `<dataset>|<school>|<team>` of the admin search that found this page, folded. */
    lookupKey: text("lookup_key").notNull().default(""),
    pageUrl: text("page_url").notNull(),
    roundCount: integer("round_count").notNull().default(0),
    citeCount: integer("cite_count").notNull().default(0),
    fileCount: integer("file_count").notNull().default(0),
    syncedAt: integer("synced_at").notNull().default(sql`(unixepoch())`),
    syncedBy: text("synced_by").notNull().default(""),
  },
  (table) => ({
    debatersKeyIdx: index("idx_caselist_team_pages_debaters").on(table.debatersKey),
    lookupKeyIdx: index("idx_caselist_team_pages_lookup").on(table.lookupKey),
    syncedAtIdx: index("idx_caselist_team_pages_synced").on(table.syncedAt),
  }),
);

export type CaselistTeamPageRow = typeof caselistTeamPages.$inferSelect;

// One disclosed round on a synced team page, with its round report and the
// open-source document path; `document_id` points at the stored
// `caselist_documents` row once the file has been fetched.
export const caselistTeamRounds = sqliteTable(
  "caselist_team_rounds",
  {
    /** openCaselist's `round_id`. */
    roundId: integer("round_id").primaryKey(),
    pageId: text("page_id").notNull(),
    side: text("side").notNull().default(""),
    tournament: text("tournament").notNull().default(""),
    round: text("round").notNull().default(""),
    opponent: text("opponent"),
    judge: text("judge"),
    report: text("report"),
    /** e.g. `ndtceda26/Emory/GaYo/Emory-GaYo-Aff-1.-Northwestern-Round-1.docx`. */
    opensource: text("opensource"),
    video: text("video"),
    createdAt: text("created_at"),
    documentId: integer("document_id"),
  },
  (table) => ({
    pageIdx: index("idx_caselist_team_rounds_page").on(table.pageId),
    opensourceIdx: index("idx_caselist_team_rounds_opensource").on(table.opensource),
  }),
);

export type CaselistTeamRoundRow = typeof caselistTeamRounds.$inferSelect;

// One wiki cite entry (an argument title plus its markdown cites) on a synced team page.
export const caselistTeamCites = sqliteTable(
  "caselist_team_cites",
  {
    /** openCaselist's `cite_id`. */
    citeId: integer("cite_id").primaryKey(),
    pageId: text("page_id").notNull(),
    roundId: integer("round_id"),
    title: text("title").notNull().default(""),
    cites: text("cites").notNull().default(""),
    side: text("side"),
    tournament: text("tournament"),
    round: text("round"),
    opponent: text("opponent"),
    judge: text("judge"),
    createdAt: text("created_at"),
  },
  (table) => ({
    pageIdx: index("idx_caselist_team_cites_page").on(table.pageId),
  }),
);

export type CaselistTeamCiteRow = typeof caselistTeamCites.$inferSelect;

// One row per Parquet shard an admin has imported, so the admin panel can show
// what the library is made of and the operator can tell a re-import from a
// first import. Written by the same endpoint that upserts `debate_cards`;
// `rows_imported` accumulates across the many batches one shard arrives in.
export const debateCardImports = sqliteTable(
  "debate_card_imports",
  {
    fileName: text("file_name").primaryKey(),
    /** Cards written from this shard, summed across every batch. */
    rowsImported: integer("rows_imported").notNull().default(0),
    /** Rows the importer refused, summed the same way. */
    rowsSkipped: integer("rows_skipped").notNull().default(0),
    /** Run id shared by the batches, for correlating with the server logs. */
    lastImportId: text("last_import_id").notNull().default(""),
    /** Admin who started the most recent batch. */
    lastImportedBy: text("last_imported_by").notNull().default(""),
    firstImportedAt: integer("first_imported_at")
      .notNull()
      .default(sql`(unixepoch())`),
    lastImportedAt: integer("last_imported_at")
      .notNull()
      .default(sql`(unixepoch())`),
  },
);

export type DebateCardImportRow = typeof debateCardImports.$inferSelect;

// One openCaselist → Topic Starters sync. The admin panel's "Sync from
// openCaselist" button writes one of these, uploads the season archive to R2,
// and returns at once; a background pass reads the ZIP back out of R2 and
// converts its `.docx` files to `.cmir`. Keeping the job row is what lets the
// panel show progress after a reload and lets a resumed pass pick up where the
// last one stopped.
export const topicStarterImports = sqliteTable("topic_starter_imports", {
  /** Run id the panel polls and the server logs quote. */
  id: text("id").primaryKey(),
  /** openCaselist slug, e.g. `hspolicy26`. */
  caselistSlug: text("caselist_slug").notNull(),
  /** Caselist label at the time of the sync, e.g. `HS Policy 2026-27`. */
  caselistLabel: text("caselist_label").notNull().default(""),
  /** Archive the ZIP came from, and its public URL. */
  archiveFileName: text("archive_file_name").notNull(),
  archiveUrl: text("archive_url").notNull(),
  /** R2 key the archive was uploaded to. */
  r2Key: text("r2_key").notNull(),
  /** Topic the imported files are filed under (null = default topic). */
  topicCode: text("topic_code"),
  year: integer("year"),
  published: integer("published", { mode: "boolean" }).notNull().default(true),
  /** `queued` → `processing` → `succeeded` | `partial` | `failed`. */
  status: text("status").notNull().default("queued"),
  /** DOCX entries found in the archive, once its directory has been read. */
  found: integer("found").notNull().default(0),
  imported: integer("imported").notNull().default(0),
  failed: integer("failed").notNull().default(0),
  /** JSON `{ path, code, reason }[]` for the files that could not convert. */
  failures: text("failures").notNull().default("[]"),
  /** Why the run failed, when it did. */
  error: text("error"),
  /** Admin who started the run. */
  requestedBy: text("requested_by"),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`),
  startedAt: integer("started_at", { mode: "timestamp" }),
  finishedAt: integer("finished_at", { mode: "timestamp" }),
});

export type TopicStarterImportRow = typeof topicStarterImports.$inferSelect;

// Account-linked sync for the sidebar's localStorage-backed tools — the
// "per-browser localStorage, not account-synced" Known gap recorded in
// packages/platform/debate-help-docs/content/docs/internals/judge-profiles.mdx, opponent-team-profiles.md,
// flow-annotations.md, prep-notes.md, coaching-programs.md and friends, and
// the "every other localStorage-backed panel in this repo" phrasing of the
// same gap in scout-to-strategy.md.
//
// One table rather than a `saved_*` table per tool: the thirteen stores that
// still had the gap all have the same shape — a JSON array under one
// localStorage key, each record identified by one string field — so they
// share this table, keyed by (user_id, collection, client_id), and one
// `/api/tool-records/[collection]` route pair. `collection` is an allowlist
// value from `debate-search-evidence`'s TOOL_RECORD_COLLECTIONS, checked by the
// route before any write, so this can't be used as a free-form per-user blob
// store. `data` holds the whole record JSON-stringified, mirroring
// `saved_drill_sets`/`saved_tournament_results`' blob-column approach — a
// record is read and written as one unit by the tool that owns it, and its
// fields are that tool's business rather than this table's.
export const savedToolRecords = sqliteTable(
  "saved_tool_records",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    collection: text("collection").notNull(),
    clientId: text("client_id").notNull(),
    data: text("data").notNull(),
    // The record's display title as Settings → Manage and the Ctrl/Cmd-K
    // "Tool data" group show it (`toolRecordStoredTitle`), written on every
    // sync and restore. Nullable: rows synced before the column existed, and
    // collections Settings never lists, have none. Search narrows older rows
    // on it so a word only a title builder adds ("4 rounds", "3-1") is found.
    title: text("title"),
    // Which title builder wrote `title` (`TOOL_RECORD_TITLE_VERSION`). `NULL`
    // on a titled row means version 1, the builder every title before this
    // column was written with. The Tool data backfill rewrites titles older
    // than the current version, so a title-builder change reaches stored rows
    // without waiting for each tool to sync them again.
    titleVersion: integer("title_version"),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    // Every read is "this user's records for this collection", so the index
    // carries both columns rather than user_id alone.
    userCollectionIdx: index("idx_saved_tool_records_user_collection").on(
      table.userId,
      table.collection,
    ),
    userCollectionClientIdx: uniqueIndex("idx_saved_tool_records_user_collection_client").on(
      table.userId,
      table.collection,
      table.clientId,
    ),
  }),
);

export type SavedToolRecordRow = typeof savedToolRecords.$inferSelect;

/**
 * Server snapshot of a user's video playlist for public sharing.
 *
 * The browser still owns create/rename/membership via localStorage +
 * `saved_tool_records` (`debateVideoPlaylists`). This table exists so a
 * stranger can load a playlist without the owner's session: private by
 * default (`is_public = 0`); flipping public runs an LLM name check
 * (`lib/video-playlists/moderate-name.ts`) and only then sets the flag.
 * DDL: `lib/video-playlists/ensure-tables.ts` and
 * `migrations/0007_video_playlists.sql`.
 */
export const videoPlaylists = sqliteTable(
  "video_playlists",
  {
    /** Same client id as the tool-record (`pl_…`). */
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** JSON array of video ids, order preserved. */
    videoIds: text("video_ids").notNull().default("[]"),
    isPublic: integer("is_public", { mode: "boolean" }).notNull().default(false),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    userIdx: index("idx_video_playlists_user").on(table.userId),
    publicIdx: index("idx_video_playlists_public").on(table.isPublic),
  }),
);

export type VideoPlaylistRow = typeof videoPlaylists.$inferSelect;

// Staff roles granted from the admin panel. Admins themselves come from the
// ADMIN_EMAIL / ADMIN_EMAILS env allowlist (see `lib/auth/admin.ts`); this
// table only holds the moderators an admin invited — people who can edit the
// video library, video reports and the round-video queue but not accounts,
// sync jobs or uploads. Keyed by email rather than `user.id` so a moderator
// can be invited before they have ever signed in.
export const staffRoles = sqliteTable("staff_roles", {
  email: text("email").primaryKey(),
  /** Currently always `moderator`. */
  role: text("role").notNull().default("moderator"),
  invitedBy: text("invited_by"),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`),
});

export type StaffRoleRow = typeof staffRoles.$inferSelect;

// Stripe subscriptions, written only by the `/api/stripe/webhook` handler (see
// `lib/stripe/`). Keyed by the Stripe subscription id rather than `user.id`
// because Stripe does not order its events: `customer.subscription.created`
// can land before the `checkout.session.completed` that carries our user id
// (`client_reference_id`), so a row may briefly exist with `user_id` null
// until the checkout event links it.
export const stripeSubscriptions = sqliteTable(
  "stripe_subscriptions",
  {
    subscriptionId: text("subscription_id").primaryKey(),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    customerId: text("customer_id"),
    email: text("email"),
    priceId: text("price_id"),
    /** A `PlanId` from `@debate-ai/webview/src/lib/stripe/plans.ts`, or `unknown` for an unlisted price. */
    plan: text("plan"),
    /** Stripe's subscription status — `active`, `trialing`, `past_due`, `canceled`, … */
    status: text("status"),
    currentPeriodEnd: integer("current_period_end", { mode: "timestamp" }),
    cancelAtPeriodEnd: integer("cancel_at_period_end", { mode: "boolean" }).notNull().default(false),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    userIdx: index("idx_stripe_subscriptions_user").on(table.userId),
    customerIdx: index("idx_stripe_subscriptions_customer").on(table.customerId),
  }),
);

export type StripeSubscriptionRow = typeof stripeSubscriptions.$inferSelect;

// Per-day usage counts behind the plan tiers in `@debate-ai/webview/src/lib/stripe/limits.ts` (see
// `lib/stripe/usage.ts`). `subject` is a user id, or `ip:<address>` for a
// signed-out caller, so it has no foreign key. `day` is the UTC date
// (`YYYY-MM-DD`) the count is for.
export const usageCounters = sqliteTable(
  "usage_counters",
  {
    subject: text("subject").notNull(),
    metric: text("metric").notNull(),
    day: text("day").notNull(),
    count: integer("count").notNull().default(0),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.subject, table.metric, table.day] }),
  }),
);

// A Research Team coach's roster: up to `teamStudents` students (see
// `@debate-ai/webview/src/lib/stripe/limits.ts`), matched to their accounts by lowercased email so a
// coach can add a student before the student signs up.
export const teamStudents = sqliteTable(
  "team_students",
  {
    ownerUserId: text("owner_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    studentEmail: text("student_email").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.ownerUserId, table.studentEmail] }),
    studentIdx: index("idx_team_students_email").on(table.studentEmail),
  }),
);

// Lesson plans and practice drills a Research Team coach assigns to their
// roster. `studentEmails` is a JSON array of the students it targets, or null
// for every student on the roster.
export const teamAssignments = sqliteTable(
  "team_assignments",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    ownerUserId: text("owner_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** `lesson-plan` or `practice-drill`. */
    kind: text("kind").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull().default(""),
    studentEmails: text("student_emails"),
    dueAt: integer("due_at", { mode: "timestamp" }),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    ownerIdx: index("idx_team_assignments_owner").on(table.ownerUserId),
  }),
);

export type TeamAssignmentRow = typeof teamAssignments.$inferSelect;

// Card AI analyses — the evidence search's "AI Analysis" sidebar
// (packages/research/debate-search-evidence, `useAiAnalysis`). One row per card text
// and prompt, both identified by SHA-256 hex digests computed client- and
// server-side alike (`card-ai-analysis.ts` in that package), so the first
// visitor to open a card generates its find-flaws-and-extensions analysis and
// every later visitor reads the saved one instead of calling the model again.
export const cardAiAnalyses = sqliteTable(
  "card_ai_analyses",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    /** SHA-256 of the normalized card text sent to the model. */
    cardHash: text("card_hash").notNull(),
    /** SHA-256 of the normalized prompt. */
    promptHash: text("prompt_hash").notNull(),
    /** The card's tag line, kept for the admin/debugging view only. */
    cardTag: text("card_tag"),
    result: text("result").notNull(),
    model: text("model"),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    cardPromptIdx: uniqueIndex("idx_card_ai_analyses_card_prompt").on(table.cardHash, table.promptHash),
  }),
);

export type CardAiAnalysisRow = typeof cardAiAnalyses.$inferSelect;

// The watch page's AI results, shared by everyone who opens the video: the
// detected speech starts, each speech's LLM outline and each Outcomes run.
// The answer depends on the video, not the viewer, so the first good one is
// kept and served to all (`/api/video-ai-results`); only an admin replaces
// it. `kind`/`itemKey` follow `@debate-ai/videos/src/lib/shared-video-ai`, and
// `data` is the result as JSON. `id` is `${videoId}::${kind}::${itemKey}`.
export const videoAiResults = sqliteTable(
  "video_ai_results",
  {
    id: text("id").primaryKey(),
    videoId: text("video_id").notNull(),
    /** `segmentation`, `summary`, `outcome` or `starts`. */
    kind: text("kind").notNull(),
    /** Empty for a segmentation or starts map, the speech key for a summary, `speechKey::panel` for an outcome. */
    itemKey: text("item_key").notNull().default(""),
    data: text("data").notNull(),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    videoIdx: index("idx_video_ai_results_video").on(table.videoId),
  }),
);

export type VideoAiResultRow = typeof videoAiResults.$inferSelect;

// Threaded comments, one table for every kind of thing that can be discussed —
// a video, an uploaded file, a lecture, a card contribution. `resourceType` +
// `resourceId` name the thing (see `lib/comments/queries.ts`), so a second
// surface is a mount of the same `debate-comments` UI rather than a second
// schema and a second set of routes.
//
// The tree is an adjacency list: `parentId` points at the comment a reply
// answers, and is null for a top-level one. Storing the shape as a column per
// level (the flat `parent_id` of `documents`/`topic_starter_items` above) would
// cap replies at whatever the widest column was, and a thread that cannot grow
// is a thread that gets abandoned halfway. A self-referencing row is one more
// lookup per level, and reads are already served whole and cached in the page.
//
// `ON DELETE CASCADE` on both references is what makes deletion clean: drop
// the account, and its comments and its likes go with them. Comments themselves
// are never hard-deleted — `deletedAt` hides the body and leaves the replies
// standing, so removing one post does not take a sub-conversation with it. A
// real moderation story (`moderationStatus`, `reportCount`, an audit log) would
// layer on top of that rather than replace it.
export const comments = sqliteTable(
  "comments",
  {
    /**
     * A UUID minted by the API, not an autoincrement rowid. An id that counts
     * up tells a reader how much discussion exists on a resource before they
     * have read any of it, and it makes a comment's URL guessable by anyone
     * who has seen one.
     */
    id: text("id").primaryKey(),
    /** One of `debate-comments`' `COMMENT_RESOURCE_TYPES`; see `@debate-ai/webview/src/lib/comments/validation.ts`. */
    resourceType: text("resource_type").notNull(),
    /** The resource's own id — a YouTube video id here, a `debate_cards` id there. */
    resourceId: text("resource_id").notNull(),
    /** Null for a top-level comment; otherwise the comment this one answers. */
    parentId: text("parent_id").references((): AnySQLiteColumn => comments.id, {
      onDelete: "cascade",
    }),
    authorId: text("author_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    /** Set when the author (or a moderator) removes the comment; see above. */
    deletedAt: integer("deleted_at", { mode: "timestamp" }),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    // A thread read: every comment on one resource, oldest first. The leading
    // `resourceType` is what keeps a `resourceId` reused across kinds (a short
    // slug, say) from pulling in another kind's thread.
    resourceIdx: index("idx_comments_resource").on(
      table.resourceType,
      table.resourceId,
      table.createdAt,
    ),
    // The per-parent read, when replies are fetched on their own.
    parentIdx: index("idx_comments_parent").on(table.parentId, table.createdAt),
    // One member's recent comments, for the forum's posting rate limit.
    authorIdx: index("idx_comments_author").on(table.authorId, table.createdAt),
  }),
);

export type CommentRow = typeof comments.$inferSelect;

// One like per person per comment. The composite primary key *is* the
// "already liked?" check: unlike a counter column, a duplicate insert is
// impossible, so the toggle endpoint can never double-count a rapid second
// click, and unlike a JSON array on `user_settings` (how the news stream's
// `newsLiked` works) the count is a single indexed COUNT rather than a read,
// a parse and a rewrite of every id that user has ever liked.
export const commentLikes = sqliteTable(
  "comment_likes",
  {
    commentId: text("comment_id")
      .notNull()
      .references(() => comments.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.commentId, table.userId] }),
    commentIdx: index("idx_comment_likes_comment").on(table.commentId),
  }),
);

export type CommentLikeRow = typeof commentLikes.$inferSelect;

// A forum thread: the title and opening post a member writes, with the replies
// underneath it stored as ordinary comments keyed on this row's id
// (`resource_type = 'thread'`). Deliberately not a second comment table — a
// forum reply is the same object as a reply under a video, so it inherits the
// nesting, the like toggle and the soft delete above rather than growing a
// parallel implementation that would drift from it.
//
// `lastActivityAt` is the feed's sort key, and it is written on every reply
// (see `lib/forums/queries.ts#touchThreadActivity`) rather than computed as
// `max(comments.created_at)` at read time: the forum's front page is ordered by
// it on every request, and a column an index can carry costs one write per
// reply to save a sort over the whole table per read. It is seeded with the
// row's own `created_at`, so a thread nobody has replied to sorts exactly where
// a thread created at that moment should — newest — rather than at whichever
// end of the index a NULL lands on.
export const forumThreads = sqliteTable(
  "forum_threads",
  {
    /** A UUID minted by the API, like every other id a reader could type. */
    id: text("id").primaryKey(),
    /** The one line that names the thread; capped at `MAX_THREAD_TITLE_LENGTH`. */
    title: text("title").notNull(),
    /** The opening post. */
    body: text("body").notNull(),
    /**
     * The board the thread is filed under — one of `FORUM_CATEGORIES` in
     * `@debate-ai/comments/forums/types`. A constant default, so the column
     * can be added to a populated table (`lib/forums/ensure-tables.ts`) and
     * every thread opened before categories existed lands in General.
     */
    category: text("category").notNull().default("general"),
    /**
     * Likes on the opening post, kept beside the row so the "top" feed can be
     * served from an index. Rewritten from a `count(*)` of
     * `forum_thread_likes` on every toggle, never incremented, so it cannot
     * drift from the rows.
     */
    likeCount: integer("like_count").notNull().default(0),
    authorId: text("author_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** Set when the author or a moderator removes the thread; the row stays, the feed skips it. */
    deletedAt: integer("deleted_at", { mode: "timestamp" }),
    /** Set while a moderator has the thread pinned to the top of its channel. */
    pinnedAt: integer("pinned_at", { mode: "timestamp" }),
    /** Set while a moderator has the thread closed to new replies. */
    lockedAt: integer("locked_at", { mode: "timestamp" }),
    /** When the author last edited the title or opening post. */
    editedAt: integer("edited_at", { mode: "timestamp" }),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    /**
     * When the thread was last posted to, which is the order the feed reads in.
     * Seeded with the row's own creation time rather than left to the column
     * default, so the two can never disagree about when a thread was opened.
     */
    lastActivityAt: integer("last_activity_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    // The feed: one page of threads, most recently posted to first, and the
    // cursor walk that pages through it. `id` is in the index for the tie-break
    // — two threads posted in the same second have no other order between them.
    activityIdx: index("idx_forum_threads_activity").on(table.lastActivityAt, table.id),
    authorIdx: index("idx_forum_threads_author").on(table.authorId, table.createdAt),
    categoryIdx: index("idx_forum_threads_category").on(table.category, table.lastActivityAt, table.id),
  }),
);

export type ForumThreadRow = typeof forumThreads.$inferSelect;

// One member's like on a thread's opening post. Replies are comments and are
// liked through `comment_likes`; this is the same shape for the thread itself.
export const forumThreadLikes = sqliteTable(
  "forum_thread_likes",
  {
    threadId: text("thread_id")
      .notNull()
      .references(() => forumThreads.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.threadId, table.userId] }),
    threadIdx: index("idx_forum_thread_likes_thread").on(table.threadId),
  }),
);

// An emoji reaction on a forum post — a thread's opening post
// (`target_type = 'thread'`, `target_id` = the thread id) or a reply
// (`'reply'`, the comment id). The composite key is the toggle: one row per
// member per emoji per post. `thread_id` is carried on every row so a thread
// read can fetch all of its reactions with one indexed lookup.
export const forumReactions = sqliteTable(
  "forum_reactions",
  {
    targetType: text("target_type").notNull(),
    targetId: text("target_id").notNull(),
    threadId: text("thread_id")
      .notNull()
      .references(() => forumThreads.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** One of `FORUM_REACTIONS` in `@debate-ai/comments/forums/types`. */
    emoji: text("emoji").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.targetType, table.targetId, table.userId, table.emoji] }),
    threadIdx: index("idx_forum_reactions_thread").on(table.threadId),
  }),
);

// A member's report of a forum post, for the moderators' queue. One open
// report per member per post (the unique index), so a reporter cannot stuff
// the queue by clicking twice.
export const forumReports = sqliteTable(
  "forum_reports",
  {
    id: text("id").primaryKey(),
    targetType: text("target_type").notNull(),
    targetId: text("target_id").notNull(),
    threadId: text("thread_id")
      .notNull()
      .references(() => forumThreads.id, { onDelete: "cascade" }),
    reporterId: text("reporter_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** One of `FORUM_REPORT_REASONS`. */
    reason: text("reason").notNull(),
    details: text("details").notNull().default(""),
    /** `open`, `resolved` (acted on) or `dismissed`. */
    status: text("status").notNull().default("open"),
    resolvedBy: text("resolved_by"),
    resolvedAt: integer("resolved_at", { mode: "timestamp" }),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    statusIdx: index("idx_forum_reports_status").on(table.status, table.createdAt),
    reporterTargetIdx: uniqueIndex("idx_forum_reports_reporter_target").on(
      table.reporterId,
      table.targetType,
      table.targetId,
    ),
  }),
);

// When a member last opened a thread, which is what makes a thread "unread":
// posted to since. Upserted by the thread page on every visit.
export const forumThreadReads = sqliteTable(
  "forum_thread_reads",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    threadId: text("thread_id")
      .notNull()
      .references(() => forumThreads.id, { onDelete: "cascade" }),
    lastReadAt: integer("last_read_at", { mode: "timestamp" }).notNull(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.userId, table.threadId] }),
  }),
);

// "Mark channel as read": a per-member watermark per channel (or `*` for every
// channel). A thread is unread only when its last activity is newer than both
// this and its own row in `forum_thread_reads`.
export const forumChannelReads = sqliteTable(
  "forum_channel_reads",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    category: text("category").notNull(),
    lastReadAt: integer("last_read_at", { mode: "timestamp" }).notNull(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.userId, table.category] }),
  }),
);

// Forums News Feed stories — debate stories shared by members or highlighted
// by Debate AI that readers can browse, filter by topic, and upvote.
// `author_id` is nullable so curated editorial stories do not depend on a user
// row existing in a freshly bootstrapped D1. `vote_count` is rewritten from a
// `count(*)` of `forum_news_story_votes` on every toggle so "Top voted" reads
// stay indexed and never drift from the vote rows.
export const forumNewsStories = sqliteTable(
  "forum_news_stories",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    summary: text("summary").notNull(),
    url: text("url"),
    sourceName: text("source_name").notNull().default("Debate AI"),
    topic: text("topic").notNull().default("community"),
    authorId: text("author_id").references(() => user.id, { onDelete: "set null" }),
    authorName: text("author_name").notNull().default("Debate AI"),
    voteCount: integer("vote_count").notNull().default(0),
    featuredAt: integer("featured_at", { mode: "timestamp" }),
    deletedAt: integer("deleted_at", { mode: "timestamp" }),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    createdIdx: index("idx_forum_news_stories_created").on(table.createdAt, table.id),
    votesIdx: index("idx_forum_news_stories_votes").on(table.voteCount, table.createdAt, table.id),
    topicIdx: index("idx_forum_news_stories_topic").on(table.topic, table.createdAt, table.id),
    authorIdx: index("idx_forum_news_stories_author").on(table.authorId, table.createdAt),
  }),
);

export type ForumNewsStoryRow = typeof forumNewsStories.$inferSelect;

// One member's upvote on a Forums News Feed story. Composite PK guarantees one
// vote per account per story and doubles as the toggle lookup.
export const forumNewsStoryVotes = sqliteTable(
  "forum_news_story_votes",
  {
    storyId: text("story_id")
      .notNull()
      .references(() => forumNewsStories.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.storyId, table.userId] }),
    storyIdx: index("idx_forum_news_story_votes_story").on(table.storyId),
  }),
);

// Practice Partners — debaters volunteering to be challenged to a virtual
// practice round, or to judge one, and the challenges between them. The wire
// format and the option lists live in `@debate-ai/practice-rounds` (src/practice-partners);
// the queries are `lib/practice-partners/queries.ts`.
//
// One profile per account, keyed on the user. The two roles are real columns
// because the board's read filters on them; the preferences are a JSON payload
// (`PracticePreferences`) because nothing queries inside them and the option
// lists will grow. A profile with both roles off stays, hidden, so switching
// back on does not cost the debater their preferences.
export const practiceProfiles = sqliteTable(
  "practice_profiles",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    asCompetitor: integer("as_competitor", { mode: "boolean" }).notNull().default(false),
    asJudge: integer("as_judge", { mode: "boolean" }).notNull().default(false),
    /** `PracticePreferences` as JSON — formats, styles, speed, level, availability, note. */
    preferences: text("preferences").notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    updatedIdx: index("idx_practice_profiles_updated").on(table.updatedAt),
  }),
);

export type PracticeProfileRow = typeof practiceProfiles.$inferSelect;

// A challenge from one debater to another, with an optional judge seat. Rows
// are never deleted by the feature — a declined or cancelled challenge is a
// status — so the history of who asked whom survives for moderation. The judge
// is `set null` on account deletion rather than cascading: losing a judge
// should empty the seat, not delete the round the two debaters agreed to.
export const practiceChallenges = sqliteTable(
  "practice_challenges",
  {
    /** A UUID minted by the API. */
    id: text("id").primaryKey(),
    challengerId: text("challenger_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    opponentId: text("opponent_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    judgeId: text("judge_id").references(() => user.id, { onDelete: "set null" }),
    /** `invited` | `confirmed`, or null with no judge. */
    judgeStatus: text("judge_status"),
    /** `pending` | `accepted` | `declined` | `cancelled`. */
    status: text("status").notNull().default("pending"),
    format: text("format").notNull(),
    topic: text("topic").notNull(),
    message: text("message").notNull().default(""),
    proposedAt: integer("proposed_at", { mode: "timestamp" }),
    /** The webcam room code everyone in the round joins. */
    roomId: text("room_id").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    challengerIdx: index("idx_practice_challenges_challenger").on(table.challengerId, table.status),
    opponentIdx: index("idx_practice_challenges_opponent").on(table.opponentId, table.status),
    judgeIdx: index("idx_practice_challenges_judge").on(table.judgeId),
    // "Rounds needing a judge": accepted, no judge, newest first.
    openIdx: index("idx_practice_challenges_open").on(table.status, table.judgeId, table.createdAt),
  }),
);

export type PracticeChallengeRow = typeof practiceChallenges.$inferSelect;

// Online Challenges — asynchronous written debates against another player or
// the AI (`packages/practice/debate-practice-drills/src/debate-challenges`). The four
// speeches are one JSON array; the rules in `rules.ts` decide who writes the
// next one. `opponent_id` is null against the AI (`opponent_kind` = 'ai'). The
// `*_claimed` flags record that each debater has collected the round's XP, so a
// second device can't collect it again. Created on demand by
// lib/debate-challenges/ensure-tables.ts (no migrations folder).
export const debateChallenges = sqliteTable(
  "debate_challenges",
  {
    /** A UUID minted by the API. */
    id: text("id").primaryKey(),
    challengerId: text("challenger_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    opponentId: text("opponent_id").references(() => user.id, { onDelete: "cascade" }),
    /** `user` | `ai`. */
    opponentKind: text("opponent_kind").notNull().default("user"),
    /** `novice` | `varsity` | `champion` against the AI, else null. */
    aiLevel: text("ai_level"),
    format: text("format").notNull(),
    topic: text("topic").notNull(),
    note: text("note").notNull().default(""),
    /** `aff` | `neg`. */
    challengerSide: text("challenger_side").notNull(),
    /** `pending` | `active` | `judging` | `complete` | `declined` | `cancelled` | `expired`. */
    status: text("status").notNull().default("pending"),
    /** JSON array of `{ side, authorId, text, submittedAt }`. */
    speeches: text("speeches").notNull().default("[]"),
    deadlineAt: integer("deadline_at", { mode: "timestamp" }),
    winnerSide: text("winner_side"),
    /** `judge` | `forfeit` | `concession`. */
    decisionMethod: text("decision_method"),
    decision: text("decision").notNull().default(""),
    challengerClaimed: integer("challenger_claimed", { mode: "boolean" }).notNull().default(false),
    opponentClaimed: integer("opponent_claimed", { mode: "boolean" }).notNull().default(false),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    completedAt: integer("completed_at", { mode: "timestamp" }),
  },
  (table) => ({
    challengerIdx: index("idx_debate_challenges_challenger").on(table.challengerId, table.status),
    opponentIdx: index("idx_debate_challenges_opponent").on(table.opponentId, table.status),
    opponentKindStatusIdx: index("idx_debate_challenges_opponent_kind_status").on(
      table.opponentKind,
      table.status,
    ),
  }),
);

export type DebateChallengeRow = typeof debateChallenges.$inferSelect;

/**
 * Rebuttal Playlists drills (`debate-practice-rounds`' `rebuttal-playlists/`):
 * two debaters each redo one side's last rebuttal of the same recorded round
 * from a curated playlist, then the AI judge decides. The partner is another
 * account, the AI (`partner_kind = 'ai'`, `partner_id` null), or nobody yet
 * while the drill waits for one. Created on first use by
 * `lib/rebuttal-drills/ensure-tables.ts`.
 */
export const rebuttalDrills = sqliteTable(
  "rebuttal_drills",
  {
    /** A UUID minted by the API. */
    id: text("id").primaryKey(),
    playlistId: text("playlist_id").notNull(),
    /** YouTube id of the round, from the playlist. */
    videoId: text("video_id").notNull(),
    format: text("format").notNull(),
    /** The video's title, standing in for the resolution. */
    topic: text("topic").notNull(),
    creatorId: text("creator_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** `aff` | `neg` — the side the starter redoes. */
    creatorSide: text("creator_side").notNull(),
    partnerId: text("partner_id").references(() => user.id, { onDelete: "cascade" }),
    /** `none` (waiting) | `user` | `ai`. */
    partnerKind: text("partner_kind").notNull().default("none"),
    /** `waiting` | `writing` | `judging` | `complete` | `cancelled`. */
    status: text("status").notNull().default("waiting"),
    creatorText: text("creator_text").notNull().default(""),
    partnerText: text("partner_text").notNull().default(""),
    creatorCoachUses: integer("creator_coach_uses").notNull().default(0),
    partnerCoachUses: integer("partner_coach_uses").notNull().default(0),
    winnerSide: text("winner_side"),
    decision: text("decision").notNull().default(""),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    completedAt: integer("completed_at", { mode: "timestamp" }),
  },
  (table) => ({
    creatorIdx: index("idx_rebuttal_drills_creator").on(table.creatorId, table.status),
    partnerIdx: index("idx_rebuttal_drills_partner").on(table.partnerId, table.status),
    openIdx: index("idx_rebuttal_drills_open").on(table.status, table.videoId),
  }),
);

export type RebuttalDrillRow = typeof rebuttalDrills.$inferSelect;

/**
 * Rebuttal Redos — after a round, the judge gives each debater an AI-drafted
 * assignment to redo their last rebuttal, adds their own instructions, and
 * reviews the recorded redo later. One row per debater per round per judge.
 * Rules and wire format: `@debate-ai/practice-rounds` (src/rebuttal-redos);
 * queries: `lib/rebuttal-redos/store.ts`; created on first use by
 * `lib/rebuttal-redos/ensure-tables.ts`. Fiat points are counted from these
 * rows, never stored apart from them.
 */
export const rebuttalRedos = sqliteTable(
  "rebuttal_redos",
  {
    /** A UUID minted by the API. */
    id: text("id").primaryKey(),
    /** `<judgeId>:<round id in the judge's round store>`. */
    roundKey: text("round_key").notNull(),
    roundTitle: text("round_title").notNull().default(""),
    format: text("format").notNull(),
    judgeId: text("judge_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** The debater's email as written on the round; how the redo finds them. */
    studentEmail: text("student_email").notNull(),
    /** Filled once an account with that email exists. */
    studentId: text("student_id").references(() => user.id, { onDelete: "cascade" }),
    /** `aff` | `neg`. */
    side: text("side").notNull(),
    /** "2NR", "1AR", "Final Focus"… */
    speech: text("speech").notNull(),
    aiInstructions: text("ai_instructions").notNull().default(""),
    judgeInstructions: text("judge_instructions").notNull().default(""),
    timeLimitSeconds: integer("time_limit_seconds").notNull().default(300),
    dueAt: integer("due_at", { mode: "timestamp" }),
    /** `draft` | `assigned` | `submitted` | `reviewed` | `skipped`. */
    status: text("status").notNull().default("draft"),
    submissionText: text("submission_text").notNull().default(""),
    /** R2 key of the recording in ROUND_RECORDINGS, once uploaded. */
    audioKey: text("audio_key"),
    submittedAt: integer("submitted_at", { mode: "timestamp" }),
    feedback: text("feedback").notNull().default(""),
    rating: integer("rating"),
    reviewedAt: integer("reviewed_at", { mode: "timestamp" }),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    roundIdx: index("idx_rebuttal_redos_round").on(table.roundKey),
    judgeIdx: index("idx_rebuttal_redos_judge").on(table.judgeId, table.status),
    studentIdx: index("idx_rebuttal_redos_student").on(table.studentId, table.status),
    emailIdx: index("idx_rebuttal_redos_email").on(table.studentEmail),
  }),
);

export type RebuttalRedoRow = typeof rebuttalRedos.$inferSelect;

// Topic Sign-ups (`debate-practice-rounds`' `topic-signups/`): every listed
// resolution links to a board at `/practice/debates?section=topics`, keyed by
// `topic_key` (the normalized resolution text, `topicKey` in
// `@debate-ai/rankings/src/topics/topic-signup-link`). Sign-ups to debate or
// research it, research squads for it and their members, and the research
// notes anyone adds. Created on first use by `lib/topic-signups/ensure-tables.ts`.

/** One account's sign-up for one topic. */
export const topicSignups = sqliteTable(
  "topic_signups",
  {
    id: text("id").primaryKey(),
    topicKey: text("topic_key").notNull(),
    topicText: text("topic_text").notNull(),
    format: text("format"),
    source: text("source"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** `debate` | `research`. */
    role: text("role").notNull().default("debate"),
    /** `either` | `aff` | `neg`. */
    side: text("side").notNull().default("either"),
    note: text("note").notNull().default(""),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    topicUserIdx: uniqueIndex("idx_topic_signups_topic_user").on(table.topicKey, table.userId),
  }),
);

export type TopicSignupRow = typeof topicSignups.$inferSelect;

/** A research squad for one topic. */
export const topicSquads = sqliteTable(
  "topic_squads",
  {
    id: text("id").primaryKey(),
    topicKey: text("topic_key").notNull(),
    topicText: text("topic_text").notNull(),
    format: text("format"),
    source: text("source"),
    name: text("name").notNull(),
    about: text("about").notNull().default(""),
    creatorId: text("creator_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    topicIdx: index("idx_topic_squads_topic").on(table.topicKey),
  }),
);

export type TopicSquadRow = typeof topicSquads.$inferSelect;

/** One member of one research squad (the starter included). */
export const topicSquadMembers = sqliteTable(
  "topic_squad_members",
  {
    id: text("id").primaryKey(),
    squadId: text("squad_id")
      .notNull()
      .references(() => topicSquads.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    joinedAt: integer("joined_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    squadUserIdx: uniqueIndex("idx_topic_squad_members_squad_user").on(table.squadId, table.userId),
  }),
);

export type TopicSquadMemberRow = typeof topicSquadMembers.$inferSelect;

/** New information added to one topic's board. */
export const topicNotes = sqliteTable(
  "topic_notes",
  {
    id: text("id").primaryKey(),
    topicKey: text("topic_key").notNull(),
    topicText: text("topic_text").notNull(),
    format: text("format"),
    source: text("source"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** `evidence` | `argument` | `link` | `question`. */
    kind: text("kind").notNull().default("argument"),
    title: text("title").notNull().default(""),
    url: text("url"),
    body: text("body").notNull().default(""),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    topicIdx: index("idx_topic_notes_topic").on(table.topicKey, table.createdAt),
    userIdx: index("idx_topic_notes_user").on(table.userId, table.createdAt),
  }),
);

export type TopicNoteRow = typeof topicNotes.$inferSelect;

// Judge Pool — judges offering to be hired for tournament weekends, and the
// hire requests organizers send them. The wire format, the option lists and
// the season weekends live in `@debate-ai/practice-rounds` (src/judge-pool); the queries
// are `lib/judge-pool/queries.ts`. Shipped to D1 by
// `packages/platform/debate-webview/migrations/0001_judge_pool.sql`.
//
// One listing per account. `active` is a real column because the pool's read
// filters on it; the lists are JSON (`weekends` holds Saturday ISO keys from
// the circuit calendar) because nothing queries inside them and the pool is
// small enough to filter after the read.
export const judgePoolListings = sqliteTable(
  "judge_pool_listings",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    active: integer("active", { mode: "boolean" }).notNull().default(true),
    /** JSON array of Saturday ISO keys — up to three upcoming season weekends. */
    weekends: text("weekends").notNull().default("[]"),
    /** JSON array of US postal codes. */
    states: text("states").notNull().default("[]"),
    canTravel: integer("can_travel", { mode: "boolean" }).notNull().default(false),
    /** JSON array of practice format ids. */
    formats: text("formats").notNull().default("[]"),
    philosophy: text("philosophy").notNull().default(""),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    activeIdx: index("idx_judge_pool_listings_active").on(table.active, table.updatedAt),
  }),
);

export type JudgePoolListingRow = typeof judgePoolListings.$inferSelect;

// An organizer asking a listed judge to judge their tournament on one weekend.
// Never deleted by the feature — a declined or cancelled request is a status.
// No payment is taken; `offer` is the organizer's own line of text.
export const judgeHireRequests = sqliteTable(
  "judge_hire_requests",
  {
    /** A UUID minted by the API. */
    id: text("id").primaryKey(),
    organizerId: text("organizer_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    judgeId: text("judge_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    tournamentName: text("tournament_name").notNull(),
    /** Saturday ISO key of the weekend. */
    weekend: text("weekend").notNull(),
    offer: text("offer").notNull().default(""),
    message: text("message").notNull().default(""),
    /** `pending` | `accepted` | `declined` | `cancelled`. */
    status: text("status").notNull().default("pending"),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    organizerIdx: index("idx_judge_hire_requests_organizer").on(table.organizerId, table.status),
    judgeIdx: index("idx_judge_hire_requests_judge").on(table.judgeId, table.status),
  }),
);

export type JudgeHireRequestRow = typeof judgeHireRequests.$inferSelect;

// Prediction markets — play-money *and* real-money betting on debates,
// tournament winners and team rating moves. The pricing and settlement rules
// are the `debate-predictions` package; the queries are
// `lib/predictions/queries.ts`. These tables also ship as
// `packages/tournaments/debate-predictions/migrations/`, which the deploy's
// `migrate-d1.ts` applies, so they reach D1 from a fresh checkout.
//
// Play money: one wallet per account, created with the starting grant on first
// visit; points are never bought or cashed out. Real money (`currency =
// 'usd'`): stakes debit the shared file-market `wallets` balance (cents),
// funded with the $10 Stripe Payment Link.
export const predictionWallets = sqliteTable(
  "prediction_wallets",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    balance: integer("balance").notNull(),
    grantedAt: integer("granted_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    balanceIdx: index("idx_prediction_wallets_balance").on(table.balance),
  }),
);

export type PredictionWalletRow = typeof predictionWallets.$inferSelect;

// One market. `outcomes` is the `MarketOutcome[]` list and `shares` the LMSR
// share vector in the same order, both JSON; `version` is bumped by every bet
// so two bets priced off the same share vector cannot both land. `source`
// says where the result comes from (`MarketSource`, JSON). `currency` is
// `play` (points) or `usd` (cents from the file-market wallet).
export const predictionMarkets = sqliteTable(
  "prediction_markets",
  {
    /** A UUID minted by the API. */
    id: text("id").primaryKey(),
    /** `debate` | `tournament` | `rating`. */
    kind: text("kind").notNull(),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    creatorId: text("creator_id").references(() => user.id, { onDelete: "set null" }),
    /** `open` | `resolved` | `void`. */
    status: text("status").notNull().default("open"),
    /** `play` | `usd`. */
    currency: text("currency").notNull().default("play"),
    outcomes: text("outcomes").notNull(),
    shares: text("shares").notNull(),
    liquidity: real("liquidity").notNull(),
    version: integer("version").notNull().default(0),
    /** Total stake volume (points or cents, matching `currency`). */
    volume: integer("volume").notNull().default(0),
    source: text("source").notNull(),
    closesAt: integer("closes_at", { mode: "timestamp" }).notNull(),
    resolvedOutcome: text("resolved_outcome"),
    resolvedAt: integer("resolved_at", { mode: "timestamp" }),
    resolutionNote: text("resolution_note"),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    statusIdx: index("idx_prediction_markets_status").on(table.status, table.closesAt),
    creatorIdx: index("idx_prediction_markets_creator").on(table.creatorId, table.status),
    currencyIdx: index("idx_prediction_markets_currency").on(table.currency, table.status, table.closesAt),
  }),
);

export type PredictionMarketRow = typeof predictionMarkets.$inferSelect;

// One bet: `stake` points bought `shares` shares of `outcome_id`. `payout` is
// filled when the market settles (0 for a losing bet). Bets are never deleted
// by the feature, so a settled market keeps its history.
export const predictionBets = sqliteTable(
  "prediction_bets",
  {
    /** A UUID minted by the API. */
    id: text("id").primaryKey(),
    marketId: text("market_id")
      .notNull()
      .references(() => predictionMarkets.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    outcomeId: text("outcome_id").notNull(),
    stake: integer("stake").notNull(),
    shares: real("shares").notNull(),
    payout: integer("payout"),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    marketIdx: index("idx_prediction_bets_market").on(table.marketId, table.userId),
    userIdx: index("idx_prediction_bets_user").on(table.userId, table.createdAt),
  }),
);

export type PredictionBetRow = typeof predictionBets.$inferSelect;

// One signed-in user's pick in the next-season topic-area poll on
// /topics. Keyed on (season, user), so a user holds one vote per
// season and voting again overwrites it rather than adding a second row. `area`
// is a topic-area name from @debate-ai/videos' areas.json, checked by the
// API before it is written. Created by packages/videos/debate-videos/migrations.
// Superseded by `topicAreaRankings` (ranked ballots), which copied these rows
// in as first choices; nothing reads or writes this table any more.
export const topicAreaVotes = sqliteTable(
  "topic_area_votes",
  {
    season: integer("season").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    area: text("area").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.season, table.userId] }),
  }),
);

export type TopicAreaVoteRow = typeof topicAreaVotes.$inferSelect;

// Ranked ballots in the next-season topic-area poll (/topics):
// one row per choice, so a ballot is up to five rows (rank 1 = first choice)
// for one (season, user). Casting a new ballot deletes the user's rows for
// that season and writes the new ones. `area` is a topic-area name checked by
// the API. `format` is the format the voter debates (ndt, policy, ld or pf),
// the same on every row of a ballot, so results can be split by format; it is
// null on ballots cast before the format question. Replaces `topic_area_votes`
// (single-choice), whose rows were copied in as first choices. Created by
// packages/videos/debate-videos/migrations.
export const topicAreaRankings = sqliteTable(
  "topic_area_rankings",
  {
    season: integer("season").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    rank: integer("rank").notNull(),
    area: text("area").notNull(),
    format: text("format"),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.season, table.userId, table.rank] }),
    seasonIdx: index("idx_topic_area_rankings_season").on(table.season),
  }),
);

export type TopicAreaRankingRow = typeof topicAreaRankings.$inferSelect;

// A signed-in user following a team or school profile (both at
// `/@<handle>`). Keyed on (user, kind, slug), so following twice is a
// no-op and a profile's follower count is a count of its rows. `kind` is
// "team" or "school" and `slug` is the profile's URL segment, both checked by
// the API before they are written; `name` is the display name at follow time,
// so the news feed can label a follow without loading the rankings first.
// Created by packages/videos/debate-videos/migrations.
export const profileFollows = sqliteTable(
  "profile_follows",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.userId, table.kind, table.slug] }),
    targetIdx: index("idx_profile_follows_target").on(table.kind, table.slug),
  }),
);

export type ProfileFollowRow = typeof profileFollows.$inferSelect;

// One signed-in user's ballot on a round or redo video. Keyed on (video, user)
// so voting again replaces the earlier ballot. `side` is aff or neg; `reason`
// is the voter's written why, returned only to that user. No display name is
// stored. Created by apps/debate-web/migrations/0021_round_video_votes.sql.
export const roundVideoVotes = sqliteTable(
  "round_video_votes",
  {
    videoId: text("video_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    side: text("side").notNull(),
    reason: text("reason").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.videoId, table.userId] }),
    videoIdx: index("idx_round_video_votes_video").on(table.videoId),
  }),
);

export type RoundVideoVoteRow = typeof roundVideoVotes.$inferSelect;

// ── School ownership (claims, profiles, rosters) ─────────────────────────
// A user claims to coach or run a school's program from Settings → Debate Account → My school;
// a moderator approves or rejects the claim in /admin, and an approved claim
// makes that user an owner of the school's page. All three tables are created
// by packages/videos/debate-videos/migrations/0004_school_claims.sql; the request
// rules live in packages/rankings/debate-rankings/src/schools/school-claims.ts and
// the queries in apps/debate-ai.com/lib/school-claims/queries.ts.

// A school page's own data, beyond what the rankings say: the display name
// (for a school a user created that no ranking lists yet) and its logo.
// `slug` is the school's `/@<handle>` segment, from `schoolHandle(name)`.
export const schoolProfiles = sqliteTable("school_profiles", {
  slug: text("slug").primaryKey(),
  name: text("name").notNull(),
  /** A `data:image/…;base64,` URL, capped by the API; null when unset. */
  logo: text("logo"),
  /** City the page shows under the school's name, set by its owners or staff. */
  city: text("city"),
  /** Two-letter US state the page shows; null falls back to the state the school's name and records give. */
  state: text("state"),
  /** The user whose claim created the school, when it was not on any list. */
  createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`),
  updatedAt: integer("updated_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`),
});

export type SchoolProfileRow = typeof schoolProfiles.$inferSelect;

// One user's claim to be a school's coach or administrator. `status` moves
// `awaiting_email` (a code was sent to `school_email`) → `pending` (waiting on
// a moderator) → `approved` or `rejected`. An approved claim is what makes the
// user an owner of the school. `code_hash` is the SHA-256 of the emailed code
// salted with the claim id, never the code itself.
export const schoolClaims = sqliteTable(
  "school_claims",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    schoolSlug: text("school_slug").notNull(),
    schoolName: text("school_name").notNull(),
    /** True when the claimant created the school rather than picking it from the list. */
    isNewSchool: integer("is_new_school", { mode: "boolean" }).notNull().default(false),
    /** `coach` or `admin`. */
    role: text("role").notNull(),
    schoolEmail: text("school_email"),
    emailVerified: integer("email_verified", { mode: "boolean" }).notNull().default(false),
    codeHash: text("code_hash"),
    codeExpiresAt: integer("code_expires_at", { mode: "timestamp" }),
    codeAttempts: integer("code_attempts").notNull().default(0),
    explanation: text("explanation"),
    status: text("status").notNull(),
    reviewedBy: text("reviewed_by"),
    reviewNote: text("review_note"),
    reviewedAt: integer("reviewed_at", { mode: "timestamp" }),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    userIdx: index("idx_school_claims_user").on(table.userId),
    schoolIdx: index("idx_school_claims_school").on(table.schoolSlug, table.status),
    statusIdx: index("idx_school_claims_status").on(table.status),
  }),
);

export type SchoolClaimRow = typeof schoolClaims.$inferSelect;

// The teams and students a school's owner lists as part of the school.
// `kind` is `team` or `student`; `email` is an optional contact for a student.
export const schoolMembers = sqliteTable(
  "school_members",
  {
    id: text("id").primaryKey(),
    schoolSlug: text("school_slug").notNull(),
    kind: text("kind").notNull(),
    name: text("name").notNull(),
    email: text("email"),
    addedBy: text("added_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    schoolIdx: index("idx_school_members_school").on(table.schoolSlug, table.kind),
  }),
);

export type SchoolMemberRow = typeof schoolMembers.$inferSelect;

// Messages left on a school page for its coaches/owners. Any signed-in user
// may POST one; owners (approved claims) and staff read them on the school
// page. DDL also ships as `migrations/0009_school_messages.sql` and
// `lib/school-claims/ensure-message-tables.ts` for live D1.
export const schoolMessages = sqliteTable(
  "school_messages",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    schoolSlug: text("school_slug").notNull(),
    senderId: text("sender_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    /** When an owner first opened/read this message. */
    readAt: integer("read_at", { mode: "timestamp" }),
  },
  (table) => ({
    schoolCreatedIdx: index("idx_school_messages_school_created").on(table.schoolSlug, table.createdAt),
    schoolUnreadIdx: index("idx_school_messages_school_unread").on(table.schoolSlug, table.readAt),
  }),
);

export type SchoolMessageRow = typeof schoolMessages.$inferSelect;

// ── File market (packages/community/debate-file-market) ─────────────────────────────
// Selling research files for real-money wallet balance. All four tables are
// created by packages/community/debate-file-market/migrations; lib/market/__tests__
// checks the two stay in step. Money is whole US cents.

// One wallet per account, created at zero on first use. `balance_cents` only
// moves through `lib/market/queries.ts`, and every move is also written to
// `wallet_transactions`.
export const wallets = sqliteTable("wallets", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  balanceCents: integer("balance_cents").notNull().default(0),
  updatedAt: integer("updated_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`),
});

export type WalletRow = typeof wallets.$inferSelect;

// The wallet ledger: a top-up (`topup`, positive), a purchase (`purchase`,
// negative), a sale (`sale`, positive), or a referral credit
// (`referral_reward` / `referral_welcome`, positive). `ref` is unique, which
// is what makes a Stripe top-up credit exactly once however often its webhook
// is delivered (`stripe:<checkout session id>`); a purchase and its sale use
// `purchase:<listing>:<buyer>` and `sale:<listing>:<buyer>`; referral awards
// use `referral-reward:<referral id>` and `referral-welcome:<referral id>`.
export const walletTransactions = sqliteTable(
  "wallet_transactions",
  {
    /** A UUID minted by the API. */
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    amountCents: integer("amount_cents").notNull(),
    ref: text("ref").notNull(),
    listingId: text("listing_id"),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    refIdx: uniqueIndex("idx_wallet_transactions_ref").on(table.ref),
    userIdx: index("idx_wallet_transactions_user").on(table.userId, table.createdAt),
  }),
);

export type WalletTransactionRow = typeof walletTransactions.$inferSelect;

// ── Referral credits (Give $5, Get $5) ─────────────────────────────────────
// A shareable code per account, and one referral row per friend who signed up
// with that code. Wallet credits are awarded when the friend claims the code
// at signup (`lib/referrals/queries.ts`): $5 to the referrer and a $5 welcome
// bonus to the friend. Caps: 10 successful rewards per referrer, and $150 of
// referral credits distributed globally per UTC month. The Stripe webhook
// still redeems legacy pending rows once the friend is past trial (`active`).
// Ledger kinds on `wallet_transactions` are `referral_reward` and
// `referral_welcome`.

export const referralCodes = sqliteTable(
  "referral_codes",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    /** Short shareable code (A–Z / 2–9), unique across accounts. */
    code: text("code").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    codeIdx: uniqueIndex("idx_referral_codes_code").on(table.code),
  }),
);

export type ReferralCodeRow = typeof referralCodes.$inferSelect;

export const referrals = sqliteTable(
  "referrals",
  {
    id: text("id").primaryKey(),
    referrerUserId: text("referrer_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** The friend who signed up with the referrer's code. One referral per friend. */
    refereeUserId: text("referee_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    /** `pending` until signup credits apply (or a legacy pending row pays out); then `rewarded`. */
    status: text("status").notNull().default("pending"),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    rewardedAt: integer("rewarded_at", { mode: "timestamp" }),
  },
  (table) => ({
    refereeIdx: uniqueIndex("idx_referrals_referee").on(table.refereeUserId),
    referrerIdx: index("idx_referrals_referrer").on(table.referrerUserId, table.status),
  }),
);

export type ReferralRow = typeof referrals.$inferSelect;


// A file for sale. `content` and `format` are a snapshot of the seller's
// `documents` row taken when it was listed (or relisted), so later edits to
// the seller's own copy don't change what buyers already paid for until the
// seller chooses "Sell…" again. `outline` is the free preview: a JSON
// `OutlineEntry[]` of the file's headings, no card text. One listing per
// seller document (`document_id`); stopping a sale sets `active` false rather
// than deleting, so buyers keep access.
export const fileListings = sqliteTable(
  "file_listings",
  {
    /** A UUID minted by the API. */
    id: text("id").primaryKey(),
    sellerId: text("seller_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    documentId: integer("document_id").references(() => documents.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    outline: text("outline").notNull().default("[]"),
    content: text("content").notNull().default(""),
    format: text("format").notNull().default("html"),
    priceCents: integer("price_cents").notNull(),
    active: integer("active", { mode: "boolean" }).notNull().default(true),
    sales: integer("sales").notNull().default(0),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    documentIdx: uniqueIndex("idx_file_listings_document").on(table.documentId),
    activeIdx: index("idx_file_listings_active").on(table.active, table.updatedAt),
    sellerIdx: index("idx_file_listings_seller").on(table.sellerId),
  }),
);

export type FileListingRow = typeof fileListings.$inferSelect;

// Who bought what, at the price they paid. Keyed on (listing, buyer), so a
// file can't be bought twice.
export const filePurchases = sqliteTable(
  "file_purchases",
  {
    listingId: text("listing_id")
      .notNull()
      .references(() => fileListings.id, { onDelete: "cascade" }),
    buyerId: text("buyer_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    priceCents: integer("price_cents").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.listingId, table.buyerId] }),
    buyerIdx: index("idx_file_purchases_buyer").on(table.buyerId, table.createdAt),
  }),
);

export type FilePurchaseRow = typeof filePurchases.$inferSelect;

// ── Research publishers (packages/community/debate-file-market/src/publishers.ts) ──
// A research group with its own page at /research/publishers/<slug>, a
// monthly subscription price, and publication details on its owner's files.
// lib/market/publishers.ts creates all three tables on first use (CREATE
// TABLE IF NOT EXISTS), since the app ships no migrations; its test checks
// that DDL against these declarations.

// One publisher. `students` is a JSON string array; `price_cents` is the
// monthly subscription price, 0 for free.
export const researchPublishers = sqliteTable(
  "research_publishers",
  {
    /** A UUID minted by the API. */
    id: text("id").primaryKey(),
    slug: text("slug").notNull(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    researchGroup: text("research_group").notNull().default(""),
    students: text("students").notNull().default("[]"),
    years: text("years").notNull().default(""),
    website: text("website").notNull().default(""),
    priceCents: integer("price_cents").notNull().default(0),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    slugIdx: uniqueIndex("idx_research_publishers_slug").on(table.slug),
    ownerIdx: index("idx_research_publishers_owner").on(table.ownerId),
  }),
);

export type ResearchPublisherRow = typeof researchPublishers.$inferSelect;

// A reader's subscription to a publisher: one row per (publisher, reader),
// whose `expires_at` moves forward a month each time they pay. Renewing is
// only possible once it has lapsed, which is what keeps two racing clicks
// from both being charged.
export const researchPublisherSubscriptions = sqliteTable(
  "research_publisher_subscriptions",
  {
    publisherId: text("publisher_id")
      .notNull()
      .references(() => researchPublishers.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    priceCents: integer("price_cents").notNull().default(0),
    startedAt: integer("started_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.publisherId, table.userId] }),
    userIdx: index("idx_research_publisher_subscriptions_user").on(table.userId),
  }),
);

// The publication details of one of a reader's own files: the publisher it
// is published under, the research group, the student authors (JSON string
// array), the seasons it covers and its publication date (`YYYY-MM-DD`). The
// file's author stays on `documents.author`.
export const documentMetadata = sqliteTable(
  "document_metadata",
  {
    documentId: integer("document_id")
      .primaryKey()
      .references(() => documents.id, { onDelete: "cascade" }),
    publisherId: text("publisher_id").references(() => researchPublishers.id, { onDelete: "set null" }),
    researchGroup: text("research_group").notNull().default(""),
    students: text("students").notNull().default("[]"),
    years: text("years").notNull().default(""),
    publishedOn: text("published_on").notNull().default(""),
    summary: text("summary").notNull().default(""),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    publisherIdx: index("idx_document_metadata_publisher").on(table.publisherId),
  }),
);

export type DocumentMetadataRow = typeof documentMetadata.$inferSelect;

// Judge paradigms — the cache of Tabroom judges' paradigms and judging
// records, and the paradigms judges write here themselves. The wire format
// and checks live in `@debate-ai/tournaments/judge-paradigms`; the queries are
// `lib/judge-paradigms/queries.ts`. Shipped to D1 by
// `packages/platform/debate-webview/migrations/0002_judge_paradigms.sql`.
//
// `judge_paradigms` is keyed by Tabroom person id. `record` and
// `certifications` are JSON because the dialog reads them whole; `first` and
// `last` are lower-cased name keys for finding a judge whose pairing carries
// no id. A row whose fetch failed is kept with `status` set, so the sync
// doesn't retry it every batch.
export const judgeParadigms = sqliteTable(
  "judge_paradigms",
  {
    personId: integer("person_id").primaryKey(),
    name: text("name").notNull().default(""),
    first: text("first").notNull().default(""),
    last: text("last").notNull().default(""),
    paradigmHtml: text("paradigm_html"),
    lastReviewed: text("last_reviewed"),
    /** JSON array of `JudgeRecordRow`. */
    record: text("record").notNull().default("[]"),
    rounds: integer("rounds").notNull().default(0),
    /** JSON array of `{ label, description }`. */
    certifications: text("certifications").notNull().default("[]"),
    /** `tabroom-api` or `tabroom-page`. */
    source: text("source").notNull().default("tabroom-api"),
    /** `ok`, `not-found` or `error`. */
    status: text("status").notNull().default("ok"),
    error: text("error"),
    syncedAt: integer("synced_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    nameIdx: index("idx_judge_paradigms_name").on(table.last, table.first),
    syncedIdx: index("idx_judge_paradigms_synced").on(table.syncedAt),
  }),
);

export type JudgeParadigmRow = typeof judgeParadigms.$inferSelect;

// One row per sync job (`id` "tabroom"): how far the admin sync's walk over
// Tabroom's paradigm search has got, so batches resume where the last left off.
export const judgeParadigmSync = sqliteTable("judge_paradigm_sync", {
  id: text("id").primaryKey(),
  discoveryOffset: integer("discovery_offset").notNull().default(0),
  discoveryDone: integer("discovery_done", { mode: "boolean" }).notNull().default(false),
  lastRunAt: integer("last_run_at", { mode: "timestamp" }),
  lastError: text("last_error"),
});

// A judge's own paradigm, one per account, written in the paradigm editor.
// It replaces their Tabroom paradigm in the judge dialog only once `verified`:
// the account proved it is `tabroom_person_id` by putting `verify_code` in
// that Tabroom paradigm, or an admin confirmed it.
export const judgeOwnParadigms = sqliteTable(
  "judge_own_paradigms",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    tabroomPersonId: integer("tabroom_person_id"),
    verified: integer("verified", { mode: "boolean" }).notNull().default(false),
    verifyCode: text("verify_code").notNull(),
    markdown: text("markdown").notNull().default(""),
    /** The Markdown rendered and sanitized. */
    html: text("html").notNull().default(""),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    personIdx: index("idx_judge_own_paradigms_person").on(table.tabroomPersonId, table.verified),
  }),
);

export type JudgeOwnParadigmRow = typeof judgeOwnParadigms.$inferSelect;

/**
 * A judge's certification quiz standing (`/practice/paradigm#certify`), one
 * row per account. Graded server-side against
 * `@debate-ai/tournaments/judge-paradigms/certification`. Shown in the judge
 * dialog's Qualifications only when the account's `judge_own_paradigms` link
 * is verified. Created at runtime by lib/judge-paradigms/certification.ts.
 */
export const judgeCertifications = sqliteTable("judge_certifications", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  /** Question-set version of the last attempt. */
  version: integer("version").notNull(),
  score: integer("score").notNull(),
  total: integer("total").notNull(),
  attempts: integer("attempts").notNull().default(0),
  /** First pass; stays set after a later failed attempt. */
  certifiedAt: integer("certified_at", { mode: "timestamp" }),
  /** Score and version of the pass that `certifiedAt` records. */
  passedScore: integer("passed_score"),
  passedTotal: integer("passed_total"),
  passedVersion: integer("passed_version"),
  updatedAt: integer("updated_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`),
});

export type JudgeCertificationRow = typeof judgeCertifications.$inferSelect;

// ─── Collaboration relay ─────────────────────────────────────────────
// The Debate Editor's card sharing (Send / Receive pills) and real-time
// co-editing, served by this app instead of the Debate Decoded relay and
// authorized by the signed-in account (`lib/collab-relay`, mounted at
// `/api/collab-relay`). Every blob is end-to-end encrypted by the editor
// before it gets here; the server only ever stores and forwards ciphertext.
// Created by `packages/platform/debate-webview/migrations/0003_collab_relay.sql`.
// Times are epoch milliseconds (presence and the live stream need better
// than whole seconds).

/** One co-editing session ("room"): who opened it, the guest pass that lets
 *  a signed-out invitee join, and where the stored snapshot stands. */
export const collabRelayRooms = sqliteTable(
  "collab_relay_rooms",
  {
    roomId: text("room_id").primaryKey(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    guestPass: text("guest_pass").notNull(),
    /** Highest update seq the stored snapshot covers; 0 = no snapshot. */
    snapshotCovers: integer("snapshot_covers").notNull().default(0),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
    /** Set when the host ends the session; the room then answers 410. */
    endedAt: integer("ended_at"),
  },
  (table) => ({
    ownerIdx: index("idx_collab_relay_rooms_owner").on(table.ownerId),
    updatedIdx: index("idx_collab_relay_rooms_updated").on(table.updatedAt),
  }),
);

/** A room's update log and snapshot, as base64 text split into parts small
 *  enough for one D1 row. `kind` is `u` (an update, `seq` = its sequence
 *  number) or `s` (the snapshot, `seq` = the seq it covers through). */
export const collabRelayBlobs = sqliteTable(
  "collab_relay_blobs",
  {
    roomId: text("room_id").notNull(),
    kind: text("kind").notNull(),
    seq: integer("seq").notNull(),
    part: integer("part").notNull(),
    /** How many parts make up this blob (the same on every part). */
    parts: integer("parts").notNull(),
    data: text("data").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.roomId, table.kind, table.seq, table.part] }),
  }),
);

/** Cursor / selection frames, kept for a few seconds so the live stream can
 *  forward them to the other participants. */
export const collabRelayPresence = sqliteTable(
  "collab_relay_presence",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    roomId: text("room_id").notNull(),
    /** The sender's stream id, so its own frames are not echoed back. */
    fromSid: text("from_sid").notNull().default(""),
    data: text("data").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (table) => ({
    roomIdx: index("idx_collab_relay_presence_room").on(table.roomId, table.id),
  }),
);

/** Which account a card-sharing mailbox (a pairing code's routing id)
 *  belongs to: the first account that reads it claims it, and only that
 *  account can read or clear it afterwards. */
export const collabRelayMailboxes = sqliteTable("collab_relay_mailboxes", {
  recipient: text("recipient").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  createdAt: integer("created_at").notNull(),
});

/** Sealed cards waiting in a mailbox until the recipient's editor picks them
 *  up (and deletes them), or they expire. */
export const collabRelayMessages = sqliteTable(
  "collab_relay_messages",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    msgId: text("msg_id").notNull(),
    recipient: text("recipient").notNull(),
    senderId: text("sender_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** The sealed bundle (`{ v, epk, iv, ct, tag, sentAt }`) as JSON. */
    body: text("body").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (table) => ({
    msgIdx: uniqueIndex("idx_collab_relay_messages_msg").on(table.msgId),
    recipientIdx: index("idx_collab_relay_messages_recipient").on(table.recipient, table.id),
  }),
);

/** Everyone credited in a byline on a References page card: a person or an
 *  organization. Built from the docs by `.github/scripts/sync-authors.ts`
 *  (`lib/authors/`), so the rows are a projection of the MDX, not user data.
 *  `slug` is the `/authors/<slug>` URL segment. */
export const authors = sqliteTable(
  "authors",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    sortName: text("sort_name").notNull(),
    /** Lowercase ASCII `given family`, for LIKE searches. */
    normalizedName: text("normalized_name").notNull(),
    kind: text("kind").notNull().default("person"),
    qualifications: text("qualifications").notNull().default(""),
    /** JSON array of other spellings that were merged into this author. */
    aliases: text("aliases").notNull().default("[]"),
    cardCount: integer("card_count").notNull().default(0),
    quoteCount: integer("quote_count").notNull().default(0),
    firstYear: integer("first_year"),
    lastYear: integer("last_year"),
  },
  (table) => ({
    slugIdx: uniqueIndex("idx_authors_slug").on(table.slug),
    rankIdx: index("idx_authors_rank").on(table.cardCount, table.quoteCount),
    nameIdx: index("idx_authors_normalized_name").on(table.normalizedName),
  }),
);

/** One evidence card (a References page entry) with its Chicago citation and
 *  quoted text. `id` is `<collection>#<anchor>`. */
export const citations = sqliteTable(
  "citations",
  {
    id: text("id").primaryKey(),
    collection: text("collection").notNull(),
    collectionTitle: text("collection_title").notNull(),
    pagePath: text("page_path").notNull(),
    anchor: text("anchor").notNull(),
    entryNumber: integer("entry_number").notNull(),
    chicago: text("chicago").notNull(),
    chicagoText: text("chicago_text").notNull(),
    year: text("year").notNull().default(""),
    yearNumber: integer("year_number"),
    title: text("title").notNull().default(""),
    container: text("container").notNull().default(""),
    sourceKind: text("source_kind").notNull().default("other"),
    url: text("url").notNull().default(""),
    summary: text("summary").notNull().default(""),
    qualification: text("qualification").notNull().default(""),
    quoteHtml: text("quote_html").notNull().default(""),
    quoteText: text("quote_text").notNull().default(""),
    quoteWordCount: integer("quote_word_count").notNull().default(0),
    quoteStatus: text("quote_status").notNull().default("missing"),
    etAl: integer("et_al").notNull().default(0),
    /** JSON array of `{ path, title }`: the pages that cite this card in running text. */
    citedIn: text("cited_in").notNull().default("[]"),
  },
  (table) => ({
    collectionIdx: index("idx_citations_collection").on(table.collection, table.entryNumber),
  }),
);

/** Which authors a card credits, in byline order. */
export const citationAuthors = sqliteTable(
  "citation_authors",
  {
    citationId: text("citation_id")
      .notNull()
      .references(() => citations.id, { onDelete: "cascade" }),
    authorId: text("author_id")
      .notNull()
      .references(() => authors.id, { onDelete: "cascade" }),
    position: integer("position").notNull().default(0),
    role: text("role").notNull().default("author"),
    /** This author's qualification on this card; empty when the card gives none for them. */
    qualification: text("qualification").notNull().default(""),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.citationId, table.authorId] }),
    authorIdx: index("idx_citation_authors_author").on(table.authorId, table.citationId),
  }),
);

// Site-side tournament registrations (`/api/tournament-registrations`): interest
// sign-ups on Debate AI for any listed tournament (hosted or Tabroom). Distinct
// from Tabroom entry registration. Created on first use by
// `lib/tournament-registrations/ensure-tables.ts`.

/** One account's registration of interest for one tournament. */
export const tournamentRegistrations = sqliteTable(
  "tournament_registrations",
  {
    id: text("id").primaryKey(),
    tournId: integer("tourn_id").notNull(),
    tournName: text("tourn_name").notNull().default(""),
    /** `hosted` | `tabroom`. */
    tournSource: text("tourn_source").notNull().default("tabroom"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** Contact email captured at signup (usually the account email). */
    email: text("email").notNull(),
    /** Display name captured at signup (usually the account name). */
    name: text("name").notNull().default(""),
    /** Optional school / team the registrant lists. */
    school: text("school").notNull().default(""),
    /** Optional free-form note (events of interest, etc.). */
    note: text("note").notNull().default(""),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    tournUserIdx: uniqueIndex("idx_tournament_registrations_tourn_user").on(table.tournId, table.userId),
    tournIdx: index("idx_tournament_registrations_tourn").on(table.tournId, table.createdAt),
    createdIdx: index("idx_tournament_registrations_created").on(table.createdAt),
  }),
);

export type TournamentRegistrationRow = typeof tournamentRegistrations.$inferSelect;

// Tournament-page judge signup (`/api/tournament-judge-signups`): one
// volunteer/paid signup per account per tournament, plus school posts that
// they need judges for an entry. Created on first use by
// `lib/tournament-judge-signups/ensure-tables.ts`. Volunteer signups also
// try to list the judge in `judge_pool_listings` for that weekend.

export const tournamentJudgeSignups = sqliteTable(
  "tournament_judge_signups",
  {
    id: text("id").primaryKey(),
    tournId: integer("tourn_id").notNull(),
    tournName: text("tourn_name").notNull().default(""),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull().default(""),
    school: text("school").notNull().default(""),
    volunteer: integer("volunteer", { mode: "boolean" }).notNull().default(true),
    paid: integer("paid", { mode: "boolean" }).notNull().default(false),
    /** JSON array of practice format ids. */
    formats: text("formats").notNull().default("[]"),
    note: text("note").notNull().default(""),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    tournUserIdx: uniqueIndex("idx_tournament_judge_signups_tourn_user").on(table.tournId, table.userId),
    tournIdx: index("idx_tournament_judge_signups_tourn").on(table.tournId, table.createdAt),
  }),
);

export type TournamentJudgeSignupRow = typeof tournamentJudgeSignups.$inferSelect;

export const tournamentJudgeNeeds = sqliteTable(
  "tournament_judge_needs",
  {
    id: text("id").primaryKey(),
    tournId: integer("tourn_id").notNull(),
    tournName: text("tourn_name").notNull().default(""),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    school: text("school").notNull().default(""),
    event: text("event").notNull().default(""),
    judgesNeeded: integer("judges_needed").notNull().default(1),
    /** `volunteer` | `paid` | `either`. */
    kind: text("kind").notNull().default("either"),
    offer: text("offer").notNull().default(""),
    note: text("note").notNull().default(""),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    tournUserIdx: uniqueIndex("idx_tournament_judge_needs_tourn_user").on(table.tournId, table.userId),
    tournIdx: index("idx_tournament_judge_needs_tourn").on(table.tournId, table.createdAt),
  }),
);

export type TournamentJudgeNeedRow = typeof tournamentJudgeNeeds.$inferSelect;

// ── Debater Level pending XP grants ──────────────────────────────────────
// Wiki / openCaselist team sync credits both partners by name. Grants wait
// here until a signed-in user whose display name matches `recipient_name_key`
// claims them into their local Debater Level store. Created on demand by
// `lib/debater-level/ensure-tables.ts`.
export const debaterXpGrants = sqliteTable(
  "debater_xp_grants",
  {
    id: text("id").primaryKey(),
    /** Folded partner name key (see `foldDebaterNameKey`). */
    recipientNameKey: text("recipient_name_key").notNull(),
    /** Optional folded school key for tighter matching; empty when unknown. */
    schoolKey: text("school_key").notNull().default(""),
    /** e.g. `wiki_team_sync`. */
    source: text("source").notNull(),
    /** Idempotency id within `source` (e.g. caselist team page id). */
    sourceId: text("source_id").notNull(),
    /** Debater Level activity kind to record on claim (`wiki_card_synced`). */
    activityKind: text("activity_kind").notNull(),
    xp: integer("xp").notNull().default(1),
    label: text("label").notNull().default(""),
    claimedByUserId: text("claimed_by_user_id").references(() => user.id, { onDelete: "set null" }),
    claimedAt: integer("claimed_at", { mode: "timestamp" }),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    sourceRecipientIdx: uniqueIndex("idx_debater_xp_grants_source_recipient").on(
      table.source,
      table.sourceId,
      table.recipientNameKey,
    ),
    recipientIdx: index("idx_debater_xp_grants_recipient").on(table.recipientNameKey, table.claimedByUserId),
    claimedIdx: index("idx_debater_xp_grants_claimed").on(table.claimedByUserId),
  }),
);

export type DebaterXpGrantRow = typeof debaterXpGrants.$inferSelect;

// ── Signup teammate invites ──────────────────────────────────────────────
// First-login onboarding lets a new account invite school teammates by email
// (`lib/onboarding`). Pending rows are accepted when the invitee signs in;
// the inviter then gets a Debater Level XP grant (`teammate_invite` source),
// capped at TEAMMATE_SIGNUP_XP_MAX. Created on demand by
// `lib/onboarding/ensure-tables.ts`.

export const teammateInvites = sqliteTable(
  "teammate_invites",
  {
    id: text("id").primaryKey(),
    inviterUserId: text("inviter_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** Lowercased invitee address. */
    inviteeEmail: text("invitee_email").notNull(),
    /** School or team name chosen during onboarding (display only). */
    schoolOrTeamName: text("school_or_team_name").notNull().default(""),
    /** `pending` until the invitee signs up; then `accepted`. */
    status: text("status").notNull().default("pending"),
    /** When the inviter's +100 XP grant was created for this invite. */
    rewardedAt: integer("rewarded_at", { mode: "timestamp" }),
    acceptedByUserId: text("accepted_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => ({
    inviterEmailIdx: uniqueIndex("idx_teammate_invites_inviter_email").on(
      table.inviterUserId,
      table.inviteeEmail,
    ),
    inviteeIdx: index("idx_teammate_invites_invitee").on(table.inviteeEmail, table.status),
    inviterStatusIdx: index("idx_teammate_invites_inviter_status").on(
      table.inviterUserId,
      table.status,
    ),
  }),
);

export type TeammateInviteRow = typeof teammateInvites.$inferSelect;

// Team group lessons: one row per planned or live watch of a round or lecture.
// Members of the host's active organization can join; anyone else needs the
// join code. Playback is a host snapshot (`playing` + `position_seconds` +
// `playback_updated_at`) that followers poll — see `/api/group-watch-sessions`.
export const groupWatchSessions = sqliteTable(
  "group_watch_sessions",
  {
    id: text("id").primaryKey(),
    hostUserId: text("host_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    hostName: text("host_name").notNull(),
    organizationId: text("organization_id"),
    joinCode: text("join_code").notNull(),
    title: text("title").notNull(),
    videoId: text("video_id").notNull(),
    videoTitle: text("video_title").notNull(),
    videoKind: text("video_kind").notNull(),
    status: text("status").notNull().default("scheduled"),
    scheduledDate: text("scheduled_date"),
    scheduledTime: text("scheduled_time"),
    playing: integer("playing", { mode: "boolean" }).notNull().default(false),
    positionSeconds: real("position_seconds").notNull().default(0),
    playbackUpdatedAt: integer("playback_updated_at").notNull().default(0),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => ({
    hostIdx: index("idx_group_watch_sessions_host").on(table.hostUserId),
    orgIdx: index("idx_group_watch_sessions_org").on(table.organizationId),
    joinCodeIdx: uniqueIndex("idx_group_watch_sessions_join_code").on(table.joinCode),
    dateIdx: index("idx_group_watch_sessions_date").on(table.scheduledDate),
  }),
);

export type GroupWatchSessionRow = typeof groupWatchSessions.$inferSelect;

export const groupWatchSessionMembers = sqliteTable(
  "group_watch_session_members",
  {
    sessionId: text("session_id")
      .notNull()
      .references(() => groupWatchSessions.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    displayName: text("display_name").notNull(),
    joinedAt: integer("joined_at").notNull(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.sessionId, table.userId] }),
    userIdx: index("idx_group_watch_session_members_user").on(table.userId),
  }),
);

export type GroupWatchSessionMemberRow = typeof groupWatchSessionMembers.$inferSelect;

export const groupWatchMessages = sqliteTable(
  "group_watch_messages",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    sessionId: text("session_id")
      .notNull()
      .references(() => groupWatchSessions.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    displayName: text("display_name").notNull(),
    body: text("body").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (table) => ({
    sessionIdx: index("idx_group_watch_messages_session").on(table.sessionId, table.createdAt),
  }),
);

export type GroupWatchMessageRow = typeof groupWatchMessages.$inferSelect;
