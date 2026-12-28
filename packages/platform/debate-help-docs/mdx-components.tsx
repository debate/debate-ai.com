
import * as TabsComponents from 'fumadocs-ui/components/tabs';
import { Accordion, Accordions } from 'fumadocs-ui/components/accordion';
import { File, Folder, Files } from 'fumadocs-ui/components/files';
import defaultComponents from 'fumadocs-ui/mdx';
import { APIPage } from './components/fumadocs/api/api-page';
import {
  FormatCard,
  FormatRules,
  NsdaRulebookCard,
  RuleCard,
  RuleGrid,
} from './components/guides/debate-rules';
import { FormatChamberDiagram } from './components/guides/format-chamber-diagram';
import { ExpandAllDetails } from './components/guides/expand-all-details';
import { MovedAnchors } from './components/guides/moved-anchors';
import { CitationCard } from './components/guides/citation-card';
import { ReferenceBacklinks } from './components/guides/reference-backlinks';
import { ReferenceQuoteStatus } from './components/guides/reference-quote-status';
import { CitationStyleSwitcher } from './components/guides/citation-style-switcher';
import { BibleCitation, BibleQuote } from './components/guides/bible-citation';
import { JournalMasthead } from './components/guides/journal-masthead';
import { JournalPaperCard } from './components/guides/journal-paper-card';
import { EditorialBoard } from './components/guides/editorial-board';
import { CopyCitationButton } from './components/guides/copy-citation-button';
import { PreviewCode } from './components/guides/preview-code';
import { FeaturesExamplesCatalog } from './components/fumadocs/layout/features-examples-grid';
import type { MDXComponents } from 'mdx/types';
// make sure you can use it in MDX files


export function getMDXComponents(components?: MDXComponents): MDXComponents {
  return {
    ...TabsComponents,
    ...defaultComponents,
    // @ts-ignore
    APIPage,
    // Synergy Slayer MDX imports Accordion; `@fumadocs/mdx-remote` has no
    // bundler, so the components are supplied here after imports are stripped.
    Accordion,
    Accordions,
    File,
    Folder,
    Files,
    FormatCard,
    FormatChamberDiagram,
    FormatRules,
    NsdaRulebookCard,
    RuleCard,
    RuleGrid,
    ExpandAllDetails,
    MovedAnchors,
    CitationCard,
    CitationStyleSwitcher,
    ReferenceQuoteStatus,
    ReferenceBacklinks,
    BibleCitation,
    BibleQuote,
    JournalMasthead,
    JournalPaperCard,
    EditorialBoard,
    CopyCitationButton,
    PreviewCode,
    FeaturesExamplesCatalog,
    ...components,
  };
}
