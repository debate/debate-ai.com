/**
 * @fileoverview `@debate-ai/site-config` — admin UI and pure helpers for
 * editing git-backed site config variables, plus a first-run empty-config gate.
 */

export {
  isEmptyConfigValue,
  missingRequiredItems,
  needsFirstRunSetup,
  reportNeedsSetup,
} from "./empty";
export {
  applyCodeChangesToSource,
  applyCodeLocator,
  groupCodeChangesByFile,
  parseEditValue,
} from "./patch/apply";
export { patchTsNumberExport, patchTsStringExport } from "./patch/ts-export";
export { patchTsArrayField, patchTsObjectField, patchTsRecordField } from "./patch/ts-object";
export type {
  CodeLocator,
  EnvLocator,
  SiteConfigChange,
  SiteConfigGroup,
  SiteConfigInputKind,
  SiteConfigItem,
  SiteConfigLocator,
  SiteConfigOrigin,
  SiteConfigPart,
  SiteConfigPartKey,
  SiteConfigReport,
  SiteConfigSaveRequest,
  SiteConfigSaveResult,
} from "./types";
export { FirstRunConfigGate } from "./ui/FirstRunConfigGate";
export type { FirstRunConfigGateProps } from "./ui/FirstRunConfigGate";
export { SiteConfigEditor } from "./ui/SiteConfigEditor";
export type { SiteConfigEditorProps } from "./ui/SiteConfigEditor";
