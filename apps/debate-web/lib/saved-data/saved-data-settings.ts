/**
 * @fileoverview Account settings in a "Saved to your account" export file.
 *
 * **Export all as JSON** used to carry every saved item but none of the
 * preferences on the caller's `user_settings` row, so restoring a file into
 * a fresh account brought the work back and left the theme, editor and flow
 * editor settings, word-limit presets, Outline filter presets and the rest
 * at their defaults. This module adds a `settings` object to the archive and
 * reads it back on **Restore from export…**.
 *
 * Restore keeps the rule every other part of it follows — it only adds:
 *
 * - A single-value setting (theme, font, flow auto-save, word-limit presets…)
 *   is written only when the account has no value for it yet. The write is a
 *   `coalesce(column, restored)`, so a value another device saved between
 *   the read and the write still wins.
 * - A key→value map (`editorPreferences`, `flowEditorSettings`) gains only
 *   the keys the account doesn't have; a key already set keeps its value.
 * - Every value passes the same validator `PUT /api/settings` uses for that
 *   field. One that fails is skipped and reported, never written.
 *
 * Left out on purpose, so neither exported nor restored:
 *
 * - `recentTools`, `newsRead`, `newsLiked`: activity history, not choices.
 * - `questStreakSync`, `practiceVsAi*`: earned progress. Restoring it would
 *   hand out streaks, scores and badges again.
 * - `brainstormSessionTimer`: a running session timer, stale by restore time.
 * - `welcomeDismissedAt`, `recordingPrivacy`, `pushNotificationsEnabled`,
 *   `notificationPreferences`:
 *   consent and onboarding choices a person makes again, on purpose, in the
 *   account they are using.
 *
 * @module lib/saved-data/saved-data-settings
 */

import { eq, type AnyColumn } from "drizzle-orm";
import {
  isValidFontFamily,
  normalizeFavoriteToolsPatch,
  normalizeFlowAutoSavePatch,
  normalizeFontFamilyPatch,
  normalizeMyTeamProfilePatch,
  normalizeOutlineFilterPresetsPatch,
  normalizeThemeSettingsPatch,
  normalizeUserSettingsPatch,
  normalizeWordLimitPresetsPatch,
  parseFavoriteTools,
  parseMyTeamProfile,
  parseOutlineFilterPresets,
  parseStoredFlowAutoSave,
  parseWordLimitPresets,
  serializeFavoriteTools,
  serializeMyTeamProfile,
  serializeOutlineFilterPresets,
  serializeWordLimitPresets,
} from "@debate-ai/round";
import {
  normalizeSavedArgumentCollectionsPatch,
  parseSavedArgumentCollections,
  serializeSavedArgumentCollections,
} from "@debate-ai/research-evidence";
import {
  normalizeResearchProgressGoalPatch,
  parseResearchProgressGoal,
  serializeResearchProgressGoal,
} from "@debate-ai/team-collaboration";
import {
  normalizeEditorPreferencesPatch,
  parseEditorPreferences,
  serializeEditorPreferences,
} from "@debate-ai/webview/lib/editor-preferences";
import {
  normalizeFlowEditorSettingsPatch,
  parseFlowEditorSettings,
  serializeFlowEditorSettings,
  type FlowEditorAccountSettingsPayload,
} from "@debate-ai/flow-ebb/account-settings";
import {
  normalizeMyRankedTeamsPatch,
  parseMyRankedTeams,
  serializeMyRankedTeams,
} from "@debate-ai/rankings/src/leaderboard/my-ranked-teams/my-ranked-teams";
import { normalizeRegisteredTeamNamePatch } from "@/lib/pairing-invites/team-name";
import {
  normalizeQualificationPointsTablePatch,
  parseQualificationPointsTable,
  serializeQualificationPointsTable,
} from "@debate-ai/rankings/src/state/qualificationPointsTable";
import {
  normalizeQualificationCutoffPatch,
  parseQualificationCutoff,
  serializeQualificationCutoff,
} from "@debate-ai/rankings/src/state/qualificationCutoff";
import type { getDBFromContext } from "@/lib/database/context";
import { ensureTableColumns } from "@/lib/database/ensure-columns";
import { writeUserSettings, type UserSettingsPatch } from "@/lib/api/user-settings-write";
import { userSettings } from "../database/schema";

type AccountDB = Awaited<ReturnType<typeof getDBFromContext>>;

/** A stored `user_settings` column value, as Drizzle reads and writes it. */
type ColumnValue = string | number;

/** A `{ valid, errors }` result from one of `PUT /api/settings`' `normalize*Patch` validators. */
type PatchResult = { valid: object; errors: readonly string[] };

