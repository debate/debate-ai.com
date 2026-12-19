/**
 * Server-side entry: the API handler, the D1 plumbing and the migration.
 * Import from `@debate-ai/tournaments/server` in route handlers and Workers only —
 * it pulls in the vendored upstream API.
 */
export { createTournamentsHandler, routedPath, type TournamentsHandlerOptions } from "./api/handler";
export {
  actorForHostUser,
  anonymousActor,
  findPersonByEmail,
  findPersonPermissions,
  permissionActor,
  type HostUser,
  type TabroomActor,
  type TabroomPerson,
} from "./api/actor";
export { runExpressRouter } from "./api/express-adapter";
export { D1Dialect, createTabroomKysely } from "./db/d1-dialect";
export { runWithTabroomDb, setDefaultTabroomDb, getTabroomD1, getTabroomKysely } from "./db/runtime";
export { d1FromLibsql, type LibsqlClientLike } from "./db/libsql-d1";
export { translateMysqlToSqlite } from "./db/mysql-compat";
export { configureTabroom, tabroomConfig, type TabroomConfig } from "./config";
export { TABLES as TABROOM_TABLES } from "./db/generated/columns";
export { auditStatements, type AuditFinding, type AuditKind } from "./db/audit";
export { publicRow, stripPrivateFields } from "./api/public-fields";
export type { D1DatabaseLike, D1PreparedStatementLike, D1Result } from "./db/d1-types";
export {
  createTournament,
  createTournamentSchema,
  ensurePersonByEmail,
  listOwnedTournaments,
  slugifyTournamentName,
  scheduledTypes,
  type CreateTournamentInput,
  type CreatedTournament,
  type ScheduledType,
} from "./host/create-tournament";
export { getHostRouter, hostPathAllowsMethod, isHostPath } from "./host/router";
export { canAdminTournament, loadTournamentAdmin, type TournamentAdminView } from "./host/admin";
export {
  canDeleteTournament,
  deleteHostedTournament,
  isProtectedTournament,
} from "./host/delete-tournament";
export { ensureDemoTournament, seedDemo, splitSqlStatements } from "./host/demo";
export { applyDemoEdit, demoEditSchema, loadDemoSections, type DemoEdit, type DemoSection } from "./host/demo-edit";
export { DEMO_ADMIN, DEMO_TOURN_ID } from "./host/demo-account";
export {
  DEFAULT_TABROOM_COOKIE,
  TABROOM_API_V1,
  fetchTabroomJudge,
  sanitizeParadigmHtml,
  searchTabroomParadigms,
  tabroomCookie,
  type TabroomCredentials,
  type TabroomFetchOptions,
  type TabroomJudgeResult,
  type TabroomParadigmHit,
} from "./paradigms-server";
