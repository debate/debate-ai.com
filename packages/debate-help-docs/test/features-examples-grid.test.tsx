// @vitest-environment jsdom
/**
 * Features examples catalog and related-guides grid.
 */
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...props
  }: {
    href: string
    children: React.ReactNode
    className?: string
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}))

import {
  FeaturesExamplesCatalog,
  FeaturesRelatedExamples,
} from '../components/fumadocs/layout/features-examples-grid'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement
let root: Root

beforeEach(() => {
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

describe('FeaturesExamplesCatalog', () => {
  it('renders grouped feature guide cards', async () => {
    await act(async () => {
      root.render(<FeaturesExamplesCatalog />)
    })
    expect(container.textContent).toContain('Feature guides')
    expect(container.textContent).toContain('Product')
    expect(container.textContent).toContain('Collaboration')
    expect(container.textContent).toContain('Plugin Tools & Apps Marketplace')
    expect(container.querySelector('a[href="/docs/features/plugin-tools"]')).toBeTruthy()
  })
})

describe('FeaturesRelatedExamples', () => {
  it('lists related guides for a Features page', async () => {
    await act(async () => {
      root.render(<FeaturesRelatedExamples slug="plugin-tools" />)
    })
    expect(container.textContent).toContain('Related guides')
    expect(container.querySelector('a[href="/docs/features/app-ui"]')).toBeTruthy()
    expect(container.querySelector('a[href="/docs/features/plugin-tools"]')).toBeNull()
  })

  it('renders nothing when there are no related pages', async () => {
    await act(async () => {
      root.render(<FeaturesRelatedExamples slug="missing-page" />)
    })
    expect(container.textContent).toBe('')
  })
})