/** The field `key` of a validator's result, or `undefined` when it reported any error. */
function validField(result: PatchResult, key: string): unknown {
  if (result.errors.length > 0) return undefined;
  return (result.valid as Record<string, unknown>)[key];
}

/** A setting stored as one value: written whole, only when the account has none. */
interface ValueSetting {
  kind: "value";
  key: PortableSettingKey;
  label: string;
  /** The column value as it goes into the export file; `undefined` leaves it out. */
  read(raw: ColumnValue): unknown;
  /** The validated column value for an exported one; `undefined` when it isn't valid. */
  write(value: unknown): ColumnValue | undefined;
}

/** A setting stored as a key→value map: restore adds only the keys the account lacks. */
interface MapSetting {
  kind: "map";
  key: PortableSettingKey;
  label: string;
  parse(raw: string | null | undefined): Record<string, unknown>;
  /** The known, valid keys of an exported map (invalid ones are dropped). */
  validate(value: unknown): Record<string, unknown>;
  serialize(map: Record<string, unknown>): string | null;
}

export type PortableSettingKey =
  | "debateStyle"
  | "fontSize"
  | "colorTheme"
  | "themeMode"
  | "fontFamily"
  | "favoriteTools"
  | "editorPreferences"
  | "flowEditorSettings"
  | "flowAutoSave"
  | "wordLimitPresets"
  | "outlineFilterPresets"
  | "savedArgumentCollections"
  | "researchProgressGoal"
  | "qualificationPointsTable"
  | "qualificationCutoff"
  | "myTeamProfile"
  | "myRankedTeams"
  | "registeredTeamName";

/** Reads a JSON column back as the value `GET /api/settings` would return. */
const json = (parse: (raw: string) => unknown) => (raw: ColumnValue) => (typeof raw === "string" ? parse(raw) : undefined);

/** Writes a value through one validator and its serializer, as `PUT /api/settings` does. */
function through<T>(normalize: (body: unknown) => PatchResult, key: string, serialize: (value: T) => string | null) {
  return (value: unknown): ColumnValue | undefined => {
    if (value === null || value === undefined) return undefined;
    const valid = validField(normalize({ [key]: value }), key);
    if (valid === undefined || valid === null) return undefined;
    return serialize(valid as T) ?? undefined;
  };
}

/** Writes a plain (unserialized) column value through one validator. */
function plain(normalize: (body: unknown) => PatchResult, key: string) {
  return (value: unknown): ColumnValue | undefined => {
    if (value === null || value === undefined) return undefined;
    const valid = validField(normalize({ [key]: value }), key);
    return typeof valid === "string" || typeof valid === "number" ? valid : undefined;
  };
}

/**
 * Every setting an export carries, in the order Settings lists them. `label`
 * is what the restore report names. The validators and serializers are the
 * ones `PUT /api/settings` uses for each field.
 */
