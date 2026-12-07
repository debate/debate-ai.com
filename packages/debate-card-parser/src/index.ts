/** @fileoverview Public export surface for the card parser module. */
export { htmlToCards } from "./parsers/html-to-cards";
export { convertDocxToHTML, styleMap } from "./parsers/docx-to-html";
export { docxToCards, docxToHtml } from "./parsers/docx-to-cards";
export {
  DocxImportError,
  assertReadableDocxBytes,
  collectDocxEntries,
  decodeXmlEntities,
  describeDocxImportError,
  detectFileSignature,
  documentXmlToHtml,
  docxBytesToHtml,
  escapeHtml,
  formatBytes,
  isImportableDocxEntry,
  normalizeImportPath,
  paragraphTagForStyle,
  readDocxAuthor,
  summarizeImportOutcome,
} from "./parsers/docx-import";
export { FORMAT_PROFILES } from "./utils/format-profiles";
export {
  extractCiteInfo,
  recalculateAuthor,
  cleanUrl,
} from "./extractors/citation-extractor";
export { extractMarked, extractUnderlined } from "./extractors/text-extractor";
export { extractSourceUrl, parseCardRecord } from "./extractors/card-record";
export {
  cleanCiteUrl,
  expandShortYear,
  formatParsedCite,
  parseCaselistCites,
  shortCiteFromBlob,
  splitQuote,
  unescapeCaselistMarkdown,
} from "./extractors/caselist-cites";
export { MIN_SEGMENT_SCORE, htmlToPlainText, recutQuote } from "./extractors/quote-recut";
export { finalizeCard, repairCards } from "./utils/card-utils";
export { parseFileNameParts } from "./extractors/file-name-parser";
export {
  condenseCardHtml,
  formatShortCiteTag,
  moveOutlineNode,
  toggleEmphasisHtml,
} from "./utils/verbatim-shortcuts";

export type {
  DocxImportEntry,
  DocxImportErrorCode,
  DocxImportFailure,
} from "./parsers/docx-import";

export type { CardRecordInput, ParsedCardRecord } from "./extractors/card-record";

export type {
  CiteQuote,
  CiteQuotePart,
  CitePoint,
  ParsedCitedArgument,
  ParsedCite,
} from "./extractors/caselist-cites";

export type { RecutPiece, RecutResult, SegmentMatch } from "./extractors/quote-recut";

export type {
  Card,
  CardYear,
  CitationInfo,
  FileNameParts,
  FormatProfile,
  OutlineItem,
  OutlineNode,
  ParseMetadata,
  ParseOptions,
  ParseResult,
} from "./types/types";
