/**
 * The Vite build-time flags read here and in apps/debate-web (which includes
 * this file): `import.meta.env.SSR`, which Vite replaces with a literal `true`
 * in the server (rsc, ssr) builds and `false` in the browser build, and
 * `import.meta.env.PROD`, `true` in any `vite build`. Branching on them lets a
 * build drop `import()`s it must not bundle (see
 * `routes/doc/ResearchAgentEmbed.tsx`, and the authors snapshot in
 * apps/debate-web/lib/authors/author-repository.ts).
 * Declared here because this package doesn't pull in `vite/client`'s types.
 */
interface ImportMetaEnv {
  readonly SSR: boolean
  readonly PROD: boolean
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
