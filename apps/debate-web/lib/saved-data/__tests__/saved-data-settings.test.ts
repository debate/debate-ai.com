/** @fileoverview Account settings in Export all, and filling them back in on Restore, against in-memory SQLite. */
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vite-plus/test";
import { EDITOR_PREFERENCE_KEYS } from "@debate-ai/webview/lib/editor-preferences";
import { MAX_USER_SETTINGS_WRITE_ATTEMPTS } from "@/lib/api/user-settings-write";
import * as schema from "../../database/schema";
import { applySchema } from "../../database/__tests__/schema-sql";
import { user, userSettings } from "../../database/schema";
import { exportAllOwnSavedData } from "../saved-data-items";
import { parseRestoreFile, restoreOwnSavedData } from "../saved-data-restore";
import { exportOwnSettings, exportOwnSettingsFile, planSettingsRestore, PORTABLE_SETTINGS, restoreOwnSettings } from "../saved-data-settings";

async function freshDb() {
  const client = createClient({ url: ":memory:" });
  await applySchema(client);
  const db = drizzle(client, { schema });
  const row = (id: string) => ({ id, name: id, email: `${id}@example.com`, createdAt: new Date("2024-09-01"), updatedAt: new Date("2024-09-01") });
  await db.insert(user).values([row("a"), row("b")]);
  return db;
}

type DB = Awaited<ReturnType<typeof freshDb>>;

const [prefA, prefB] = [...EDITOR_PREFERENCE_KEYS];
const now = new Date("2026-11-30T12:00:00Z");

async function seed(db: DB, userId: string, values: Partial<typeof userSettings.$inferInsert>) {
  await db.insert(userSettings).values({ userId, createdAt: now, updatedAt: now, ...values });
}

async function settingsOf(db: DB, userId: string) {
  const [row] = await db.select().from(userSettings).where(eq(userSettings.userId, userId));
  return row;
}

describe("exportOwnSettings", () => {
  it("is empty for an account with no settings row", async () => {
    const db = await freshDb();
    expect(await exportOwnSettings(db, "a")).toEqual({});
  });

  it("carries saved preferences in their read-back shape, and leaves out history, progress and consent", async () => {
    const db = await freshDb();
    await seed(db, "a", {
      colorTheme: "cyberpunk",
      themeMode: "dark",
      fontSize: 18,
      favoriteTools: JSON.stringify(["/word-count"]),
      editorPreferences: JSON.stringify({ [prefA]: true }),
      flowEditorSettings: JSON.stringify({ rfdVim: true }),
      flowAutoSave: "all",
      wordLimitPresets: JSON.stringify([{ name: "Short", wordLimit: 300 }]),
      recentTools: JSON.stringify(["/news"]),
      newsRead: JSON.stringify(["n1"]),
      practiceVsAiScore: 900,
      recordingPrivacy: "agree",
      pushNotificationsEnabled: 1,
    });
    await seed(db, "b", { colorTheme: "elegant-luxury" });

    const out = await exportOwnSettings(db, "a");
    expect(out).toEqual({
      fontSize: 18,
      colorTheme: "cyberpunk",
      themeMode: "dark",
      favoriteTools: ["/word-count"],
      editorPreferences: { [prefA]: true },
      flowEditorSettings: { rfdVim: true },
      flowAutoSave: "all",
      wordLimitPresets: [{ name: "Short", wordLimit: 300 }],
    });
    for (const left of ["recentTools", "newsRead", "practiceVsAiScore", "recordingPrivacy", "pushNotificationsEnabled", "debateStyle"]) {
      expect(out).not.toHaveProperty(left);
    }
  });

  it("is part of Export all as JSON", async () => {
    const db = await freshDb();
    await seed(db, "a", { themeMode: "light" });
    const archive = JSON.parse((await exportAllOwnSavedData(db, "a", now)).body);
    expect(archive.settings).toEqual({ themeMode: "light" });
  });
});

