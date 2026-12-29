// @ts-nocheck
/// <reference types="vite/client" />
import { server } from 'fumadocs-mdx/runtime/server';
import type * as Config from '../source.config';

const create = server<typeof Config, import("fumadocs-mdx/runtime/types").InternalTypeConfig & {
  DocData: {
    docs: {
      /**
       * Last modified date of document file, obtained from version control.
       */
      lastModified?: Date;
    },
    devDocs: {
      /**
       * Last modified date of document file, obtained from version control.
       */
      lastModified?: Date;
    },
    blog: {
      /**
       * Last modified date of document file, obtained from version control.
       */
      lastModified?: Date;
    },
  }
}>();

export const docs = await create.docsLazy("docs", "../../packages/platform/debate-help-docs/content/docs", import.meta.glob(["./**/{*.{json,yaml},meta{,.*}.{js,ts}}"], {
  "base": "./../content/docs",
  "query": "?collection=docs",
  "import": "default",
  "eager": true
}), import.meta.glob(["./**/*.{mdx,md}"], {
  "base": "./../content/docs",
  "query": "?collection=docs&only=frontmatter",
  "import": "frontmatter",
  "eager": true
}), import.meta.glob(["./**/*.{mdx,md}"], {
  "base": "./../content/docs",
  "query": "?collection=docs",
  "eager": false
}));

export const devDocs = await create.docsLazy("devDocs", "../../packages/platform/debate-help-docs/dev-docs", import.meta.glob(["./**/{*.{json,yaml},meta{,.*}.{js,ts}}"], {
  "base": "./../dev-docs",
  "query": "?collection=devDocs",
  "import": "default",
  "eager": true
}), import.meta.glob(["./**/*.{mdx,md}"], {
  "base": "./../dev-docs",
  "query": "?collection=devDocs&only=frontmatter",
  "import": "frontmatter",
  "eager": true
}), import.meta.glob(["./**/*.{mdx,md}"], {
  "base": "./../dev-docs",
  "query": "?collection=devDocs",
  "eager": false
}));

export const blog = await create.doc("blog", "../../packages/platform/debate-help-docs/content/blog", import.meta.glob(["./**/*.{mdx,md}"], {
  "base": "./../content/blog",
  "query": "?collection=blog",
  "eager": true
}));