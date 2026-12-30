// @ts-nocheck
/// <reference types="vite/client" />
import { dynamic } from 'fumadocs-mdx/runtime/dynamic';
import * as Config from '../source.config';

const create = await dynamic<typeof Config, import("fumadocs-mdx/runtime/types").InternalTypeConfig & {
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
}>(Config, {"environment":"dynamic","root":"","configPath":"../../packages/platform/debate-help-docs/source.config.ts","outDir":"../../packages/platform/debate-help-docs/.source"});