describe("exportOwnSettingsFile", () => {
  it("downloads only the caller's settings as { exportedAt, settings }, dated", async () => {
    const db = await freshDb();
    await seed(db, "a", { themeMode: "dark", recentTools: JSON.stringify(["/news"]) });
    await seed(db, "b", { colorTheme: "elegant-luxury" });
    const file = await exportOwnSettingsFile(db, "a", now);
    expect(file.filename).toBe("debate-ai-settings-2026-11-30.json");
    expect(JSON.parse(file.body)).toEqual({ exportedAt: now.toISOString(), settings: { themeMode: "dark" } });
  });

  it("has an empty settings object when nothing is saved, which Restore reports as nothing to restore", async () => {
    const db = await freshDb();
    const body = JSON.parse((await exportOwnSettingsFile(db, "a", now)).body);
    expect(body.settings).toEqual({});
    expect(parseRestoreFile(body)).toEqual({ ok: false, error: "This export file has nothing to restore." });
  });

  it("round-trips into another account, filling only what it lacks", async () => {
    const db = await freshDb();
    await seed(db, "a", { colorTheme: "cyberpunk", fontSize: 18 });
    await seed(db, "b", { fontSize: 14 });
    const parsed = parseRestoreFile(JSON.parse((await exportOwnSettingsFile(db, "a", now)).body));
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.entries).toEqual([]);
    const report = await restoreOwnSavedData(db, "b", parsed.entries, { now, settings: parsed.settings });
    expect(report.restoredSettings).toEqual(["Color theme"]);
    expect(report.skipped).toContainEqual({ kind: "settings", title: "Font size", reason: "Already set in your account." });
    const row = await settingsOf(db, "b");
    expect(row?.fontSize).toBe(14);
    expect(row?.colorTheme).toBe("cyberpunk");
  });
});

describe("planSettingsRestore", () => {
  it("fills empty settings and keeps ones the account already has", () => {
    const plan = planSettingsRestore({ themeMode: "dark", colorTheme: null }, { themeMode: "light", colorTheme: "cyberpunk" });
    expect(plan.patch).toEqual({ colorTheme: "cyberpunk" });
    expect(plan.restored).toEqual(["Color theme"]);
    expect(plan.skipped).toEqual([{ label: "Light or dark mode", reason: "Already set in your account." }]);
  });

  it("validates every value with the settings route's checks", () => {
    const plan = planSettingsRestore(undefined, {
      colorTheme: "not-a-theme",
      fontSize: "huge",
      flowAutoSave: "sometimes",
      wordLimitPresets: [{ name: "", wordLimit: -1 }],
      favoriteTools: "nope",
      themeMode: null,
    });
    expect(plan.patch).toEqual({});
    expect(plan.restored).toEqual([]);
    expect(plan.skipped.map((s) => s.reason)).toEqual(Array(6).fill("Not a valid setting."));
  });

  it("reports keys it doesn't bring back, such as consent choices", () => {
    const plan = planSettingsRestore(undefined, { recordingPrivacy: "agree", practiceVsAiScore: 1e9 });
    expect(plan.patch).toEqual({});
    expect(plan.skipped).toEqual([{ label: "recordingPrivacy, practiceVsAiScore", reason: "Not a setting Restore brings back." }]);
  });

  it("reports many unknown keys in one line", () => {
    const exported = Object.fromEntries(Array.from({ length: 1000 }, (_, i) => [`k${i}`, i]));
    const plan = planSettingsRestore(undefined, exported);
    expect(plan.skipped).toEqual([{ label: "k0, k1, k2, k3, k4 and 995 more", reason: "Not a setting Restore brings back." }]);
  });

  it("adds only the editor and flow editor keys the account lacks", () => {
    const plan = planSettingsRestore(
      { editorPreferences: JSON.stringify({ [prefA]: "mine" }), flowEditorSettings: JSON.stringify({ rfdVim: false }) },
      { editorPreferences: { [prefA]: "theirs", [prefB]: 1, notAKey: true }, flowEditorSettings: { rfdVim: true } },
    );
    expect(JSON.parse(String(plan.patch.editorPreferences))).toEqual({ [prefA]: "mine", [prefB]: 1 });
    expect(plan.patch).not.toHaveProperty("flowEditorSettings");
    expect(plan.restored).toEqual(["Editor settings"]);
    expect(plan.skipped).toEqual([{ label: "Flow editor settings", reason: "Already set in your account." }]);
  });

  it("skips a map with no valid key", () => {
    const plan = planSettingsRestore(undefined, { editorPreferences: { notAKey: 1 }, flowEditorSettings: "x" });
    expect(plan.patch).toEqual({});
    expect(plan.skipped.map((s) => s.label)).toEqual(["Editor settings", "Flow editor settings"]);
  });

  it("covers every setting with a distinct key and label", () => {
    expect(new Set(PORTABLE_SETTINGS.map((s) => s.key)).size).toBe(PORTABLE_SETTINGS.length);
    expect(new Set(PORTABLE_SETTINGS.map((s) => s.label)).size).toBe(PORTABLE_SETTINGS.length);
  });
});

