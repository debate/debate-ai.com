import {
  defineConfig,
  defineDocs,
  frontmatterSchema,
  metaSchema,
  defineCollections,
} from 'fumadocs-mdx/config';
import lastModified from 'fumadocs-mdx/plugins/last-modified';
import rehypeKatex from 'rehype-katex';
import remarkMath from 'remark-math';
import { remarkMdxFiles } from 'fumadocs-core/mdx-plugins/remark-mdx-files';
import { fileURLToPath } from 'node:url';
import { blogPageSchema } from './lib/blog';
import { remarkDebateHighlight } from './lib/mdx/remark-debate-highlight';
import { rehypeCitationCards } from './lib/mdx/rehype-citation-cards';
import { rehypeSentences } from './lib/mdx/rehype-sentences';
import { remarkDropTitleHeading } from './lib/mdx/remark-drop-title-heading';
import { gitLastModified } from './lib/mdx/git-last-modified';

export const docs = defineDocs({
  // Absolute, because fumadocs-mdx resolves `dir` against the root of whatever
  // build loads this config — the web app's, whose Vite plugin compiles these
  // docs (apps/debate-ai.com/vite.config.ts), not this package's.
  dir: fileURLToPath(new URL('./content/docs', import.meta.url)),
  docs: {
    schema: frontmatterSchema,
    // Only frontmatter is bundled eagerly; each page's compiled MDX, TOC and
    // Markdown load when that page is rendered (`page.data.load()`). Eager,
    // every /docs request pulled all ~9 MB of compiled pages into the
    // Worker isolate, which is shared with the rest of the site and capped at
    // 128 MB.
    async: true,
    postprocess: {
      includeProcessedMarkdown: true,
    },
  },
  meta: {
    schema: metaSchema,
  },
});

// The Journal of Argument Intelligence lives under `content/docs/journal/` inside the docs
// collection. `lib/fumadocs/source.tsx` routes those pages to /journal when the
// first slug is `journal` (sidebar, search, llms.txt and sitemap still cover it).

// The developer docs (`dev-docs/`): their own collection, loader and page
// tree (lib/fumadocs/dev-source.tsx), served at /docs/dev. Kept out of
// `docs` so none of their pages reach the user docs' sidebar, search, sitemap
// or llms.txt.
export const devDocs = defineDocs({
  dir: fileURLToPath(new URL('./dev-docs', import.meta.url)),
  docs: {
    schema: frontmatterSchema,
    // Lazy for the same reason as `docs`: the schema pages alone are large.
    async: true,
    postprocess: {
      includeProcessedMarkdown: true,
    },
  },
  meta: {
    schema: metaSchema,
  },
});

export const blog = defineCollections({
  type: 'doc',
  dir: fileURLToPath(new URL('./content/blog', import.meta.url)),
  schema: blogPageSchema,
});

export default defineConfig({
  // Every docs page's last Git commit date, exposed as `lastModified` on
  // `await page.data.load()` and shown as the "last updated" date in the page Info
  // button (routes/docs-page.tsx). Our own Git reader rather than the plugin's
  // `'git'` mode, so a shallow clone gives no dates instead of the build date
  // on every page, and a shallow clone (Cloudflare Workers Builds) fetches its
  // history first (lib/mdx/git-last-modified.ts).
  plugins: [
    lastModified({
      versionControl: gitLastModified(fileURLToPath(new URL('.', import.meta.url)), { deepen: true }),
      filter: (collection) => collection === 'docs' || collection === 'devDocs' || collection === 'blog',
    }),
  ],
  mdxOptions: {
    // Math is `$$…$$` only (a block on its own lines, or inline). A single `$`
    // stays plain text, so prices and the like in the docs are never math.
    remarkPlugins: [
      remarkMdxFiles,
      remarkDebateHighlight,
      remarkDropTitleHeading,
      [remarkMath, { singleDollarTextMath: false }],
    ],
    // KaTeX goes first, as Fumadocs documents, so the code highlighter never
    // sees its output. Citation cards stay after the defaults, so the
    // processed Markdown (llms.txt, Copy Markdown) keeps citations as plain text.
    // Sentence numbering is last, so a citation card is one piece to it.
    rehypePlugins: (defaults) => [rehypeKatex, ...defaults, rehypeCitationCards, rehypeSentences],
    // Docs code fences are almost all bash/ts/json. Limiting langs keeps the
    // Vite graph smaller; the Worker still drops leftover Shiki grammar chunks
    // (apps/debate-web/vite.config.ts serverDropsShikiLangChunks).
    // `text`/`plaintext`/`txt`/`plain` are Shiki SpecialLanguage ids, not
    // BundledLanguage — leave them off `langs` and use fallbackLanguage.
    rehypeCodeOptions: {
      langs: [
        'bash',
        'sh',
        'ts',
        'tsx',
        'js',
        'jsx',
        'typescript',
        'javascript',
        'json',
        'jsonc',
        'md',
        'mdx',
        'css',
        'html',
        'python',
        'sql',
        'yaml',
        'yml',
        'toml',
        'diff',
      ],
      fallbackLanguage: 'plaintext',
    },
    remarkImageOptions: {
      onError: 'ignore',
    },
  },
});