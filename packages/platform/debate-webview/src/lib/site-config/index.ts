/**
 * @fileoverview Pure helpers and types for editing git-backed site config
 * variables (name, domain, Stripe links, plan limits) plus the first-run
 * empty-config check. Formerly the separate `@debate-ai/site-config` package.
 * The admin UI lives in `components/admin/config/` (SiteConfigEditor,
 * FirstRunConfigGate); this entry stays React-free so server code can import it.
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