describe("restoreOwnSettings", () => {
  it("does nothing for no settings", async () => {
    const db = await freshDb();
    expect(await restoreOwnSettings(db, "a", null, now)).toEqual({ restored: [], skipped: [] });
    expect(await restoreOwnSettings(db, "a", {}, now)).toEqual({ restored: [], skipped: [] });
    expect(await settingsOf(db, "a")).toBeUndefined();
  });

  it("creates the settings row for an account that has none", async () => {
    const db = await freshDb();
    const report = await restoreOwnSettings(db, "a", { themeMode: "dark", flowAutoSave: "off" }, now);
    expect(report.restored).toEqual(["Light or dark mode", "Flow and round auto-save"]);
    const row = await settingsOf(db, "a");
    expect(row?.themeMode).toBe("dark");
    expect(row?.flowAutoSave).toBe("off");
  });

  it("fills only empty columns of an existing row, touches no other user, and is harmless twice", async () => {
    const db = await freshDb();
    await seed(db, "a", { themeMode: "dark", recordingPrivacy: "agree" });
    await seed(db, "b", { colorTheme: "elegant-luxury" });
    const exported = { themeMode: "light", colorTheme: "cyberpunk", editorPreferences: { [prefA]: true } };

    const first = await restoreOwnSettings(db, "a", exported, now);
    expect(first.restored).toEqual(["Color theme", "Editor settings"]);
    const row = await settingsOf(db, "a");
    expect(row?.themeMode).toBe("dark");
    expect(row?.colorTheme).toBe("cyberpunk");
    expect(row?.recordingPrivacy).toBe("agree");
    expect(JSON.parse(row?.editorPreferences ?? "{}")).toEqual({ [prefA]: true });
    expect((await settingsOf(db, "b"))?.colorTheme).toBe("elegant-luxury");

    const second = await restoreOwnSettings(db, "a", exported, now);
    expect(second.restored).toEqual([]);
    expect(second.skipped.every((s) => s.reason === "Already set in your account.")).toBe(true);
  });
});

