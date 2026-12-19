/**
 * What the account-synced display settings accept: each field is validated
 * against the same resolver the editor uses, so a value the editor would
 * silently rewrite is refused rather than stored.
 */

import { describe, expect, it } from "vite-plus/test";
import {
    isValidFlowEditorSettingsPayload,
    normalizeFlowEditorSettingsPatch,
    parseFlowEditorSettings,
} from "../src/lib/store/flow-editor-settings-sync";

const withDisplay = (display: Record<string, unknown>) => ({ display, keymapOverrides: {} });

describe("display value validation", () => {
    it("accepts only fonts, text types and themes the editor recognises as themselves", () => {
        expect(isValidFlowEditorSettingsPayload(withDisplay({ flowFont: "lato" }))).toBe(true);
        expect(isValidFlowEditorSettingsPayload(withDisplay({ flowFont: "comic-sans" }))).toBe(false);
        expect(isValidFlowEditorSettingsPayload(withDisplay({ flowFont: 3 }))).toBe(false);

        expect(isValidFlowEditorSettingsPayload(withDisplay({ cardmirrorTextType: "pocket" }))).toBe(true);
        expect(isValidFlowEditorSettingsPayload(withDisplay({ cardmirrorTextType: "headline" }))).toBe(false);
        expect(isValidFlowEditorSettingsPayload(withDisplay({ cardmirrorTextType: null }))).toBe(false);

        for (const theme of ["light", "dark", "system"]) {
            expect(isValidFlowEditorSettingsPayload(withDisplay({ theme }))).toBe(true);
        }
        expect(isValidFlowEditorSettingsPayload(withDisplay({ theme: 1 }))).toBe(false);
    });

    it("keeps the default zoom inside 0.5 to 3 and finite", () => {
        for (const zoom of [0.5, 1, 3]) {
            expect(isValidFlowEditorSettingsPayload(withDisplay({ defaultGridZoom: zoom }))).toBe(true);
        }
        for (const zoom of [0.49, 3.01, Number.NaN, Number.POSITIVE_INFINITY, "1"]) {
            expect(isValidFlowEditorSettingsPayload(withDisplay({ defaultGridZoom: zoom }))).toBe(false);
        }
    });

    it("limits the collaborator name to 80 characters", () => {
        expect(isValidFlowEditorSettingsPayload(withDisplay({ collabName: "" }))).toBe(true);
        expect(isValidFlowEditorSettingsPayload(withDisplay({ collabName: "n".repeat(80) }))).toBe(true);
        expect(isValidFlowEditorSettingsPayload(withDisplay({ collabName: "n".repeat(81) }))).toBe(false);
        expect(isValidFlowEditorSettingsPayload(withDisplay({ collabName: 7 }))).toBe(false);
    });

    it("takes a six-digit hex colour or null (use the default) for each side's colour", () => {
        for (const key of ["affColor", "negColor"]) {
            expect(isValidFlowEditorSettingsPayload(withDisplay({ [key]: null }))).toBe(true);
            expect(isValidFlowEditorSettingsPayload(withDisplay({ [key]: "#A1b2C3" }))).toBe(true);
            expect(isValidFlowEditorSettingsPayload(withDisplay({ [key]: "#abc" }))).toBe(false);
            expect(isValidFlowEditorSettingsPayload(withDisplay({ [key]: "a1b2c3" }))).toBe(false);
            expect(isValidFlowEditorSettingsPayload(withDisplay({ [key]: 0xabcdef }))).toBe(false);
        }
    });

    it("requires real booleans for the toggle fields", () => {
        expect(isValidFlowEditorSettingsPayload(withDisplay({ tooltips: false, collabShowViewers: true }))).toBe(true);
        expect(isValidFlowEditorSettingsPayload(withDisplay({ tooltips: 0 }))).toBe(false);
        expect(isValidFlowEditorSettingsPayload(withDisplay({ collabShowViewers: "true" }))).toBe(false);
    });
});

describe("keymap override validation", () => {
    it("needs non-empty command ids and chords of at most 64 characters", () => {
        const ok = (keymapOverrides: Record<string, unknown>) =>
            isValidFlowEditorSettingsPayload({ display: {}, keymapOverrides });
        expect(ok({ ["c".repeat(64)]: "Mod+K" })).toBe(true);
        expect(ok({ [""]: "Mod+K" })).toBe(false);
        expect(ok({ ["c".repeat(65)]: "Mod+K" })).toBe(false);
        expect(ok({ a: "" })).toBe(false);
        expect(ok({ a: "k".repeat(65) })).toBe(false);
    });

    it("rejects a non-object display or keymap", () => {
        expect(isValidFlowEditorSettingsPayload({ display: [], keymapOverrides: {} })).toBe(false);
        expect(isValidFlowEditorSettingsPayload({ display: {}, keymapOverrides: [] })).toBe(false);
        expect(isValidFlowEditorSettingsPayload("nope")).toBe(false);
    });
});

describe("through the request and column readers", () => {
    it("refuses a patch carrying an out-of-range value and reads a stored one back as null", () => {
        const bad = withDisplay({ defaultGridZoom: 10 });
        expect(normalizeFlowEditorSettingsPatch({ flowEditorSettings: bad }).valid).toEqual({});
        expect(parseFlowEditorSettings(JSON.stringify(bad))).toBeNull();
    });
});
