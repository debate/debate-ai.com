/**
 * @fileoverview Client-safe types for editable site / git-backed config
 * variables. Locators that can rewrite source files stay on the server.
 */

export type SiteConfigPartKey = "site" | "stripe" | "api-limits" | "rate-limits";

export type SiteConfigOrigin = "code" | "env";

/** How the editor should render the control. */
export type SiteConfigInputKind = "text" | "number" | "url" | "email" | "secret";

/**
 * One adjustable value. `id` is the only key the save API accepts; the host
 * maps it to a file locator or environment variable server-side.
 */
export interface SiteConfigItem {
  id: string;
  label: string;
  /** Display string shown beside the field (may be formatted). */
  value: string;
  /** Raw string for the input; secrets use "" when set so the value never rounds-trips. */
  editValue: string;
  source: string;
  origin: SiteConfigOrigin;
  input: SiteConfigInputKind;
  /** When true, an empty value triggers the first-run gate. */
  required?: boolean;
  /** Secrets report set/not set; the real value is never returned. */
  secret?: boolean;
  /** True when a secret already has a value (leave blank to keep it). */
  secretSet?: boolean;
  note?: string;
  /** Placeholder for null / unlimited numeric limits. */
  nullLabel?: string;
}

export interface SiteConfigGroup {
  title: string;
  items: SiteConfigItem[];
}

export interface SiteConfigPart {
  key: SiteConfigPartKey;
  description: string;
  groups: SiteConfigGroup[];
}

export interface SiteConfigReport {
  /** Always false once the admin can edit; kept for older clients. */
  readOnly: boolean;
  /** True when required identity (or other required) fields are empty. */
  needsSetup: boolean;
  parts: SiteConfigPart[];
}

/** One change the editor posts to the host's save endpoint. */
export interface SiteConfigChange {
  id: string;
  value: string;
}

export interface SiteConfigSaveRequest {
  changes: SiteConfigChange[];
  /** When true, also dispatch the host's deploy workflow after committing. */
  rebuild?: boolean;
}

export interface SiteConfigSaveResult {
  applied: number;
  files?: string[];
  env?: string[];
  rebuild?: {
    run: { id: number; url: string; status: string } | null;
    dispatchedAt: number;
    error?: string;
  } | null;
  error?: string;
}

/**
 * Server-side locator for a code constant. The package patches source with
 * these; the host decides which `id` maps to which locator.
 */
export type CodeLocator =
  | { type: "ts-string-export"; file: string; name: string }
  | { type: "ts-number-export"; file: string; name: string }
  | {
      type: "ts-array-field";
      file: string;
      exportName: string;
      idKey: string;
      idValue: string;
      field: string;
      valueKind: "string" | "number";
    }
  | {
      type: "ts-record-field";
      file: string;
      exportName: string;
      recordKey: string;
      field: string;
      /** `nullish-number` accepts "" / "null" / "unlimited" as `null`. */
      valueKind: "number" | "nullish-number";
    }
  | {
      type: "ts-object-field";
      file: string;
      exportName: string;
      field: string;
      valueKind: "number";
    };

export type EnvLocator = {
  type: "env";
  name: string;
  kind: "plain_text" | "secret_text";
};

export type SiteConfigLocator = CodeLocator | EnvLocator;