describe("restoreOwnSettings while another device saves", () => {
  /** `db`, with `interfere` run between each settings read and the write that follows it. */
  function interrupted(db: DB, interfere: () => Promise<unknown>): DB {
    return new Proxy(db, {
      get(target, key) {
        const value = Reflect.get(target, key);
        if (key !== "insert") return typeof value === "function" ? value.bind(target) : value;
        return (table: typeof userSettings) => ({
          values: (values: typeof userSettings.$inferInsert) => ({
            onConflictDoUpdate: (config: Parameters<ReturnType<ReturnType<DB["insert"]>["values"]>["onConflictDoUpdate"]>[0]) => ({
              returning: async () => {
                await interfere();
                return target.insert(table).values(values).onConflictDoUpdate(config).returning();
              },
            }),
          }),
        });
      },
    });
  }

  it("keeps what the other device saved, in a map and in a plain setting", async () => {
    const db = await freshDb();
    await seed(db, "a", {});
    let saves = 0;
    const racing = interrupted(db, async () => {
      if (saves++ > 0) return;
      await db
        .update(userSettings)
        .set({ themeMode: "dark", editorPreferences: JSON.stringify({ [prefB]: true }) })
        .where(eq(userSettings.userId, "a"));
    });

    const report = await restoreOwnSettings(racing, "a", { themeMode: "light", editorPreferences: { [prefA]: true } }, now);

    expect(report.restored).toEqual(["Editor settings"]);
    expect(report.skipped).toEqual([{ label: "Light or dark mode", reason: "Already set in your account." }]);
    const row = await settingsOf(db, "a");
    expect(row?.themeMode).toBe("dark");
    expect(JSON.parse(row?.editorPreferences ?? "{}")).toEqual({ [prefA]: true, [prefB]: true });
  });

  it("reports the settings as not restored when other saves keep landing first", async () => {
    const db = await freshDb();
    await seed(db, "a", {});
    let saves = 0;
    const racing = interrupted(db, () =>
      db
        .update(userSettings)
        .set({ flowEditorSettings: JSON.stringify({ other: saves++ }) })
        .where(eq(userSettings.userId, "a")),
    );

    const report = await restoreOwnSettings(racing, "a", { flowEditorSettings: { rfdVim: true } }, now);

    expect(report.restored).toEqual([]);
    expect(report.skipped).toEqual([
      { label: "Flow editor settings", reason: "Your settings were being changed elsewhere. Restore the file again." },
    ]);
    expect(saves).toBe(MAX_USER_SETTINGS_WRITE_ATTEMPTS);
  });
});

describe("Restore from export with settings", () => {
  it("rejects a malformed settings object and accepts a settings-only file", () => {
    expect(parseRestoreFile({ exportedAt: "x", settings: ["dark"] })).toEqual({ ok: false, error: 'The export\'s "settings" object is malformed.' });
    expect(parseRestoreFile({ exportedAt: "x", settings: {} })).toEqual({ ok: false, error: "This export file has nothing to restore." });
    const parsed = parseRestoreFile({ exportedAt: "x", settings: { themeMode: "dark" } });
    expect(parsed).toMatchObject({ ok: true, entries: [], settings: { themeMode: "dark" } });
    expect(parseRestoreFile({ kind: "flows", id: 1 })).toMatchObject({ ok: true, settings: null });
  });

  it("round-trips: Export all from one account restores its settings into another, reporting skips", async () => {
    const db = await freshDb();
    await seed(db, "a", { colorTheme: "cyberpunk", fontSize: 18, flowEditorSettings: JSON.stringify({ rfdVim: true }) });
    await seed(db, "b", { fontSize: 14 });
    const parsed = parseRestoreFile(JSON.parse((await exportAllOwnSavedData(db, "a", now)).body));
    if (!parsed.ok) throw new Error(parsed.error);

    const report = await restoreOwnSavedData(db, "b", parsed.entries, { now, settings: parsed.settings });
    expect(report.restoredSettings).toEqual(["Color theme", "Flow editor settings"]);
    expect(report.skipped).toContainEqual({ kind: "settings", title: "Font size", reason: "Already set in your account." });
    const row = await settingsOf(db, "b");
    expect(row?.fontSize).toBe(14);
    expect(row?.colorTheme).toBe("cyberpunk");
    expect(JSON.parse(row?.flowEditorSettings ?? "{}")).toEqual({ rfdVim: true });
  });
});