export const PORTABLE_SETTINGS: ReadonlyArray<ValueSetting | MapSetting> = [
  { kind: "value", key: "debateStyle", label: "Debate style", read: (raw) => raw, write: plain(normalizeUserSettingsPatch, "debateStyle") },
  { kind: "value", key: "fontSize", label: "Font size", read: (raw) => raw, write: plain(normalizeUserSettingsPatch, "fontSize") },
  { kind: "value", key: "colorTheme", label: "Color theme", read: (raw) => raw, write: plain(normalizeThemeSettingsPatch, "colorTheme") },
  { kind: "value", key: "themeMode", label: "Light or dark mode", read: (raw) => raw, write: plain(normalizeThemeSettingsPatch, "themeMode") },
  {
    kind: "value",
    key: "fontFamily",
    label: "App font",
    read: (raw) => (isValidFontFamily(raw) ? raw : undefined),
    write: plain(normalizeFontFamilyPatch, "fontFamily"),
  },
  {
    kind: "value",
    key: "favoriteTools",
    label: "Favorite tools",
    read: json(parseFavoriteTools),
    write: through(normalizeFavoriteToolsPatch, "favoriteTools", serializeFavoriteTools),
  },
  {
    kind: "map",
    key: "editorPreferences",
    label: "Editor settings",
    parse: parseEditorPreferences,
    validate: (value) => normalizeEditorPreferencesPatch(value).valid,
    serialize: serializeEditorPreferences,
  },
  {
    kind: "map",
    key: "flowEditorSettings",
    label: "Flow editor settings",
    parse: parseFlowEditorSettings,
    validate: (value) => normalizeFlowEditorSettingsPatch(value).valid,
    serialize: (map) => serializeFlowEditorSettings(map as FlowEditorAccountSettingsPayload),
  },
  {
    kind: "value",
    key: "flowAutoSave",
    label: "Flow and round auto-save",
    read: (raw) => (typeof raw === "string" ? (parseStoredFlowAutoSave(raw) ?? undefined) : undefined),
    write: plain(normalizeFlowAutoSavePatch, "flowAutoSave"),
  },
  {
    kind: "value",
    key: "wordLimitPresets",
    label: "Word-limit presets",
    read: json(parseWordLimitPresets),
    write: through(normalizeWordLimitPresetsPatch, "wordLimitPresets", serializeWordLimitPresets),
  },
  {
    kind: "value",
    key: "outlineFilterPresets",
    label: "Outline filter presets",
    read: json(parseOutlineFilterPresets),
    write: through(normalizeOutlineFilterPresetsPatch, "outlineFilterPresets", serializeOutlineFilterPresets),
  },
  {
    kind: "value",
    key: "savedArgumentCollections",
    label: "Argument Library collections",
    read: json(parseSavedArgumentCollections),
    write: through(normalizeSavedArgumentCollectionsPatch, "savedArgumentCollections", serializeSavedArgumentCollections),
  },
  {
    kind: "value",
    key: "researchProgressGoal",
    label: "Research goal",
    read: json(parseResearchProgressGoal),
    write: through(normalizeResearchProgressGoalPatch, "researchProgressGoal", serializeResearchProgressGoal),
  },
  {
    kind: "value",
    key: "qualificationPointsTable",
    label: "Qualification points table",
    read: json(parseQualificationPointsTable),
    write: through(normalizeQualificationPointsTablePatch, "qualificationPointsTable", serializeQualificationPointsTable),
  },
  {
    kind: "value",
    key: "qualificationCutoff",
    label: "Qualification cutoff",
    read: json(parseQualificationCutoff),
    write: through(normalizeQualificationCutoffPatch, "qualificationCutoff", serializeQualificationCutoff),
  },
  {
    kind: "value",
    key: "myTeamProfile",
    label: "My Team profile",
    read: json(parseMyTeamProfile),
    write: through(normalizeMyTeamProfilePatch, "myTeamProfile", serializeMyTeamProfile),
  },
  {
    kind: "value",
    key: "myRankedTeams",
    label: "My ranked teams",
    read: json(parseMyRankedTeams),
    write: through(normalizeMyRankedTeamsPatch, "myRankedTeams", serializeMyRankedTeams),
  },
  {
    kind: "value",
    key: "registeredTeamName",
    label: "Registered team name",
    read: (raw) => (typeof raw === "string" && raw.trim() ? raw.trim() : undefined),
    write: plain(normalizeRegisteredTeamNamePatch, "registeredTeamName"),
  },
];

const BY_KEY = new Map(PORTABLE_SETTINGS.map((setting) => [setting.key as string, setting]));

const column = (key: PortableSettingKey): AnyColumn => userSettings[key] as unknown as AnyColumn;

/** The caller's portable settings columns, raw; `undefined` when they have no settings row. */
async function selectOwnSettings(db: AccountDB, userId: string): Promise<Record<PortableSettingKey, ColumnValue | null> | undefined> {
  await ensureTableColumns(db, userSettings);
  const fields = Object.fromEntries(PORTABLE_SETTINGS.map(({ key }) => [key, column(key)]));
  const [row] = await db.select(fields).from(userSettings).where(eq(userSettings.userId, userId)).limit(1);
  return row as Record<PortableSettingKey, ColumnValue | null> | undefined;
}

/**
 * The `settings` object of **Export all as JSON**: every portable setting the
 * caller has saved, in the shape `GET /api/settings` returns it. Settings
 * still at their default (no stored value) are left out, so restoring the
 * file never pins a default onto another account.
 */
export async function exportOwnSettings(db: AccountDB, userId: string): Promise<Record<string, unknown>> {
  const row = await selectOwnSettings(db, userId);
  const out: Record<string, unknown> = {};
  if (!row) return out;
  for (const setting of PORTABLE_SETTINGS) {
    const raw = row[setting.key];
    if (raw === null || raw === undefined) continue;
    if (setting.kind === "map") {
      const map = setting.parse(typeof raw === "string" ? raw : null);
      if (Object.keys(map).length > 0) out[setting.key] = map;
      continue;
    }
    const value = setting.read(raw);
    if (value !== undefined && value !== null) out[setting.key] = value;
  }
  return out;
}

