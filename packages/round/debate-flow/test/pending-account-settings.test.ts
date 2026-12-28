// @vitest-environment jsdom
/** Unconfirmed flow editor settings: what is recorded, and which side wins on the next visit. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
    claimUnknownPendingSettings,
    forgetUnknownPendingSettings,
    notePendingSettings,
    readPendingSettings,
    resolvePendingSettings,
    settlePendingSettings,
    UNKNOWN_ACCOUNT,
} from "../src/lib/config/pendingAccountSettings";

const KEY = "ebb-account-settings-pending";

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("recording and settling", () => {
    it("records what the change replaced, and keeps that when the same value is sent again", () => {
        notePendingSettings("a", { theme: "dark" }, { theme: '"light"' });
        notePendingSettings("a", { theme: "dark" }, { theme: '"system"' });
        expect(readPendingSettings()).toEqual({ a: { theme: { value: "dark", base: '"light"' } } });
    });

    it("doesn't claim to know the base while an earlier value is unanswered, until that one is saved", () => {
        notePendingSettings("a", { theme: "dark" }, { theme: '"light"' });
        notePendingSettings("a", { theme: "system" }, { theme: '"light"' });
        expect(readPendingSettings().a).toEqual({ theme: { value: "system" } });

        settlePendingSettings("a", { theme: "dark" }, true);
        expect(readPendingSettings().a).toEqual({ theme: { value: "system", base: '"dark"' } });
        settlePendingSettings("a", { theme: "system" }, true);
        expect(localStorage.getItem(KEY)).toBeNull();
    });

    it("files unknown-account changes under the account once known, or drops them when signed out", () => {
        notePendingSettings(UNKNOWN_ACCOUNT, { tooltips: false }, {});
        claimUnknownPendingSettings("a");
        expect(readPendingSettings()).toEqual({ a: { tooltips: { value: false } } });

        notePendingSettings(UNKNOWN_ACCOUNT, { rfdVim: true }, {});
        forgetUnknownPendingSettings();
        expect(readPendingSettings()).toEqual({ a: { tooltips: { value: false } } });
    });

    it.each(["{oops", "null", "[]", '{"a":3}', '{"a":{"tooltips":3}}', '{"a":{"tooltips":{"value":"yes"}}}', '{"a":{"nope":{"value":1}}}'])(
        "reads corrupt or invalid storage (%s) as nothing pending",
        (raw) => {
            localStorage.setItem(KEY, raw);
            expect(Object.values(readPendingSettings()).flatMap((s) => Object.keys(s))).toEqual([]);
        },
    );

    it("doesn't throw when storage refuses the write", () => {
        vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
            throw new Error("quota");
        });
        expect(() => notePendingSettings("a", { tooltips: false }, {})).not.toThrow();
    });
});

describe("resolvePendingSettings", () => {
    const pending = { theme: { value: "dark", base: '"light"' } };

    it("keeps a change the account never got", () => {
        expect(resolvePendingSettings(pending, { theme: "light" }).keep).toEqual({ theme: "dark" });
        expect(resolvePendingSettings(pending, {}).keep).toEqual({ theme: "dark" });
    });

    it("drops one that landed, or that another device has overtaken", () => {
        expect(resolvePendingSettings(pending, { theme: "dark" })).toEqual({ keep: {}, drop: { theme: "dark" } });
        expect(resolvePendingSettings(pending, { theme: "system" })).toEqual({ keep: {}, drop: { theme: "dark" } });
    });

    it("keeps a change whose base isn't known", () => {
        expect(resolvePendingSettings({ theme: { value: "dark" } }, { theme: "system" }).keep).toEqual({ theme: "dark" });
    });

    it("drops a first upload of local defaults once another device has saved its own", () => {
        const upload = { tooltips: { value: true, base: "" } };
        expect(resolvePendingSettings(upload, { tooltips: false }).keep).toEqual({});
    });
});
