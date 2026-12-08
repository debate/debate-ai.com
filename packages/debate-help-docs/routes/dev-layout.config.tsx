/**
 * @file dev-layout.config.tsx
 * @description Layout options for the developer docs at /docs/dev: their own
 * nav title and home link, and links out to the user docs and the repository.
 * The user docs link back here from the header and docs home hubs.
 */
import type { BaseLayoutProps } from 'fumadocs-ui/layouts/shared';
import { BookOpen, ExternalLink } from 'lucide-react';
import { DebateAiLogo } from '@debate-ai/icons/brand';
import { docsConfig } from '../lib/fumadocs/customize-docs';
import { withBasePath, withDevBasePath } from '../lib/fumadocs/base-path';
import { SearchWithThemesIcon, SearchWithThemesSlot } from '../components/fumadocs/layout/header-toolbar';

export const devBaseOptions: BaseLayoutProps = {
  nav: {
    title: (
      <span className="inline-flex items-center gap-2">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={DebateAiLogo} alt="Debate AI" width={400} height={89} className="h-6 w-auto" />
        <span>Dev Docs</span>
      </span>
    ),
    url: withDevBasePath('/'),
  },
  links: [
    {
      label: 'User docs',
      icon: <BookOpen />,
      text: 'User docs',
      url: withBasePath('/'),
    },
    {
      // A real page load, as in layout.config.tsx: the app shell is not
      // mounted under /docs.
      label: 'Open the app',
      icon: <ExternalLink />,
      text: 'App',
      url: docsConfig.appUrl ?? '/',
      external: true,
    },
  ],
  // Fumadocs' own light/dark switch is replaced by the Appearance menu
  // (components/fumadocs/layout/themes-menu.tsx), which the search slots add to
  // the header's buttons, wide and narrow.
  themeSwitch: { enabled: false },
  slots: { searchTrigger: { sm: SearchWithThemesIcon, full: SearchWithThemesSlot } },

};