/**
 * **Export settings** in Settings → Saved to your account
 * (`GET /api/settings/saved-data?export=settings`): just the caller's account
 * settings, as `{ exportedAt, settings }` — the `settings` object of
 * **Export all**, so Restore reads it back the same way (filling in only what
 * the account lacks). Works with nothing else saved; with no settings saved,
 * `settings` is `{}`.
 */
export async function exportOwnSettingsFile(db: AccountDB, userId: string, now = new Date()): Promise<{ filename: string; body: string }> {
  const file = { exportedAt: now.toISOString(), settings: await exportOwnSettings(db, userId) };
  return { filename: `debate-ai-settings-${now.toISOString().slice(0, 10)}.json`, body: JSON.stringify(file, null, 2) };
}

/** One exported setting left alone by restore, and why. */
export interface SettingSkip {
  label: string;
  reason: string;
}

/** What {@link planSettingsRestore} would write: column values, plus what it restores and skips. */
export interface SettingsRestorePlan {
  /** Column values to write; value settings only where the column is still empty. */
  patch: Partial<Record<PortableSettingKey, ColumnValue | null>>;
  /** Labels of the settings the patch restores, in {@link PORTABLE_SETTINGS} order. */
  restored: string[];
  skipped: SettingSkip[];
}

/**
 * Works out, without touching the database, what restoring `exported` onto
 * an account whose settings are `current` writes. Pure so it can be tested
 * field by field.
 */
export function planSettingsRestore(
  current: Partial<Record<PortableSettingKey, ColumnValue | null>> | undefined,
  exported: Record<string, unknown>,
): SettingsRestorePlan {
  const plan: SettingsRestorePlan = { patch: {}, restored: [], skipped: [] };
  // One line for every unknown key together, so a crafted file can't grow the report.
  const unknown = Object.keys(exported).filter((key) => !BY_KEY.has(key));
  if (unknown.length > 0) {
    const shown = unknown.slice(0, 5).join(", ");
    const label = unknown.length > 5 ? `${shown} and ${unknown.length - 5} more` : shown;
    plan.skipped.push({ label, reason: "Not a setting Restore brings back." });
  }
  for (const setting of PORTABLE_SETTINGS) {
    if (!(setting.key in exported)) continue;
    const value = exported[setting.key];
    const stored = current?.[setting.key] ?? null;
    if (setting.kind === "map") {
      const incoming = setting.validate(value);
      if (Object.keys(incoming).length === 0) {
        plan.skipped.push({ label: setting.label, reason: "Not a valid setting." });
        continue;
      }
      const have = setting.parse(typeof stored === "string" ? stored : null);
      if (Object.keys(incoming).every((k) => k in have)) {
        plan.skipped.push({ label: setting.label, reason: "Already set in your account." });
        continue;
      }
      plan.patch[setting.key] = setting.serialize({ ...incoming, ...have });
      plan.restored.push(setting.label);
      continue;
    }
    if (stored !== null) {
      plan.skipped.push({ label: setting.label, reason: "Already set in your account." });
      continue;
    }
    const written = setting.write(value);
    if (written === undefined) {
      plan.skipped.push({ label: setting.label, reason: "Not a valid setting." });
      continue;
    }
    plan.patch[setting.key] = written;
    plan.restored.push(setting.label);
  }
  return plan;
}

/**
 * Writes an export file's `settings` back onto the caller's `user_settings`
 * row (creating it when there is none) and reports which settings came back
 * and which were skipped. Never replaces a value the account already has.
 */
export async function restoreOwnSettings(
  db: AccountDB,
  userId: string,
  exported: Record<string, unknown> | null,
  now = new Date(),
): Promise<{ restored: string[]; skipped: SettingSkip[] }> {
  if (!exported || Object.keys(exported).length === 0) return { restored: [], skipped: [] };
  await ensureTableColumns(db, userSettings);
  // Set by the attempt that finished, so a setting another device saved in the
  // meantime is kept and reported as already set.
  let report: SettingsRestorePlan = { patch: {}, restored: [], skipped: [] };
  const result = await writeUserSettings<"nothing to write">(
    db,
    userId,
    (stored) => {
      report = planSettingsRestore(stored, exported);
      const keys = Object.keys(report.patch) as PortableSettingKey[];
      if (keys.length === 0) return { refusal: "nothing to write" };
      return { patch: report.patch as UserSettingsPatch, basedOn: keys };
    },
    now,
  );
  if (result.status === "busy") {
    // The rest of the file is already back, so say which settings aren't
    // rather than failing the whole restore.
    const reason = "Your settings were being changed elsewhere. Restore the file again.";
    return { restored: [], skipped: [...report.skipped, ...report.restored.map((label) => ({ label, reason }))] };
  }
  return { restored: report.restored, skipped: report.skipped };
}
