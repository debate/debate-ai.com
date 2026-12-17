/**
 * `FlowAnnotationsPanel` renders inside a Next.js app and pulls in
 * `debate-videos`'s YouTube player store, which transitively imports
 * `@debate-ai/icons/app-icons`. Referencing Next's ambient types here —
 * exactly as an app's generated next-env.d.ts does — keeps this package
 * type-checkable on its own.
 */
/// <reference types="next" />
/// <reference types="next/image-types/global" />
