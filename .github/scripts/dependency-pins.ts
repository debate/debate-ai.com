/**
 * Deliberate version pins that the weekly `bun update --latest` job
 * (`update-dependencies.ts`) must leave alone.
 *
 * A package lists them in its own `package.json` under `updatePins`, each with
 * the reason it is pinned:
 *
 * ```json
 * "updatePins": {
 *   "@hey-api/openapi-ts": "stable 0.99.0 crashes generate under TypeScript 7"
 * }
 * ```
 *
 * Bun has no "skip these" option for `update --latest`, so the job snapshots
 * every pinned spec before updating and writes it back afterwards. Without
 * this, the 2026-12 bump moved `debate-api-client` off its TypeScript-7-safe
 * openapi-ts build and onto an `api2ai` release with no `dist/`, and master's
 * typecheck, build and coverage all went red.
 */

/** The dependency sections a pin can live in, in the order they're checked. */
export const DEPENDENCY_SECTIONS = [
  "dependencies",
  "devDependencies",
  "optionalDependencies",
  "peerDependencies",
] as const;

export type DependencySection = (typeof DEPENDENCY_SECTIONS)[number];

/** One pinned spec as it stood before the update. */
export type PinnedSpec = {
  name: string;
  section: DependencySection;
  spec: string;
};

/** A pin the update had changed and that was written back. */
export type RestoredPin = PinnedSpec & { updatedTo: string | undefined };

type Manifest = Record<string, unknown>;

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

/**
 * Reads `updatePins` from a parsed manifest. Throws on a malformed field so a
 * typo fails the job loudly instead of silently pinning nothing.
 */
export function readUpdatePins(manifest: Manifest): Map<string, string> {
  const pins = new Map<string, string>();
  const field = manifest.updatePins;

  if (field === undefined) return pins;

  const record = asRecord(field);

  if (!record) {
    throw new Error('"updatePins" must be an object of package name → reason.');
  }

  for (const [name, reason] of Object.entries(record)) {
    if (typeof reason !== "string" || reason.trim() === "") {
      throw new Error(
        `"updatePins.${name}" must be a non-empty string giving the reason it is pinned.`,
      );
    }

    pins.set(name, reason);
  }

  return pins;
}

/**
 * The current spec of every pinned dependency, per section it appears in.
 * `missing` lists pins that name a dependency the manifest doesn't declare.
 */
export function collectPinnedSpecs(manifest: Manifest): {
  specs: PinnedSpec[];
  missing: string[];
} {
  const specs: PinnedSpec[] = [];
  const missing: string[] = [];

  for (const name of readUpdatePins(manifest).keys()) {
    let found = false;

    for (const section of DEPENDENCY_SECTIONS) {
      const spec = asRecord(manifest[section])?.[name];

      if (typeof spec === "string") {
        specs.push({ name, section, spec });
        found = true;
      }
    }

    if (!found) missing.push(name);
  }

  return { specs, missing };
}

/** The indentation the manifest was written with, so a rewrite is a minimal diff. */
export function detectIndent(text: string): string | number {
  const match = /^[{[]\r?\n([ \t]+)\S/.exec(text);
  return match ? match[1] : 2;
}

/**
 * Writes `specs` back into the manifest text where the update changed them.
 * Returns the original text untouched when nothing needs restoring.
 */
export function restorePinnedSpecs(
  text: string,
  specs: readonly PinnedSpec[],
): { text: string; restored: RestoredPin[] } {
  const manifest = JSON.parse(text) as Manifest;
  const restored: RestoredPin[] = [];

  for (const pin of specs) {
    const section = asRecord(manifest[pin.section]) ?? {};
    const current = section[pin.name];

    if (current === pin.spec) continue;

    section[pin.name] = pin.spec;
    manifest[pin.section] = section;
    restored.push({
      ...pin,
      updatedTo: typeof current === "string" ? current : undefined,
    });
  }

  if (restored.length === 0) return { text, restored };

  const trailingNewline = text.endsWith("\n") ? "\n" : "";

  return {
    text: JSON.stringify(manifest, null, detectIndent(text)) + trailingNewline,
    restored,
  };
}
