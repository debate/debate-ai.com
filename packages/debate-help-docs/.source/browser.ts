// @ts-nocheck
/// <reference types="vite/client" />
import { browser } from 'fumadocs-mdx/runtime/browser';
import type * as Config from '../source.config';

const create = browser<typeof Config, import("fumadocs-mdx/runtime/types").InternalTypeConfig & {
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
const browserCollections = {
  docs: create.doc("docs", import.meta.glob(["./**/*.{mdx,md}"], {
    "base": "./../content/docs",
    "query": "?collection=docs",
    "eager": false
  })),
  devDocs: create.doc("devDocs", import.meta.glob(["./**/*.{mdx,md}"], {
    "base": "./../dev-docs",
    "query": "?collection=devDocs",
    "eager": false
  })),
  blog: create.doc("blog", import.meta.glob(["./**/*.{mdx,md}"], {
    "base": "./../content/blog",
    "query": "?collection=blog",
    "eager": false
  })),
};
export default browserCollections;