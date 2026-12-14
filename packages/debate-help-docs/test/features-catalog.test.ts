/**
 * Features Help Guide catalog: nav groups, Built-with chips, related cards.
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  FEATURE_NAV_GROUPS,
  FEATURES_CATALOG,
  featureCatalogSlug,
  featureDocsUrl,
  getFeatureCatalogEntry,
  isFeaturesDocsSlug,
  relatedFeatureEntries,
} from '../lib/fumadocs/features-catalog'

const META = path.join(import.meta.dirname, '../content/docs/features/meta.json')

describe('features catalog', () => {
  it('lists every top-level Features page with a group and Built-with chips', () => {
    expect(FEATURES_CATALOG.length).toBeGreaterThan(8)
    for (const entry of FEATURES_CATALOG) {
      expect(FEATURE_NAV_GROUPS).toContain(entry.group)
      expect(entry.title.length).toBeGreaterThan(0)
      expect(entry.description.length).toBeGreaterThan(0)
      if (entry.slug === 'index') {
        // Docs top page: no Built with chrome / Debate AI link.
        expect(entry.builtWith).toEqual([])
      } else {
        expect(entry.builtWith.length).toBeGreaterThan(0)
      }
    }
    expect(getFeatureCatalogEntry('index')?.builtWith).toEqual([])
    expect(getFeatureCatalogEntry('plugin-tools')?.builtWith.map((c) => c.label)).toEqual(
      expect.arrayContaining(['REST API', 'MCP', 'Debate Editor']),
    )
  })

  it('maps docs slugs onto catalog entries', () => {
    expect(isFeaturesDocsSlug(['features'])).toBe(true)
    expect(isFeaturesDocsSlug(['debate-basics'])).toBe(false)
    expect(featureCatalogSlug(['features'])).toBe('index')
    expect(featureCatalogSlug(['features', 'plugin-tools'])).toBe('plugin-tools')
    expect(featureCatalogSlug(['features', 'tournaments-admin', 'Quick-Start', '1-checklist'])).toBe(
      'tournaments-admin',
    )
    expect(featureDocsUrl('plugin-tools')).toBe('/docs/features/plugin-tools')
    expect(featureDocsUrl('index')).toBe('/docs/features')
  })

  it('returns related guides without the current page', () => {
    const related = relatedFeatureEntries('plugin-tools')
    expect(related.map((r) => r.slug)).toEqual(['app-ui', 'research', 'team-collaboration'])
    expect(related.every((r) => r.slug !== 'plugin-tools')).toBe(true)
  })

  it('keeps meta.json groups aligned with the catalog order', () => {
    const meta = JSON.parse(readFileSync(META, 'utf8')) as { pages: string[] }
    expect(meta.pages).toContain('---Product---')
    expect(meta.pages).toContain('---Collaboration---')
    expect(meta.pages.indexOf('plugin-tools')).toBeGreaterThan(meta.pages.indexOf('---Collaboration---'))
    expect(meta.pages).toContain('plugin-tools')
    expect(meta.pages).toContain('tournaments-admin')
    // No catch-all: every Features page is listed under a section label.
    expect(meta.pages).not.toContain('...')
  })
})
